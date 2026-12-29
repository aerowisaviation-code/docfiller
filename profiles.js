// Student profiles, kept in this browser's localStorage: one key per profile, so two open tabs
// never overwrite each other's students. Pure helpers here (tested in Node); the page wiring is in app.js.
(function (root) {
  "use strict";

  const PREFIX = "docfiller.profile.";
  const VERSION = 1;
  // Not part of a profile: staff details belong to the browser, the date is always "today" when reopened.
  const NOT_SAVED = new Set(["authTitle", "authName", "authAadhaar", "authAct", "signName", "signTitle",
    "vfsTitle", "vfsName", "vfsAadhaar", "date"]);
  const MEDIA = "docfiller-media:";

  function newId() {
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  // The form values worth keeping (strings and ticks), without staff details and the date.
  function snapshot(data) {
    const out = {};
    for (const [k, v] of Object.entries(data)) {
      if (NOT_SAVED.has(k)) continue;
      if (typeof v === "string" || typeof v === "boolean") out[k] = v;
    }
    return out;
  }

  // The student's name as shown in the list; "" means there is nothing to save yet.
  function nameOf(country, data) {
    const t = (k) => String(data[k] || "").trim();
    if (country === "za") return t("sName");
    // A middle name alone doesn't start a profile.
    return t("sFirst") || t("sSurname") ? [t("sFirst"), t("sMiddle"), t("sSurname")].filter(Boolean).join(" ") : "";
  }

  // Typed-over letters hold pictures as blob: links that only live until the page closes.
  // media: { file: { "word/media/x.png": "blob:..." } } per template.
  function mediaOut(edited, media) {
    const out = {};
    for (const [file, paras] of Object.entries(edited || {})) {
      const pairs = Object.entries(media[file] || {}).filter(([, url]) => typeof url === "string" && url.startsWith("blob:"));
      out[file] = paras.map((html) => pairs.reduce((h, [name, url]) => h.split(url).join(MEDIA + name), html));
    }
    return out;
  }

  function mediaIn(edited, media) {
    const out = {};
    for (const [file, paras] of Object.entries(edited || {})) {
      const files = media[file] || {};
      out[file] = paras.map((html) => html.replace(/docfiller-media:(word\/media\/[^"'\s)]+)/g,
        (m, name) => (typeof files[name] === "string" ? files[name] : m)));
    }
    return out;
  }

  const isObj = (o) => o && typeof o === "object" && !Array.isArray(o);

  // A profile from storage or a backup file, checked field by field; null if it isn't one.
  function validate(p) {
    if (!isObj(p) || typeof p.id !== "string" || !/^[a-z0-9-]{1,40}$/.test(p.id)) return null;
    if (p.country !== "za" && p.country !== "ph") return null;
    if (!isObj(p.data)) return null;
    const data = {};
    for (const [k, v] of Object.entries(p.data)) {
      if (!/^\w{1,40}$/.test(k) || NOT_SAVED.has(k)) continue;
      if (typeof v === "string") data[k] = v.slice(0, 5000);
      else if (typeof v === "boolean") data[k] = v;
    }
    const edited = {};
    if (isObj(p.edited)) {
      for (const [f, paras] of Object.entries(p.edited)) {
        if (/^[\w.-]{1,80}$/.test(f) && Array.isArray(paras) && paras.every((s) => typeof s === "string")) edited[f] = paras;
      }
    }
    const num = (n, d) => (typeof n === "number" && isFinite(n) ? n : d);
    const name = typeof p.name === "string" && p.name.trim() ? p.name.trim().slice(0, 200) : nameOf(p.country, data);
    if (!name) return null;
    return { v: VERSION, id: p.id, country: p.country, name, data, edited, done: p.done === true,
      created: num(p.created, 0), updated: num(p.updated, 0), left: typeof p.left === "number" ? p.left : null };
  }

  // ---- storage (localStorage or a stand-in with the same methods) ----------

  function load(storage, id) {
    try { return validate(JSON.parse(storage.getItem(PREFIX + id))); } catch (e) { return null; }
  }

  function all(storage) {
    const out = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key && key.startsWith(PREFIX)) { const p = load(storage, key.slice(PREFIX.length)); if (p) out.push(p); }
    }
    return out.sort((a, b) => b.updated - a.updated);
  }

  // Writes and reads back; throws if the browser didn't keep it (storage full, blocked, private window).
  function save(storage, p) {
    const text = JSON.stringify(p);
    storage.setItem(PREFIX + p.id, text);
    if (storage.getItem(PREFIX + p.id) !== text) throw new Error("the browser did not keep it");
    return p;
  }

  function remove(storage, id) {
    storage.removeItem(PREFIX + id);
  }

  // Adds a backup's profiles: new ones are added, ones already here are replaced only by a newer copy.
  function merge(storage, incoming) {
    const result = { added: 0, updated: 0, kept: 0, skipped: 0 };
    for (const raw of Array.isArray(incoming) ? incoming : []) {
      const p = validate(raw);
      if (!p) { result.skipped++; continue; }
      const have = load(storage, p.id);
      if (have && have.updated >= p.updated) { result.kept++; continue; }
      save(storage, p);
      result[have ? "updated" : "added"]++;
    }
    return result;
  }

  // Backup files are read back into the page, so keep only plain letter markup from them.
  // doc: the page's document (or any DOM with <template>), passed in so this can be tested.
  function cleanHtml(html, doc) {
    const tpl = doc.createElement("template");
    tpl.innerHTML = html;
    tpl.content.querySelectorAll("script,iframe,object,embed,link,meta,style,base,form,input,textarea,button,animate,set,foreignObject,use,math")
      .forEach((e) => e.remove());
    for (const el of tpl.content.querySelectorAll("*")) {
      for (const a of [...el.attributes]) {
        const bad = /^on/i.test(a.name) ||
          (/^(src|href|xlink:href|srcset|action|formaction)$/i.test(a.name) && !/^(docfiller-media:|data:image\/(png|jpe?g|gif);|#)/i.test(a.value.trim()));
        if (bad) el.removeAttribute(a.name);
      }
    }
    return tpl.innerHTML;
  }

  const api = { PREFIX, NOT_SAVED, cleanHtml, newId, snapshot, nameOf, mediaOut, mediaIn, validate, load, all, save, remove, merge };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DocProfiles = api;
})(typeof window !== "undefined" ? window : globalThis);
