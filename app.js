// Page wiring: country switch, form -> live preview -> print to PDF / Word download.
// Filling rules are in fill.js, Word-like page layout in render.js, the two PDF forms in forms.js.
(function () {
  "use strict";
  const F = window.DocFill;
  const tabs = document.getElementById("tabs");
  const page = document.getElementById("page");
  const status = document.getElementById("status");
  const resetBtn = document.getElementById("resetLetter");
  const wordOne = document.getElementById("wordOne");
  const downloadOne = document.getElementById("downloadOne");
  // Private-use characters mark filled / missing values inside the preview text.
  const OPEN = "", CLOSE = "", MISS_OPEN = "", MISS_CLOSE = "";

  // Each country has its own form, letters, open tab and hand edits.
  const COUNTRIES = {
    za: { form: document.getElementById("form"), compute: F.computeValues, current: 0, edited: {},
      bundle: "Visa Letters" },
    ph: { form: document.getElementById("formPh"), compute: F.computePhValues, current: 0, edited: {},
      bundle: "Philippines Visa Documents", script: "templates-ph.js",
      // The boss's format: these come out as Word only, the others as PDF only.
      word: new Set(["T01_Appointment_Email", "T04_Financial_Support", "T08_Joining_Letter_Email"]) },
  };
  // South Africa letters can be saved either way; a country with a word list splits them.
  const wordOnly = (t) => !!(COUNTRIES[t.country].word && COUNTRIES[t.country].word.has(t.file));
  const pdfOk = (t) => !wordOnly(t);
  const wordOk = (t) => !t.pages && (!COUNTRIES[t.country].word || wordOnly(t));
  // Only some students need these: the declaration unless they have their physical old passport,
  // the authorisation letter when students are ticked for it.
  const OLD_PP = "T10_Old_Passport_Declaration", AUTH = "T11_Authorisation_Letter";
  const ONE_SAME = "ZA_T09_One_and_Same_Affidavit";   // only when a name differs between documents
  function needed(t, values = valuesFor(t)) {
    if (t.file === OLD_PP) return values.oldPpNeeded;
    if (t.file === AUTH) return !!values.st1Name;
    if (t.file === ONE_SAME) return !!values.osOther;
    return true;
  }
  const COUNTRY_KEY = "docfiller.country";
  let country = "za";
  let C = COUNTRIES.za;
  let templates = [];   // all loaded: { file, title, country, bytes, files, parts } or a PDF form { pages }
  const list = () => templates.filter((t) => t.country === country);

  // word/document.xml etc. with placeholders, plus what the layout needs (styles, lists, pictures).
  const LAYOUT_RE = /^word\/(styles|numbering)\.xml$|^word\/_rels\/[^/]+\.rels$/;
  const MEDIA_TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", svg: "image/svg+xml" };

  function base64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function loadTemplate(t) {
    if (t.pages) return Object.assign({}, t);   // PDF form: page pictures only
    const bytes = base64ToBytes(t.data);
    const zip = await JSZip.loadAsync(bytes);
    const files = {}, parts = {};
    for (const name of Object.keys(zip.files).sort()) {
      if (F.PART_RE.test(name)) files[name] = parts[name] = await zip.file(name).async("string");
      else if (LAYOUT_RE.test(name)) files[name] = await zip.file(name).async("string");
      else if (/^word\/media\//.test(name)) {
        const type = MEDIA_TYPES[name.split(".").pop().toLowerCase()] || "application/octet-stream";
        files[name] = URL.createObjectURL(new Blob([await zip.file(name).async("uint8array")], { type }));
      }
    }
    await DocRender.loadEmbeddedFonts(zip);
    return { file: t.file, title: t.title, country: t.country, bytes, files, parts };
  }

  // Loads the templates of a country that aren't loaded yet (Philippines comes from its own script).
  async function loadCountry(code) {
    const c = COUNTRIES[code];
    if (c.script && !c.loading) {
      c.loading = new Promise((ok, fail) => {
        const s = document.createElement("script");
        s.src = c.script;
        s.onload = ok;
        s.onerror = () => fail(new Error("could not load " + c.script));
        document.body.appendChild(s);
      });
    }
    if (c.loading) await c.loading;
    const have = new Set(templates.map((t) => t.file));
    const todo = window.LETTER_TEMPLATES.filter((t) => t.country === code && !have.has(t.file));
    templates = templates.concat(await Promise.all(todo.map(loadTemplate)));
  }

  function filledFiles(t, values) {
    const out = Object.assign({}, t.files);
    for (const [name, xml] of Object.entries(t.parts)) out[name] = F.fillXml(xml, values, null);
    return out;
  }

  // ---- Saved "Other" schools and staff details (this browser only) ----------

  const SCHOOLS_KEY = "docfiller.schools";
  const STAFF_KEY = "docfiller.staff";
  // The authorisation letter's person and signatory belong to the browser, not to a student.
  const STAFF = [...window.DocProfiles.NOT_SAVED].filter((k) => k !== "date");
  const PICKS_KEY = "docfiller.authPicks";
  const schoolsBox = document.getElementById("schools");
  const otherLabel = schoolsBox.querySelector('input[value="other"]').parentElement;

  function loadJson(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; }
    catch (e) { return fallback; }
  }

  function storeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private window: not saved */ }
  }

  const loadSchools = () => { const l = loadJson(SCHOOLS_KEY, []); return Array.isArray(l) ? l : []; };

  function renderSavedSchools(select) {
    schoolsBox.querySelectorAll("[data-saved]").forEach((l) => l.remove());
    loadSchools().forEach((s, i) => {
      const label = document.createElement("label");
      label.dataset.saved = "";
      label.innerHTML = '<input type="radio" name="school"><span></span>';
      label.firstChild.value = "saved:" + i;
      label.firstChild.checked = select === i;
      label.lastChild.textContent = s.school;
      schoolsBox.insertBefore(label, otherLabel);
    });
  }

  // When an "Other" school is used for a download, remember it.
  function rememberOtherSchool() {
    if (country !== "za") return;
    const d = readForm(true);
    if (d.school !== "other") return;
    const s = { school: d.oSchool.trim(), town: d.oTown.trim(), address: d.oAddress.trim() };
    if (!s.school || !s.town || !s.address) return;
    const l = loadSchools().filter((x) => x.school.toLowerCase() !== s.school.toLowerCase());
    l.push(s);
    storeJson(SCHOOLS_KEY, l);
    renderSavedSchools(l.length - 1);
    update();
  }

  const staffField = (k) => COUNTRIES.za.form.elements[k] || COUNTRIES.ph.form.elements[k];

  function restoreStaff() {
    const saved = loadJson(STAFF_KEY, {});
    const choices = ["authTitle", "authAct", "vfsTitle"];   // these keep their default until one is saved
    for (const k of STAFF) if (saved[k] || !choices.includes(k)) staffField(k).value = saved[k] || "";
  }

  function saveStaff() {
    const out = {};
    for (const k of STAFF) out[k] = staffField(k).value;
    storeJson(STAFF_KEY, out);
  }

  function readForm(raw, form = C.form) {
    const data = {};
    for (const el of form.elements) {
      if (!el.name) continue;
      if (el.type === "radio") { if (el.checked) data[el.name] = el.value; }
      else if (el.type === "checkbox") data[el.name] = el.checked;
      else data[el.name] = el.value;
    }
    const saved = !raw && /^saved:(\d+)$/.exec(data.school || "");
    const s = saved && loadSchools()[saved[1]];
    if (s) Object.assign(data, { school: "other", oSchool: s.school, oTown: s.town, oAddress: s.address });
    return data;
  }

  function valuesFor(t) {
    const c = COUNTRIES[t.country];
    return c.compute(readForm(false, c.form), t.country === "ph" ? authBatch() : undefined);
  }

  // Students ticked for the authorisation letter (saved Philippines profiles, up to 3).
  function authPicks() {
    const ids = loadJson(PICKS_KEY, []);
    return Array.isArray(ids) ? ids.filter((id) => typeof id === "string").slice(0, 3) : [];
  }

  function authBatch() {
    if (!LS) return [];
    return authPicks().map((id) => P.load(LS, id)).filter((p) => p && p.country === "ph")
      .map((p) => { const v = F.computePhValues(p.data); return { name: v.sName, passport: v.passport }; });
  }

  function renderPicks() {
    const box = document.getElementById("authPicks");
    const picks = authPicks().filter((id) => LS && P.load(LS, id));
    // Finished students too: passports are often collected after a student is marked done.
    const all = LS ? P.all(LS).filter((p) => p.country === "ph").sort((a, b) => a.done - b.done) : [];
    box.innerHTML = "";
    if (!all.length) {
      box.innerHTML = '<span class="none">No saved Philippines students yet.</span>';
      return;
    }
    for (const p of all) {
      const label = document.createElement("label");
      const cb = document.createElement("input");
      cb.type = "checkbox";   // no name: not part of the student's form or profile
      cb.dataset.id = p.id;
      cb.checked = picks.includes(p.id);
      cb.disabled = !cb.checked && picks.length >= 3;
      const passport = String(p.data.passport || "").toUpperCase();
      label.append(cb, document.createTextNode(`${p.name}${passport ? " · " + passport : " · no passport no. yet"}${p.done ? " (done)" : ""}`));
      box.appendChild(label);
    }
  }

  function missingFor(t, values) {
    if (t.pages) return new Set(DocForms.missing(t, values));
    const missing = new Set();
    for (const xml of Object.values(t.parts)) F.fillXml(xml, values, missing);
    return missing;
  }

  // ---- Student profiles (profiles.js; this browser only) ---------------------

  const P = window.DocProfiles;
  const OPEN_KEY = "docfiller.openProfile";   // which profile each country had open, for the next visit
  const LS = (() => { try { return window.localStorage; } catch (e) { return null; } })();
  const pSelect = document.getElementById("profileSelect");
  const pStatus = document.getElementById("profileStatus");
  const pDone = document.getElementById("profileDone");
  const pDelete = document.getElementById("profileDelete");
  const pFile = document.getElementById("profileFile");
  let persistAsked = false;

  // Picture links of each loaded template, so typed-over letters can be saved without blob: links.
  function mediaMap() {
    const m = {};
    for (const t of list()) {
      if (t.files) m[t.file] = Object.fromEntries(Object.entries(t.files).filter(([n]) => n.startsWith("word/media/")));
    }
    return m;
  }

  const formState = (c = C) => JSON.stringify(P.snapshot(readForm(true, c.form)));
  // True when the form or a letter holds something that isn't saved anywhere yet.
  const unsavedWork = () => !C.profileId && (formState() !== C.blank || Object.keys(C.edited).length > 0);

  function rememberOpen() {
    storeJson(OPEN_KEY, { za: COUNTRIES.za.profileId || null, ph: COUNTRIES.ph.profileId || null });
  }

  function profilesHere() {
    if (!LS) return [];
    try { return P.all(LS).filter((p) => p.country === country); } catch (e) { return []; }
  }

  // Saves the open student straight away; starts a profile once the student's name is typed.
  function autosave() {
    if (!LS) return renderProfiles();
    const data = P.snapshot(readForm(false));
    const name = P.nameOf(country, data);
    const prev = C.profileId ? P.load(LS, C.profileId) : null;
    if (!C.profileId) {
      if (!name) return renderProfiles();
      C.profileId = P.newId();
      C.note = null;
      rememberOpen();
      if (!persistAsked && navigator.storage && navigator.storage.persist) {
        persistAsked = true;
        navigator.storage.persist().catch(() => {});   // asks the browser not to clear the site's storage
      }
    }
    const now = Date.now();
    const p = { v: 1, id: C.profileId, country, name: name || (prev && prev.name) || "Unnamed student", data,
      edited: P.mediaOut(C.edited, mediaMap()), done: !!(prev && prev.done), created: prev ? prev.created : now,
      updated: now, left: typeof C.left === "number" ? C.left : null };
    try { P.save(LS, p); C.saveError = null; }
    catch (e) { C.saveError = e; }
    renderProfiles();
  }

  function renderProfiles() {
    if (country === "ph") renderPicks();
    const all = profilesHere();
    const opt = (value, text) => { const o = document.createElement("option"); o.value = value; o.textContent = text; return o; };
    const when = (ms) => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short" });
    const label = (p) => `${p.name}${p.left === 0 ? " · all filled" : p.left ? ` · ${p.left} left` : ""} · ${when(p.updated)}`;
    pSelect.innerHTML = "";
    pSelect.appendChild(opt("", all.length ? "Choose a saved student…" : "No saved students yet"));
    for (const [title, items] of [["In progress", all.filter((p) => !p.done)], ["Finished", all.filter((p) => p.done)]]) {
      if (!items.length) continue;
      const g = document.createElement("optgroup");
      g.label = `${title} (${items.length})`;
      items.forEach((p) => g.appendChild(opt(p.id, label(p))));
      pSelect.appendChild(g);
    }
    const cur = all.find((p) => p.id === C.profileId);
    pSelect.value = cur ? cur.id : "";
    pDone.hidden = pDelete.hidden = !cur;
    pDone.textContent = cur && cur.done ? "Move back to in progress" : "Mark as done";
    if (!LS) {
      pStatus.className = "pstatus bad";
      pStatus.textContent = "This browser blocks saving (private window?). Profiles can't be saved here.";
    } else if (C.saveError) {
      pStatus.className = "pstatus bad";
      pStatus.textContent = "Not saved! The browser refused to store this student (" + C.saveError.message +
        "). Export a backup now, then delete finished students to make room.";
    } else if (cur) {
      pStatus.className = "pstatus ok";
      pStatus.textContent = `✓ Saved automatically · ${new Date(cur.updated).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` +
        (cur.done ? " · marked as done" : "");
    } else {
      pStatus.className = "pstatus" + (C.note ? " bad" : "");
      pStatus.textContent = (C.note ? C.note + " " : "") + "New student — saving starts once you type their name.";
    }
  }

  // Empties the form for the next student (staff details stay, the date is today).
  function blankForm(c = C) {
    c.form.reset();
    c.edited = {};
    c.current = 0;
    if (c.form.elements.date) c.form.elements.date.value = isoDate(new Date());
    restoreStaff();
  }

  function applyData(data) {
    const form = C.form;
    for (const [k, v] of Object.entries(data)) {
      const el = form.elements[k];
      if (!el) continue;
      if (typeof RadioNodeList !== "undefined" && el instanceof RadioNodeList) el.value = String(v);
      else if (el.type === "checkbox") el.checked = v === true;
      else if (el.type === "radio") el.checked = el.value === v;
      else el.value = v;
    }
    // A school saved by name: pick its button again if it is still among the saved schools.
    if (data.school === "other" && data.oSchool) {
      const i = loadSchools().findIndex((s) => s.school.toLowerCase() === String(data.oSchool).toLowerCase());
      if (i >= 0) form.elements.school.value = "saved:" + i;
    }
  }

  // keepTab: reloading the same student (changed in another tab), so stay on the letter shown.
  function openProfile(id, keepTab) {
    const p = LS && P.load(LS, id);
    if (!p) { alert("That student's profile could not be found (deleted in another tab?)."); renderProfiles(); return; }
    const tab = C.current;
    C.profileId = null;   // detach first, so nothing is saved over a profile while the form changes
    blankForm();
    applyData(p.data);
    C.edited = P.mediaIn(p.edited, mediaMap());
    if (keepTab) C.current = tab;
    C.profileId = p.id;
    C.saveError = null;
    C.note = null;
    C.stale = false;
    rememberOpen();
    renderTabs();
    update();
    if (!keepTab) foldSections();
    renderProfiles();
  }

  function newStudent() {
    if (unsavedWork() && !window.confirm("Start a new student?\n\nWhat you typed isn't saved: a profile only starts once the student's name is filled in.")) {
      renderProfiles();
      return false;
    }
    C.profileId = null;
    C.saveError = null;
    C.note = null;
    blankForm();
    rememberOpen();
    renderTabs();
    update();
    foldSections();
    renderProfiles();
    return true;
  }

  function exportBackup() {
    if (!LS) return alert("This browser blocks saving, so there is nothing to export.");
    const profiles = P.all(LS);
    const backup = { app: "docfiller", version: 1, exported: new Date().toISOString(), profiles,
      schools: loadSchools(), staff: loadJson(STAFF_KEY, {}) };
    save(new Blob([JSON.stringify(backup, null, 1)], { type: "application/json" }),
      `Visa Letter Filler backup ${isoDate(new Date())} (${profiles.length} students).json`);
  }

  async function importBackup(file) {
    let backup;
    try { backup = JSON.parse(await file.text()); }
    catch (e) { return alert("That file isn't a Visa Letter Filler backup (it could not be read)."); }
    if (!backup || backup.app !== "docfiller" || !Array.isArray(backup.profiles)) {
      return alert("That file isn't a Visa Letter Filler backup.");
    }
    const incoming = backup.profiles.map((p) => {
      if (!p || typeof p !== "object" || !p.edited || typeof p.edited !== "object") return p;
      const edited = {};
      for (const [f, paras] of Object.entries(p.edited)) edited[f] = Array.isArray(paras) ? paras.map((h) => P.cleanHtml(String(h), document)) : paras;
      return Object.assign({}, p, { edited });
    });
    let r;
    try { r = P.merge(LS, incoming); }
    catch (e) { return alert("Could not save the imported students: " + e.message); }
    // Saved schools by name, and staff details only where this browser has none yet.
    const schools = loadSchools();
    let newSchools = 0;
    for (const s of Array.isArray(backup.schools) ? backup.schools : []) {
      if (!s || typeof s.school !== "string" || typeof s.town !== "string" || typeof s.address !== "string") continue;
      if (schools.some((x) => x.school.toLowerCase() === s.school.toLowerCase())) continue;
      schools.push({ school: s.school, town: s.town, address: s.address });
      newSchools++;
    }
    if (newSchools) { storeJson(SCHOOLS_KEY, schools); renderSavedSchools(); }
    const staff = loadJson(STAFF_KEY, {});
    if (!STAFF.some((k) => staff[k]) && backup.staff && typeof backup.staff === "object") {
      const s = {};
      for (const k of STAFF) s[k] = typeof backup.staff[k] === "string" ? backup.staff[k] : "";
      storeJson(STAFF_KEY, s);
      restoreStaff();
    }
    if (C.profileId && (r.updated > 0 || newSchools)) openProfile(C.profileId);   // show the newer copy of the open student
    else { update(); renderProfiles(); }
    alert(`Backup imported.\n\nNew students added: ${r.added}\nUpdated with a newer copy: ${r.updated}\n` +
      `Already here (kept as is): ${r.kept}` + (r.skipped ? `\nSkipped (damaged): ${r.skipped}` : "") +
      (newSchools ? `\nSaved schools added: ${newSchools}` : ""));
  }

  pSelect.addEventListener("change", () => {
    const id = pSelect.value;
    if (id === (C.profileId || "")) return;
    if (unsavedWork() && !window.confirm("Open another student?\n\nWhat you typed isn't saved: a profile only starts once the student's name is filled in.")) {
      renderProfiles();
      return;
    }
    if (id) openProfile(id);
    else { C.profileId = null; blankForm(); rememberOpen(); renderTabs(); update(); foldSections(); renderProfiles(); }
  });
  document.getElementById("profileNew").addEventListener("click", () => { if (newStudent()) window.scrollTo(0, 0); });
  pDone.addEventListener("click", () => {
    const p = C.profileId && P.load(LS, C.profileId);
    if (!p) return;
    p.done = !p.done;
    p.updated = Date.now();
    try { P.save(LS, p); C.saveError = null; } catch (e) { C.saveError = e; }
    renderProfiles();
  });
  pDelete.addEventListener("click", () => {
    const p = C.profileId && P.load(LS, C.profileId);
    if (!p || !window.confirm(`Delete the profile of ${p.name}?\n\nThis can't be undone (unless it is in a backup file you exported).`)) return;
    P.remove(LS, p.id);
    C.profileId = null;
    C.saveError = null;
    blankForm();
    rememberOpen();
    renderTabs();
    update();
    renderProfiles();
  });
  // On "input", and kept from the form: its autosave redraws this list, which would undo the click.
  document.getElementById("authPicks").addEventListener("input", (e) => {
    e.stopPropagation();
    const ids = [...document.querySelectorAll("#authPicks input:checked")].map((cb) => cb.dataset.id).slice(0, 3);
    storeJson(PICKS_KEY, ids);
    renderPicks();
    const again = document.querySelector(`#authPicks [data-id="${e.target.dataset.id}"]`);
    if (again) again.focus();   // the list was redrawn: keep the keyboard where it was
    update();
  });
  document.getElementById("profileExport").addEventListener("click", exportBackup);
  document.getElementById("profileImport").addEventListener("click", () => { pFile.value = ""; pFile.click(); });
  pFile.addEventListener("change", () => { if (pFile.files[0]) importBackup(pFile.files[0]).catch(fail); });
  // Another tab saved or deleted a student (this event never fires for this tab's own saves).
  // If it is a student open here, take the other tab's copy, so neither tab undoes the other.
  window.addEventListener("storage", (e) => {
    // Ticked students and the authorisation-letter details are shared by all tabs.
    if (e.key === PICKS_KEY || e.key === STAFF_KEY) {
      if (e.key === STAFF_KEY) restoreStaff();
      if (country === "ph") renderPicks();
      update();
      return;
    }
    if (e.key && !e.key.startsWith(P.PREFIX)) return;
    for (const [code, c] of Object.entries(COUNTRIES)) {
      if (!c.profileId || (e.key && e.key !== P.PREFIX + c.profileId)) continue;
      if (!(LS && P.load(LS, c.profileId))) {
        c.profileId = null;
        c.note = "That student was deleted in another tab.";
        blankForm(c);
        if (code === country) { renderTabs(); update(); }
      } else if (code === country) openProfile(c.profileId, true);
      else c.stale = true;   // reloaded when this country is shown again
    }
    rememberOpen();
    renderProfiles();
  });

  // ---- Form sections ---------------------------------------------------------
  // Each section folds; its badge says how many of its boxes are filled ("(optional)" ones don't count).

  function sectionFields(card) {
    // dropdowns always hold a choice, so only typed boxes count
    return [...card.querySelectorAll("input[name], textarea[name]")].filter((el) =>
      !["radio", "checkbox", "hidden"].includes(el.type) && !el.disabled && !el.closest("[hidden], [data-extra]") &&
      !/optional|leave empty/i.test((el.closest("label") || {}).textContent || ""));
  }

  const sectionDone = (card) => sectionFields(card).every((el) => el.value.trim());

  function showProgress(form = C.form) {
    const cards = [...form.querySelectorAll(".card")];
    for (const [i, card] of cards.entries()) {
      const fields = sectionFields(card);
      const filled = fields.filter((el) => el.value.trim()).length;
      const badge = card.querySelector(".prog");
      const optional = card.hasAttribute("data-optional");
      // Just finished this section: open the next unfinished one, like turning a page.
      const done = !optional && filled === fields.length;
      if (done && card.dataset.done === "no") {
        const next = cards.slice(i + 1).find((c) => !c.hasAttribute("data-optional") && !sectionDone(c));
        if (next) next.open = true;
      }
      card.dataset.done = done ? "yes" : "no";
      badge.className = "prog" + (optional ? "" : filled === fields.length ? " done" : filled ? " todo" : "");
      badge.textContent = optional ? (filled ? `${filled} filled` : "only if needed")
        : filled === fields.length ? "✓ Done" : `${filled} of ${fields.length}`;
    }
  }

  // Only the first unfinished section open (on opening a student, not while typing).
  function foldSections(form = C.form) {
    const cards = [...form.querySelectorAll(".card")];
    const first = cards.find((c) => !c.hasAttribute("data-optional") && !sectionDone(c));
    for (const card of cards) { card.open = card === first; delete card.dataset.done; }
    showProgress(form);
  }

  // ---- Preview -------------------------------------------------------------

  function markedValues(values) {
    const out = {};
    for (const [k, v] of Object.entries(values)) {
      if (typeof v !== "string") continue;
      if (v === "") out[k] = F.OPTIONAL.has(k) ? "" : MISS_OPEN + (F.LABELS[k] || k) + MISS_CLOSE;
      else out[k] = OPEN + v + CLOSE;
    }
    return out;
  }

  // Pages are laid out at real size and zoomed to fit the preview column.
  function fitPreview() {
    const pages = page.firstElementChild;
    if (!pages) return;
    pages.style.zoom = 1;
    pages.style.zoom = Math.min(1, (page.clientWidth - 24) / pages.offsetWidth);
  }

  function highlight(html) {
    return html.split(OPEN).join("<mark>").split(CLOSE).join("</mark>")
      .split(MISS_OPEN).join('<mark class="miss">').split(MISS_CLOSE).join("</mark>");
  }

  function sheets(t, preview) {
    const values = valuesFor(t);
    if (t.pages) return DocForms.render(t, values, preview);
    return preview ? DocRender.renderPages(filledFiles(t, markedValues(values)), highlight, C.edited[t.file])
      : DocRender.renderPages(filledFiles(t, values), undefined, COUNTRIES[t.country].edited[t.file]);
  }

  function renderPreview() {
    const t = list()[C.current];
    if (!t) return;
    const scroll = page.scrollTop;
    page.innerHTML = '<div class="pages">' + sheets(t, true) + "</div>";
    // Hand edits only reach the PDF, so Word-only documents are edited in Word after download.
    if (pdfOk(t)) page.querySelectorAll(".flow").forEach((f) => {
      try { f.contentEditable = "plaintext-only"; } catch (e) { f.contentEditable = "true"; }  // older Firefox
    });
    page.scrollTop = scroll;
    resetBtn.disabled = !C.edited[t.file];
    wordOne.disabled = !wordOk(t);
    wordOne.title = wordOne.disabled ? "This one is saved as PDF" : "";
    downloadOne.disabled = !pdfOk(t);
    downloadOne.title = downloadOne.disabled ? "This one is saved as Word: use …as Word" : "";
    fitPreview();

    const missing = new Set();
    // The authorisation letter covers several students, so its blanks aren't this student's.
    const v = valuesFor(t);   // same for every document of this country
    for (const tt of list()) {
      if (tt.file !== AUTH && needed(tt, v)) missingFor(tt, v).forEach((m) => missing.add(m));
    }
    C.left = missing.size;   // shown in the saved-students list
    const wasOpen = !!status.querySelector("details[open]");
    status.className = "status" + (missing.size ? " warn" : " ok");
    status.textContent = C.edited[t.file] ? "Edited by hand — form changes don't reach this letter until Reset. " : "";
    if (!missing.size) status.append("✓ Everything is filled in — ready to save.");
    else {
      status.append(`${missing.size} ${missing.size === 1 ? "box is" : "boxes are"} still empty (red in the letter). `);
      const d = document.createElement("details");
      d.open = wasOpen;
      d.innerHTML = "<summary>Show which</summary>";
      d.append(" " + [...missing].join(", "));
      status.append(d);
    }
  }

  function renderTabs() {
    tabs.innerHTML = "";
    const v = list().length ? valuesFor(list()[0]) : {};
    list().forEach((t, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "tab");
      b.textContent = `${i + 1}. ${t.title}` + (C.word ? (wordOnly(t) ? " · Word" : " · PDF") : "") +
        (needed(t, v) ? "" : " · not needed") + (C.edited[t.file] ? " ✎" : "");
      b.setAttribute("aria-selected", String(i === C.current));
      b.onclick = () => { C.current = i; renderTabs(); renderPreview(); };
      tabs.appendChild(b);
    });
  }

  function renderAmountWords() {
    for (const span of C.form.querySelectorAll(".words")) {
      const raw = C.form.elements[span.dataset.for].value.trim();
      const n = F.parseAmount(raw);
      span.classList.toggle("bad", raw !== "" && Number.isNaN(n));
      span.textContent = raw === "" ? "" : Number.isNaN(n) ? "Numbers only, e.g. 4500000 or 45,00,000"
        : `₹ ${F.formatIndian(n)}/- (${F.amountInWords(n)} Only)`;
    }
  }

  // ---- Downloads -----------------------------------------------------------

  function safeName(s) {
    return (s || "Student").replace(/[\\/:*?"<>|]+/g, " ").trim();
  }

  const studentName = () => safeName(C.compute(readForm()).sName);

  function confirmMissing(items) {
    const missing = new Set();
    const v = items.length ? valuesFor(items[0]) : {};
    for (const t of items) missingFor(t, v).forEach((m) => missing.add(m));
    return !missing.size || window.confirm("These are still empty and will be left blank:\n\n• " +
      [...missing].join("\n• ") + "\n\nContinue anyway?");
  }

  // The browser's print window turns the pages into a PDF ("Save as PDF");
  // the page title becomes the suggested file name.
  function printLetters(items, name) {
    if (!confirmMissing(items)) return;
    const area = document.getElementById("print");
    area.innerHTML = items.map((t) => sheets(t, false)).join("");
    const title = document.title;
    document.title = name;
    window.addEventListener("afterprint", () => { document.title = title; area.innerHTML = ""; }, { once: true });
    rememberOtherSchool();
    window.print();
  }

  function save(blob, filename) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // Word files: one letter as .docx, several as a .zip of .docx. PDF forms have no Word version.
  async function downloadWord(items) {
    const v = items.length ? valuesFor(items[0]) : {};
    const word = items.filter((t) => wordOk(t) && (items.length === 1 || needed(t, v)));
    if (!word.length) return alert("This one is saved as PDF. Use “Save just this letter as PDF”.");
    if (!confirmMissing(word)) return;
    const student = studentName();
    const docs = [];
    for (const t of word) docs.push({ t, data: (await F.fillDocx(JSZip, t.bytes, v)).data });
    if (docs.length === 1) {
      save(new Blob([docs[0].data], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }),
        `${student} - ${docs[0].t.title}.docx`);
    } else {
      const zip = new JSZip();
      for (const { t, data } of docs) zip.file(`${student} - ${list().indexOf(t) + 1}. ${t.title}.docx`, data);
      save(await zip.generateAsync({ type: "blob" }), `${student} - ${C.bundle}.zip`);
    }
    rememberOtherSchool();
  }

  const fail = (e) => alert("Something went wrong: " + e.message);

  // ---- Setup ---------------------------------------------------------------

  function isoDate(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function update() {
    if (country === "ph") document.getElementById("oldPpBoxes").hidden = C.form.elements.hasOldPp.checked;
    showProgress();
    renderTabs();   // "not needed" labels follow the form
    if (country === "za") {
      const form = C.form;
      const sponsor = form.elements.osWho.value === "sponsor";
      document.getElementById("osAgeBox").hidden = sponsor;
      document.getElementById("osFatherBox").hidden = !sponsor;
      const school = readForm(true).school || "";
      document.getElementById("otherSchool").hidden = school !== "other";
      document.getElementById("savedNote").hidden = !school.startsWith("saved:");
      renderAmountWords();
    }
    renderPreview();
  }

  async function setCountry(code) {
    country = code;
    C = COUNTRIES[code];
    storeJson(COUNTRY_KEY, code);
    document.querySelectorAll('input[name="country"]').forEach((r) => { r.checked = r.value === code; });
    for (const [k, c] of Object.entries(COUNTRIES)) c.form.hidden = k !== code;
    document.body.dataset.country = code;
    tabs.innerHTML = "";
    if (!list().length) {
      page.innerHTML = "";
      status.className = "status";
      status.textContent = "Loading the documents…";
      try { await loadCountry(code); }
      catch (e) { status.className = "status warn"; status.textContent = "Could not load the templates: " + e.message; return; }
    }
    if (code !== country) return;   // switched again while loading
    // First visit to this country since the page opened: reopen the student that was open last time.
    if (!C.opened) {
      C.opened = true;
      const id = loadJson(OPEN_KEY, {})[code];
      if (id && LS && P.load(LS, id)) return openProfile(id);
      foldSections();
    }
    // Its student was changed in another tab while this country was in the background.
    if (C.stale && C.profileId) return openProfile(C.profileId, true);
    renderTabs();
    update();
    renderProfiles();
  }

  for (const [code, c] of Object.entries(COUNTRIES)) {
    const form = c.form;
    form.addEventListener("input", (e) => {
      if (STAFF.includes(e.target.name)) saveStaff();
      if (code === country) { update(); autosave(); }
    });
    form.addEventListener("change", () => { if (code === country) { update(); autosave(); } });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const v = list().length ? valuesFor(list()[0]) : {};
      // The authorisation letter names other students too: it is saved from its own tab only.
      printLetters(list().filter((t) => pdfOk(t) && t.file !== AUTH && needed(t, v)), `${studentName()} - ${C.bundle}`);
    });
    form.querySelector("[data-act=word]").addEventListener("click", () => downloadWord(list()).catch(fail));
    form.querySelector("[data-act=clear]").addEventListener("click", () => { if (newStudent()) window.scrollTo(0, 0); });
  }
  document.querySelectorAll('input[name="country"]').forEach((r) => r.addEventListener("change", () => setCountry(r.value)));

  downloadOne.addEventListener("click", () => {
    const t = list()[C.current];
    if (t && pdfOk(t)) printLetters([t], t.file === AUTH ? t.title : `${studentName()} - ${t.title}`);
  });
  wordOne.addEventListener("click", () => { const t = list()[C.current]; if (t) downloadWord([t]).catch(fail); });
  window.addEventListener("resize", fitPreview);
  page.addEventListener("input", () => {
    const t = list()[C.current];
    const first = !C.edited[t.file];
    C.edited[t.file] = [...page.querySelectorAll(".flow > .p")].map((p) => p.outerHTML);
    if (first) { renderTabs(); resetBtn.disabled = false; }
    autosave();
  });
  // Re-split the pages once typing in a letter is done (text may have grown past a page).
  page.addEventListener("focusout", () => { const t = list()[C.current]; if (t && C.edited[t.file]) renderPreview(); });
  resetBtn.addEventListener("click", () => {
    const t = list()[C.current];
    if (!window.confirm("Undo your typed changes to this letter and fill it from the form again?")) return;
    delete C.edited[t.file];
    renderTabs();
    renderPreview();
    autosave();
  });
  document.getElementById("forgetSchool").addEventListener("click", () => {
    const m = /^saved:(\d+)$/.exec(readForm(true).school || "");
    const l = loadSchools();
    if (!m || !l[m[1]] || !window.confirm(`Remove "${l[m[1]].school}" from the saved schools?`)) return;
    l.splice(Number(m[1]), 1);
    storeJson(SCHOOLS_KEY, l);
    renderSavedSchools();
    C.form.elements.school.value = "mach1";
    update();
    autosave();
  });

  const today = isoDate(new Date());
  COUNTRIES.ph.form.elements.date.value = today;
  restoreStaff();
  renderSavedSchools();
  for (const c of Object.values(COUNTRIES)) c.blank = formState(c);   // an untouched form, to spot unsaved typing
  setCountry(loadJson(COUNTRY_KEY, "za") === "ph" ? "ph" : "za");
})();
