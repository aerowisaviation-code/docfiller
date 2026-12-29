// Core logic for filling the visa letter templates. Works in the browser
// (window.DocFill) and in Node (require('./fill.js')) for the tests.
(function (root) {
  "use strict";

  const SCHOOLS = {
    mach1: {
      school: "Mach1 Aviation Academy",
      airfield: "Springs",
      address: "9, Ninth Road, Vlakfontein, 69-IR, Benoni 1501",
      residenceProof: true,   // its covering letter also lists the tax invoice
    },
    worcester: {
      school: "Worcester Flying School",
      airfield: "Worcester",
      address: "6 Vreugde Avenue, Worcester West, 6850",
    },
  };

  // Shown in the preview and in the "missing" warning.
  const LABELS = {
    sName: "Student name", passport: "Passport no.", pName: "Parent's name",
    spName: "Other parent's name", pAge: "Parent's age", pProfession: "Profession", aProfession: "Profession",
    address: "Home address", addressBlock: "Home address",
    propCents: "Property (cents)", propPlace: "Property place", propDistrict: "Property district",
    propValue: "Property value", propWords: "Property value", goldSov: "Gold (sovereigns)",
    goldValue: "Gold value", goldWords: "Gold value", incomeValue: "Annual income",
    incomeWords: "Annual income", company: "Company / business", mobile91: "Student mobile",
    sNameCap: "Student name", school: "School name", airfield: "School town", saAddress: "Student's address in SA",
    vfsName: "Aerowis staff member's name", vfsAadhaar: "Aerowis staff member's Aadhaar no.",
    osName: "Name as in the passport", osOther: "Other name", osAge: "Age (one and same affidavit)",
    osFather: "Father's name (one and same affidavit)",
  };

  // ---- Numbers ---------------------------------------------------------

  const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen",
    "Eighteen", "Nineteen"];
  const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  function belowHundred(n) {
    return n < 20 ? ONES[n] : (TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : ""));
  }

  function belowThousand(n) {
    const h = Math.floor(n / 100), rest = n % 100;
    return [h ? ONES[h] + " Hundred" : "", rest ? belowHundred(rest) : ""].filter(Boolean).join(" ");
  }

  // Indian numbering: 4500000 -> "Forty Five Lakh".
  function amountInWords(n) {
    if (!Number.isFinite(n) || n < 0) return "";
    n = Math.floor(n);
    if (n === 0) return "Zero";
    const crore = Math.floor(n / 1e7);
    const lakh = Math.floor((n % 1e7) / 1e5);
    const thousand = Math.floor((n % 1e5) / 1e3);
    const rest = n % 1e3;
    const parts = [];
    if (crore) parts.push(amountInWords(crore) + " Crore");
    if (lakh) parts.push(belowHundred(lakh) + " Lakh");
    if (thousand) parts.push(belowHundred(thousand) + " Thousand");
    if (rest) parts.push(belowThousand(rest));
    return parts.join(" ");
  }

  // 4500000 -> "45,00,000"
  function formatIndian(n) {
    const s = String(Math.floor(n));
    if (s.length <= 3) return s;
    const last3 = s.slice(-3);
    const head = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
    return head + "," + last3;
  }

  // Accepts "4500000", "45,00,000", "45 00 000". Returns NaN if not a number.
  function parseAmount(text) {
    const clean = String(text || "").replace(/[,\s₹]|rs\.?|\/-/gi, "");
    return /^\d+(\.\d+)?$/.test(clean) ? Number(clean) : NaN;
  }

  // ---- Form -> placeholder values ----------------------------------------

  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  function listWithAnd(items) {
    return items.length <= 1 ? items.join("") : items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
  }

  // Address typed over several lines is kept as lines; one long line is
  // split at the commas for the address block under the signature.
  function addressLines(text) {
    const byLine = String(text || "").split(/\n/).map((l) => l.trim().replace(/,+$/, "").trim()).filter(Boolean);
    if (byLine.length > 1) return byLine;
    return String(text || "").split(",").map((l) => l.trim()).filter(Boolean);
  }

  function amount(form, key) {
    const n = parseAmount(form[key]);
    return Number.isNaN(n) ? { value: String(form[key] || "").trim(), words: "" }
      : { value: formatIndian(n), words: amountInWords(n) };
  }

  // shortcut: assumes an Indian number when no country code is typed
  const withCode = (mobile) => (!mobile || mobile.startsWith("+") ? mobile : "+91 " + mobile);

  // "Mishal Sudheer" -> "M Sudheer". shortcut: takes the last word as the surname; the form has a box to correct it.
  function initials(name) {
    const words = name.split(/\s+/).filter(Boolean);
    return words.map((x, i) => (i < words.length - 1 ? x[0].toUpperCase() : x)).join(" ");
  }

  function computeValues(form) {
    const t = (k) => String(form[k] || "").trim();
    const isSon = form.sGender !== "daughter";
    const isFather = form.sponsor !== "mother";
    const business = form.incomeType === "business";
    const school = form.school === "other"
      ? { school: t("oSchool"), airfield: t("oTown"), address: t("oAddress") }
      : SCHOOLS[form.school] || SCHOOLS.mach1;
    const his = isSon ? "his" : "her";
    const siblings = t("siblings").split(/,|\band\b|\n/).map((s) => s.trim()).filter(Boolean);
    const lines = addressLines(form.address);
    const prop = amount(form, "propValue"), gold = amount(form, "goldValue"), income = amount(form, "incomeValue");
    // One and the same person affidavit: about the student, or the sponsor when their name differs.
    const osSponsor = form.osWho === "sponsor";
    const extraDocs = [form.oldPpUndertaking && "undertaking for non-submission of old passport",
      t("osOther") && "one and same affidavit"].filter(Boolean).join(" and ");
    const listNumbers = Object.fromEntries([16, 17, 18, 19, 20, 21, 22, 23].map((n) =>
      ["n" + n, String(school.residenceProof ? n : n - 1)]));   // covering letter: item 15 is Mach1 only

    return {
      sName: t("sName"),
      sTitle: isSon ? "Mr" : "Ms",
      sTitleCap: isSon ? "MR" : "MS", sNameCap: t("sName").toUpperCase(),
      child: isSon ? "son" : "daughter",
      childs: isSon ? "son’s" : "daughter’s",
      his, he: isSon ? "he" : "she", He: isSon ? "He" : "She",
      passport: t("passport").toUpperCase(),
      pName: t("pName"),
      pTitle: isFather ? "Mr" : "Mrs",
      pRel: isFather ? "father" : "mother",
      pRelCap: isFather ? "Father" : "Mother",
      pAge: t("pAge"),
      pProfession: t("pProfession"),
      aProfession: t("pProfession") ? (/^[aeiou]/i.test(t("pProfession")) ? "an " : "a ") + t("pProfession") : "",
      spName: t("spName"),
      spTitle: isFather ? "Mrs" : "Mr",
      spouseRel: isFather ? "wife" : "husband",
      siblingClause: siblings.length
        ? ` and ${his} ${siblings.length > 1 ? "siblings" : "sibling"} ${listWithAnd(siblings)}` : "",
      famSep: siblings.length ? "," : " and",
      company: t("company"),
      incomeMain: business ? "business income" : "salary",
      incomeShort: business ? "business" : "salary",
      address: lines.join(", "),
      addressBlock: lines.join("\n"),
      school: school.school, airfield: school.airfield,
      saAddress: school.address,
      residenceProof: school.residenceProof ? "Proof of residence (tax invoice)" : "",
      extraDocs: cap(extraDocs), ...listNumbers,
      propCents: t("propCents"), propPlace: t("propPlace"), propDistrict: t("propDistrict"),
      propValue: prop.value, propWords: prop.words,
      goldSov: t("goldSov"), goldValue: gold.value, goldWords: gold.words,
      incomeValue: income.value, incomeWords: income.words,
      sEmail: t("sEmail"), mobile91: withCode(t("sMobile")),
      vfsTitle: form.vfsTitle === "Ms" ? "Ms" : "Mr", vfsName: t("vfsName"), vfsAadhaar: t("vfsAadhaar"),
      osOther: t("osOther"), osName: osSponsor ? t("pName") : t("sName"),
      osChild: (osSponsor ? isFather : isSon) ? "son" : "daughter",
      osFather: osSponsor ? t("osFather") : t(isFather ? "pName" : "spName"),
      osAge: osSponsor ? t("pAge") : t("osAge"),
      initials: t("sInitials") || initials(t("sName")),   // study checklist
    };
  }

  // ---- Philippines -------------------------------------------------------

  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September",
    "October", "November", "December"];

  function isoParts(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null;
  }
  const pad = (n) => String(n).padStart(2, "0");
  // "2026-12-05" -> "05-Dec-2026" (the PH templates), "05/12/26", "05/12/2026" (the visa form)
  function dmy(iso, style) {
    const p = isoParts(iso);
    if (!p) return "";
    if (style === "/yy") return `${pad(p.d)}/${pad(p.m)}/${String(p.y).slice(2)}`;
    if (style === "/yyyy") return `${pad(p.d)}/${pad(p.m)}/${p.y}`;
    return `${pad(p.d)}-${MONTHS[p.m - 1]}-${p.y}`;
  }
  function addDays(iso, n) {
    const p = isoParts(iso);
    if (!p) return "";
    const d = new Date(Date.UTC(p.y, p.m - 1, p.d + n));
    return d.toISOString().slice(0, 10);
  }
  function ageOn(birthIso, onIso) {
    const b = isoParts(birthIso), o = isoParts(onIso);
    if (!b || !o) return "";
    return String(o.y - b.y - (o.m < b.m || (o.m === b.m && o.d < b.d) ? 1 : 0));
  }
  // "5000" -> "5,000"; anything that isn't a number is kept as typed.
  function usd(text) {
    const n = parseAmount(String(text || "").replace(/usd|\$/gi, ""));
    return Number.isNaN(n) ? String(text || "").trim() : n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  }

  // batch: the students picked for the authorisation letter, [{ name, passport }] (up to 3).
  function computePhValues(form, batch = []) {
    const t = (k) => String(form[k] || "").trim();
    const male = form.sSex !== "female";
    const isFather = form.sponsor !== "mother";
    const lines = addressLines(form.address);
    const date = form.date || "";
    const start = isoParts(form.batchStart);
    return {
      // Word templates
      sName: [t("sFirst"), t("sMiddle"), t("sSurname")].filter(Boolean).join(" "),
      sFirst: t("sFirst"), sTitle: male ? "Mr" : "Ms",
      child: male ? "son" : "daughter", his: male ? "his" : "her",
      sEmail: t("sEmail"), sMobile: t("sMobile"),
      address: lines.join(", "), addressBlock: lines.join("\n"),
      passport: t("passport").toUpperCase(),
      batchStart: dmy(form.batchStart),
      sponsorName: t(isFather ? "fatherName" : "motherName"), spRel: isFather ? "father" : "mother",
      spAge: t("spAge"), spPassport: t("spPassport").toUpperCase(), spPpPlace: t("spPpPlace"),
      spPpDate: dmy(form.spPpDate), spAddress: t("spAddress") ? addressLines(form.spAddress).join(", ") : lines.join(", "),
      feeUsd: usd(form.feeUsd), otherUsd: usd(form.otherUsd), livingUsd: usd(form.livingUsd),
      city: t("city"), date: dmy(date), replyBy: dmy(addDays(date, 7)),
      regNo: t("regNo"), course: t("course"),
      parentEmail: t(isFather ? "fatherEmail" : "motherEmail") || t(isFather ? "motherEmail" : "fatherEmail"),
      // PDF forms only (forms.js)
      surname: t("sSurname"), givenNames: [t("sFirst"), t("sMiddle")].filter(Boolean).join(" "),
      sMiddle: t("sMiddle"), male, sex: male ? "Male" : "Female",
      dob: dmy(form.sDob, "/yyyy"), age: ageOn(form.sDob, date),
      birthPlace: t("sBirthPlace"), civil: form.sCivil || "single", religion: t("sReligion"), health: t("sHealth"),
      nationalId: t("nationalId"),
      ppPlace: t("ppPlace"), ppIssue: dmy(form.ppIssue, "/yyyy"), ppExpiry: dmy(form.ppExpiry, "/yyyy"),
      fatherName: t("fatherName"), fatherEmail: t("fatherEmail"), fatherMobile: t("fatherMobile"),
      motherName: t("motherName"), motherEmail: t("motherEmail"), motherMobile: t("motherMobile"),
      // shortcut: assumes an Indian number when no country code is typed
      visaContact: /^\+/.test(t("sMobile")) || !t("sMobile") ? t("sMobile") : "+91-" + t("sMobile"),
      accommodation: form.accommodation === "yes" ? "Yes" : form.accommodation === "no" ? "No" : "",
      joinMonth: start ? MONTHS_LONG[start.m - 1] : "", joinYear: start ? String(start.y).slice(2) : "",
      // Old passport declaration (unless the student has the physical old passport)
      oldPpNeeded: !form.hasOldPp,
      ...Object.fromEntries([1, 2, 3].flatMap((i) => [["oldPp" + i, t("oldPp" + i).toUpperCase()],
        // the line stays when any of its three boxes is filled, so a forgotten number is reported
        ["oldRow" + i, t("oldPp" + i) || form["oldPpDate" + i] || t("oldPpPlace" + i) ? "1" : ""],
        ["oldPpDate" + i, dmy(form["oldPpDate" + i])], ["oldPpPlace" + i, t("oldPpPlace" + i)]])),
      // Authorisation letter: the Aerowis person at the Consulate and the students they act for
      ...authValues(form, batch),
    };
  }

  const ACTIONS = { both: "submit the visa applications and collect the passports",
    submit: "submit the visa applications", collect: "collect the passports" };

  function authValues(form, batch) {
    const t = (k) => String(form[k] || "").trim();
    const ms = form.authTitle === "Ms";
    const act = ACTIONS[form.authAct] ? form.authAct : "both";
    const out = { authFull: t("authName") ? `${ms ? "Ms" : "Mr"} ${t("authName")}` : "", authHim: ms ? "her" : "him",
      authAadhaar: t("authAadhaar"), authAction: ACTIONS[act],
      ackEnclosure: act === "submit" ? "" : "; (3) Consulate acknowledgement letter(s)",
      signName: t("signName"), signTitle: t("signTitle") };
    [0, 1, 2].forEach((i) => {
      const s = batch[i] || {};
      out[`st${i + 1}Name`] = String(s.name || "").trim();
      out[`st${i + 1}Pp`] = String(s.passport || "").trim().toUpperCase();
    });
    return out;
  }

  Object.assign(LABELS, {
    sFirst: "First name", sEmail: "Student email", sMobile: "Student mobile", batchStart: "Batch start date",
    sponsorName: "Sponsor's name (father/mother)", spAge: "Sponsor's age", spPassport: "Sponsor's passport no.",
    spPpPlace: "Sponsor's passport place of issue", spPpDate: "Sponsor's passport issue date", spAddress: "Home address",
    feeUsd: "Course fee (USD)", otherUsd: "Other expenses (USD)", livingUsd: "Living expenses (USD)",
    city: "City (where signed)", date: "Date", replyBy: "Date", regNo: "Aerowis reg. no.", course: "Course",
    parentEmail: "Parent's email",
    oldPp1: "Old passport no.", oldPpDate1: "Old passport issue date", oldPpPlace1: "Old passport place of issue",
    oldPp2: "2nd old passport no.", oldPpDate2: "2nd old passport issue date", oldPpPlace2: "2nd old passport place of issue",
    oldPp3: "3rd old passport no.", oldPpDate3: "3rd old passport issue date", oldPpPlace3: "3rd old passport place of issue",
    st1Name: "Students for the authorisation letter", st1Pp: "Picked student's passport no.",
    st2Pp: "Picked student's passport no.", st3Pp: "Picked student's passport no.",
    authFull: "Authorised person's name", authAadhaar: "Authorised person's Aadhaar no.",
    signName: "Signatory name", signTitle: "Signatory designation",
  });

  // ---- Filling the .docx -------------------------------------------------

  const PART_RE = /^word\/(document|header\d+|footer\d+)\.xml$/;
  // Siblings may be none; residenceProof and extraDocs drop their line from the covering letter's list.
  // oldRow2/3 and st2/3Name: their whole line is left out when empty; ackEnclosure only when collecting.
  const OPTIONAL = new Set(["siblingClause", "residenceProof", "extraDocs", "oldRow2", "oldRow3", "st2Name", "st3Name", "ackEnclosure"]);
  // A paragraph starting with {{?key}} is removed when that value is empty (see build_templates.py "cond").
  const COND_P = /<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*?\{\{\?(\w+)\}\}[\s\S]*?<\/w:p>/g;

  function escapeXml(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  // Placeholders sit whole inside one <w:t>, so a newline in a value can
  // close the text, add a line break and reopen it.
  function fillXml(xml, values, missing) {
    xml = xml.replace(COND_P, (p, key) => (values[key] == null || values[key] === "" ? "" : p.replace(/\{\{\?\w+\}\}/g, "")));
    return xml.replace(/\{\{(\w+)\}\}/g, (_, key) => {
      const v = values[key];
      if (v == null || v === "") {
        if (!OPTIONAL.has(key) && missing) missing.add(LABELS[key] || key);
        return "";
      }
      return escapeXml(String(v)).replace(/\n/g, '</w:t><w:br/><w:t xml:space="preserve">');
    });
  }

  // Returns { data: Uint8Array of the filled .docx, missing: [labels] }.
  async function fillDocx(JSZip, templateBytes, values) {
    const zip = await JSZip.loadAsync(templateBytes);
    const missing = new Set();
    for (const name of Object.keys(zip.files)) {
      if (!PART_RE.test(name)) continue;
      const xml = await zip.file(name).async("string");
      zip.file(name, fillXml(xml, values, missing));
    }
    const data = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    return { data, missing: [...missing] };
  }

  const api = { SCHOOLS, LABELS, OPTIONAL, amountInWords, formatIndian, parseAmount, addressLines,
    computeValues, computePhValues, fillXml, fillDocx, PART_RE };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DocFill = api;
})(typeof window !== "undefined" ? window : globalThis);
