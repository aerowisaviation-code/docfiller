// The two flat PDF forms (Philippines): each page is shown as its picture (made by
// tools/build_templates.py) with the answers written on top at fixed spots.
// Positions are PDF points from the page's top-left; y is the text baseline, ticks give the box centre.
(function (root) {
  "use strict";

  // Answers are typed in capitals (the visa form asks for block letters); emails stay as typed.
  // The new form pages already carry the fixed answers (single entry, occupation, purpose,
  // 59 days, Manila, document ticks and list, every Yes/No); only the student's own details go on top.
  const VISA = [
    { x: 36, y: 143, k: "surname", w: 200, need: "Surname" },
    { x: 242, y: 143, k: "givenNames", w: 245, need: "First name" },
    { tick: [44.2, 162], on: (v) => v.male }, { tick: [80.7, 161.8], on: (v) => !v.male },
    { x: 191, y: 166, text: "Indian", w: 145 },
    { x: 345, y: 166, k: "dob", w: 140, need: "Date of birth" },
    { x: 36, y: 187, k: "birthPlace", w: 240, need: "Place of birth" },
    { x: 58, y: 200, k: "age", w: 60, need: "Date of birth", show: "Age" },
    { tick: [286, 183.8], on: (v) => v.civil === "single" }, { tick: [336.3, 183.5], on: (v) => v.civil === "widowed" },
    { tick: [286, 192.9], on: (v) => v.civil === "separated" }, { tick: [286, 202.8], on: (v) => v.civil === "married" },
    { x: 36, y: 231, k: "visaContact", w: 240, need: "Student mobile" },
    { x: 36, y: 258, k: "address", w: 520, need: "Home address" },
    { x: 36, y: 318, k: "fatherName", w: 245, need: "Father's name" },
    { x: 287, y: 318, k: "motherName", w: 270, need: "Mother's name" },
    { x: 36, y: 350, text: "N/A", w: 300 },
    { x: 36, y: 387, k: "passport", w: 128, need: "Passport no." },
    { x: 169, y: 387, k: "ppPlace", w: 108, need: "Passport place of issue" },
    { x: 282, y: 387, k: "ppIssue", w: 145, need: "Passport issue date" },
    { x: 434, y: 387, k: "ppExpiry", w: 125, need: "Passport expiry date" },
    { x: 191, y: 452, k: "nationalId", w: 115, need: "National ID no." },
    // Page 2: the name sits above the applicant's line, leaving room to sign; the date is filled in at submission.
    { page: 1, x: 389.5, y: 257, k: "sName", w: 200, center: true, need: "First name", show: "Student name" },
  ];

  // Landline N/A, the CPL / IR / MEL, self-sponsored and consultancy ticks and
  // "AEROWIS AVIATION LLP" are printed on the new page.
  const REGISTRATION = [
    { x: 164, y: 186, k: "sFirst", w: 120, center: true, need: "First name" },
    { x: 295, y: 186, k: "sMiddle", w: 110, center: true },
    { x: 428, y: 186, k: "surname", w: 140, center: true, need: "Surname" },
    { x: 172, y: 218, k: "addr1", w: 340, need: "Home address" },
    { x: 175, y: 239, k: "addr2", w: 340 }, { x: 175, y: 260, k: "addr3", w: 340 },
    { x: 141, y: 280, k: "sMobile", w: 136, need: "Student mobile" },
    { x: 106, y: 301, k: "sEmail", w: 131, raw: true, need: "Student email" },
    { x: 262, y: 301, k: "sex", w: 50 },
    { x: 398, y: 301, k: "civilText", w: 105 },
    { x: 405, y: 322, k: "religion", w: 105, need: "Religion" },
    { x: 117, y: 343, k: "age", w: 70, need: "Date of birth", show: "Age" },
    { x: 440, y: 343, k: "dob", w: 72, need: "Date of birth" },
    { x: 174, y: 363, k: "birthPlace", w: 60, need: "Place of birth" },
    { x: 474, y: 363, k: "health", w: 86, need: "Condition of health" },
    { x: 190, y: 405, k: "passport", w: 72, need: "Passport no." },
    { x: 396, y: 405, k: "joinMonth", w: 80, need: "Batch start date", show: "Batch start" },
    { x: 495, y: 405, k: "joinYear", w: 16 },
    { x: 206, y: 425, k: "ppExpiry", w: 62, need: "Passport expiry date", show: "Expiry date" },
    { x: 330, y: 613, k: "accommodation", w: 125, need: "Stay in ROYHLE accommodation" },
    { x: 158, y: 654, k: "fatherName", w: 70, need: "Father's name" },
    { x: 270, y: 654, k: "fatherEmail", w: 88, raw: true, need: "Father's email" },
    { x: 434, y: 654, k: "fatherMobile", w: 85, need: "Father's mobile" },
    { x: 158, y: 675, k: "motherName", w: 70, need: "Mother's name" },
    { x: 270, y: 675, k: "motherEmail", w: 88, raw: true, need: "Mother's email" },
    { x: 434, y: 675, k: "motherMobile", w: 85, need: "Mother's mobile" },
    { x: 177, y: 706, k: "sName", w: 82, need: "First name", show: "Student name" },
    // Date and Place are written by hand.
  ];

  // South Africa study checklist: ticks and N/A are printed; signature and date are left for the student.
  const CHECKLIST = [
    { page: 2, x: 50, y: 652, k: "sName", w: 230, raw: true, need: "Student name" },
    { page: 3, x: 306, y: 732, k: "initials", w: 210, raw: true, need: "Student name", show: "Initials & surname" },
    { page: 3, x: 306, y: 752, k: "passport", w: 210, need: "Passport no." },
  ];

  const FIELDS = { ZA_T06_Study_Checklist: CHECKLIST, T02_Visa_Application_Form: VISA, T05_Registration_Form: REGISTRATION };

  // Up to three lines for the registration form's address, filled in order.
  function addressRows(text, max) {
    const rows = [""];
    for (const part of String(text || "").split(",").map((s) => s.trim()).filter(Boolean)) {
      const r = rows.length - 1;
      if (rows[r] && (rows[r] + ", " + part).length > max && rows.length < 3) rows.push(part);
      else rows[r] = rows[r] ? rows[r] + ", " + part : part;
    }
    return rows;
  }

  function extra(v) {
    const [addr1, addr2, addr3] = addressRows(v.address, 62);
    const civilText = { single: "Single", married: "Married", widowed: "Widowed", separated: "Legally separated" }[v.civil] || "";
    return Object.assign({}, v, { addr1, addr2, addr3, civilText });
  }

  const textOf = (f, v) => f.text != null ? f.text : String(v[f.k] == null ? "" : v[f.k]);

  function missing(tpl, values) {
    const v = extra(values);
    return (FIELDS[tpl.file] || []).filter((f) => f.need && !textOf(f, v).trim()).map((f) => f.need);
  }

  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  let canvas;
  // Font size (px) that fits text into maxW px, from size px down to 40% of it (small beats cut off).
  function fit(text, size, maxW) {
    canvas = canvas || document.createElement("canvas");
    const c = canvas.getContext("2d");
    c.font = `${size}px Arial, Helvetica, sans-serif`;
    const w = c.measureText(text).width;
    return w <= maxW ? size : Math.max(size * maxW / w, size * 0.4);
  }

  // Same sheet size as render.js (A4, 1100 px tall); the page picture is scaled to that height.
  const SHEET = { w: 793, h: 1100 };

  // preview: highlight filled answers and show missing ones in red.
  function render(tpl, values, preview) {
    const v = extra(values);
    const fields = FIELDS[tpl.file] || [];
    return tpl.pages.map((pg, i) => {
      const s = SHEET.h / pg.h, ox = (SHEET.w - pg.w * s) / 2;
      let html = "";
      for (const f of fields.filter((f) => (f.page || 0) === i)) {
        if (f.tick) {
          if (!f.on(v)) continue;
          html += `<span class="ans tick" style="left:${ox + f.tick[0] * s}px;top:${f.tick[1] * s}px;font-size:${10 * s}px">✓</span>`;
          continue;
        }
        let text = textOf(f, v).trim();
        let cls = "ans";
        if (!text) {
          if (!preview || !f.need) continue;
          text = f.show || f.need;   // show: a box worked out from another one (age)
          cls += " miss";
        } else if (!f.raw && !cls.includes("miss")) text = text.toUpperCase();
        const size = cls.includes("miss") ? 7 * s : fit(text, 9 * s, f.w * s);
        const left = ox + f.x * s - (f.center ? f.w * s / 2 : 0);
        const inner = preview ? `<mark${cls.includes("miss") ? ' class="miss"' : ""}>${esc(text)}</mark>` : esc(text);
        html += `<span class="${cls}" style="left:${left}px;top:${(f.y - 9 * 0.8) * s}px;width:${f.w * s}px;font-size:${size}px;` +
          `${f.center ? "text-align:center;" : ""}">${inner}</span>`;
      }
      pg.url = pg.url || URL.createObjectURL(new Blob([pg.svg], { type: "image/svg+xml" }));
      return `<div class="sheet form" style="width:${SHEET.w}px;height:${SHEET.h}px">` +
        `<img class="bg" src="${pg.url}" alt="" style="left:${ox}px;width:${pg.w * s}px;height:${SHEET.h}px">${html}</div>`;
    }).join("");
  }

  const api = { render, missing, FIELDS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DocForms = api;
})(typeof window !== "undefined" ? window : globalThis);
