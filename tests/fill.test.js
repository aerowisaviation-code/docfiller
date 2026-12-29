// Run with: node --test tests/
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const JSZip = require("../vendor/jszip.min.js");
const F = require("../fill.js");

const ROOT = path.join(__dirname, "..");
// Every Word template in the bundle, so a new or renamed one can't slip past these checks.
const FILES = bundle("templates.js").filter((t) => !t.pages).map((t) => t.file);

const SON_FATHER = {
  sName: "Arjun Nair", sGender: "son", passport: "z1234567", sMobile: "9000000001", sEmail: "arjun@example.com",
  sponsor: "father", pName: "Ravi Nair", spName: "Lekha Nair", pAge: "52", pProfession: "Engineer",
  incomeType: "salary", company: "Kerala Builders", vfsTitle: "Ms", vfsName: "Anu Thomas", vfsAadhaar: "1234 5678 9012",
  osOther: "Arjun R Nair", osAge: "20",
  siblings: "Anand Nair", address: "Thekkethil House, Kakkanad, Ernakulam, Kerala 682030",
  school: "mach1", propCents: "25", propPlace: "Kakkanad", propDistrict: "Ernakulam",
  propValue: "4500000", goldValue: "12,50,000", goldSov: "40", incomeValue: "1800000",
};

const DAUGHTER_MOTHER = Object.assign({}, SON_FATHER, {
  sName: "Meera Das", sGender: "daughter", sponsor: "mother", pName: "Sudha Das", spName: "Mohan Das",
  incomeType: "business", siblings: "", school: "worcester", osOther: "Meera D",
  address: "Rose Villa\nPattom\nThiruvananthapuram",
});

async function fillText(file, form) {
  const bytes = fs.readFileSync(path.join(ROOT, "templates", "za", file + ".docx"));
  const { data, missing } = await F.fillDocx(JSZip, bytes, F.computeValues(form));
  const zip = await JSZip.loadAsync(data);
  let text = "";
  for (const name of Object.keys(zip.files).filter((n) => F.PART_RE.test(n)).sort()) {
    const xml = await zip.file(name).async("string");
    text += xml.replace(/<w:br\/>/g, "\n").replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, "") + "\n";
  }
  return { text: text.replace(/&amp;/g, "&"), missing };
}

test("amount in words uses Indian numbering", () => {
  assert.strictEqual(F.amountInWords(4500000), "Forty Five Lakh");
  assert.strictEqual(F.amountInWords(1250000), "Twelve Lakh Fifty Thousand");
  assert.strictEqual(F.amountInWords(25075300), "Two Crore Fifty Lakh Seventy Five Thousand Three Hundred");
  assert.strictEqual(F.amountInWords(101), "One Hundred One");
  assert.strictEqual(F.formatIndian(4500000), "45,00,000");
  assert.strictEqual(F.formatIndian(125000000), "12,50,00,000");
  assert.strictEqual(F.formatIndian(950), "950");
  assert.strictEqual(F.parseAmount("45,00,000"), 4500000);
  assert.ok(Number.isNaN(F.parseAmount("forty lakh")));
});

test("address splits at commas or lines", () => {
  assert.deepStrictEqual(F.addressLines("A House, B Road, C"), ["A House", "B Road", "C"]);
  assert.deepStrictEqual(F.addressLines("A House, B Road\nC"), ["A House, B Road", "C"]);
});

const WITH_SCHOOL = FILES.filter((f) => !/T07|T09/.test(f));

for (const file of FILES) {
  test(`${file}: son/father and daughter/mother fill every placeholder`, async () => {
    const a = await fillText(file, SON_FATHER);
    assert.deepStrictEqual(a.missing, []);
    assert.ok(a.text.includes("Arjun Nair"));
    assert.ok(!/\bher\b|\bshe\b|\bdaughter|Mrs Ravi|Worcester/.test(a.text), "wrong gender or school wording");
    const b = await fillText(file, DAUGHTER_MOTHER);
    assert.deepStrictEqual(b.missing, []);
    assert.ok(!/\bhis\b|\bhe\b|\bson\b|Mach1|Benoni/.test(b.text), "wrong gender or school wording");
    for (const { text } of [a, b]) {
      assert.ok(!/\{\{|\[|\]|undefined|Use the same form/.test(text), "nothing of the template is left");
      assert.ok(/Date:\s+\/\s+\/|Date:\n/.test(text), "date left blank to write by hand");
    }
  });
}

test("sponsorship letter wording", async () => {
  const a = (await fillText("ZA_T05_Sponsorship_Letter", SON_FATHER)).text;
  assert.ok(a.includes("I, Mr Ravi Nair, aged 52 years, father of Mr Arjun Nair, permanent resident of Thekkethil House, Kakkanad, Ernakulam, Kerala 682030, solemnly"));
  assert.ok(a.includes("my family: my wife Mrs Lekha Nair, my son Arjun Nair and his sibling Anand Nair.\n"));
  assert.ok(a.includes("I am working as an Engineer at Kerala Builders. My salary is the main source"));
  assert.ok(a.includes("25 cents of property at Kakkanad, Ernakulam, Kerala, which would fetch more than ₹45,00,000/- (Rupees Forty Five Lakh only)."));
  assert.ok(a.includes("40 sovereigns") && a.includes("₹12,50,000/- (Rupees Twelve Lakh Fifty Thousand only)"));
  assert.ok(a.includes("I earn ₹18,00,000/- (Rupees Eighteen Lakh only) a year through my salary."));
  assert.ok(a.includes("Ravi Nair (Father)\nThekkethil House\nKakkanad\nErnakulam\nKerala 682030"));
  const b = (await fillText("ZA_T05_Sponsorship_Letter", DAUGHTER_MOTHER)).text;
  assert.ok(b.includes("my family: my husband Mr Mohan Das and my daughter Meera Das.\n"));
  assert.ok(b.includes("My business income is the main source") && b.includes("a year through my business."));
});

test("affidavits, financial support and VFS letter wording", async () => {
  const s = (await fillText("ZA_T02_Self_Affidavit", DAUGHTER_MOTHER)).text;
  assert.ok(s.includes("I, Ms Meera Das, daughter of Mrs Sudha Das, residing at Rose Villa, Pattom, Thiruvananthapuram, have applied to Worcester Flying School, Worcester Airfield, South Africa"));
  const a = (await fillText("ZA_T03_Support_Affidavit", SON_FATHER)).text;
  assert.ok(a.includes("during his stay at 9, Ninth Road, Vlakfontein, 69-IR, Benoni 1501, South Africa."));
  assert.ok(a.includes("after successfully completing his course"));
  const w = (await fillText("ZA_T03_Support_Affidavit", DAUGHTER_MOTHER)).text;
  assert.ok(w.includes("stay at 6 Vreugde Avenue, Worcester West, 6850, South Africa,"));
  const f = (await fillText("ZA_T04_Financial_Support_Letter", SON_FATHER)).text;
  assert.ok(f.includes("FINANCIAL SUPPORT FOR MR ARJUN NAIR"));
  const v = (await fillText("ZA_T07_VFS_Authorisation_Letter", SON_FATHER)).text;
  assert.ok(v.includes("I, Mr Arjun Nair, hereby authorise Ms Anu Thomas, holder of Aadhaar number 1234 5678 9012,"));
  assert.ok(v.includes("Mobile: +91 9000000001") && v.includes("Email: arjun@example.com"));
});

test("covering letter: list numbers follow the school and the extra documents", async () => {
  const a = (await fillText("ZA_T10_Covering_Letter", SON_FATHER)).text;
  assert.ok(a.includes("My father will fund my course") && a.includes("at 9, Ninth Road, Vlakfontein, 69-IR, Benoni 1501, South Africa."));
  assert.ok(a.includes("15.  Proof of residence (tax invoice)\n16.  Undertaking letter"));
  assert.ok(a.includes("23.  One and same affidavit\n"));
  const numbers = (text) => [...text.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]));
  const upTo = (n) => Array.from({ length: n }, (_, i) => i + 1);
  assert.deepStrictEqual(numbers(a), upTo(23));
  const plain = Object.assign({}, DAUGHTER_MOTHER, { osOther: "" });
  const b = (await fillText("ZA_T10_Covering_Letter", plain)).text;
  assert.ok(!b.includes("tax invoice") && b.includes("15.  Undertaking letter"));
  assert.deepStrictEqual(numbers(b), upTo(21));
  const c = (await fillText("ZA_T10_Covering_Letter", Object.assign({}, plain, { oldPpUndertaking: true }))).text;
  assert.ok(c.includes("22.  Undertaking for non-submission of old passport\n"));
});

test("one and same affidavit: student or sponsor", async () => {
  const a = (await fillText("ZA_T09_One_and_Same_Affidavit", SON_FATHER)).text;
  assert.ok(a.includes("I, Arjun Nair, son of Ravi Nair, aged 20 years, residing at Thekkethil House"));
  assert.ok(a.includes("both the names Arjun Nair and Arjun R Nair refer"));
  // the mother sponsors: the student's father is the other parent
  const b = (await fillText("ZA_T09_One_and_Same_Affidavit", DAUGHTER_MOTHER)).text;
  assert.ok(b.includes("I, Meera Das, daughter of Mohan Das, aged 20 years"));
  const c = (await fillText("ZA_T09_One_and_Same_Affidavit",
    Object.assign({}, DAUGHTER_MOTHER, { osWho: "sponsor", osOther: "Sudha M", osFather: "Raman Pillai" }))).text;
  assert.ok(c.includes("I, Sudha Das, daughter of Raman Pillai, aged 52 years"));
});

test("study checklist answers", () => {
  const forms = require("../forms.js");
  const v = F.computeValues(Object.assign({}, SON_FATHER, { sName: "Mishal Sudheer" }));
  assert.strictEqual(v.initials, "M Sudheer");
  assert.strictEqual(F.computeValues(Object.assign({}, SON_FATHER, { sInitials: "A Kumar Nair" })).initials, "A Kumar Nair");
  assert.deepStrictEqual(forms.missing({ file: "ZA_T06_Study_Checklist" }, v), []);
});

test("other school uses the typed name, town and address", async () => {
  const other = Object.assign({}, SON_FATHER, { school: "other", oSchool: "Skyhawk Aviation",
    oTown: "Grand Central", oAddress: "12 Runway Rd, Midrand 1685" });
  for (const file of WITH_SCHOOL) {
    const { text, missing } = await fillText(file, other);
    assert.deepStrictEqual(missing, [], file);
    assert.ok(text.includes("Skyhawk Aviation") && text.includes("Grand Central Airfield") && !text.includes("Mach1"), file);
  }
  const c = (await fillText("ZA_T10_Covering_Letter", other)).text;
  assert.ok(c.includes("my flying school, Skyhawk Aviation, at 12 Runway Rd, Midrand 1685, South Africa."));
  const { missing } = await fillText("ZA_T03_Support_Affidavit", Object.assign({}, other, { oTown: "", oAddress: "" }));
  assert.deepStrictEqual(missing.sort(), ["School town", "Student's address in SA"]);
});

test("missing fields are reported", async () => {
  const { missing } = await fillText("ZA_T07_VFS_Authorisation_Letter", Object.assign({}, SON_FATHER, { passport: "", sEmail: "" }));
  assert.deepStrictEqual(missing.sort(), ["Passport no.", "Student email"]);
});

function bundle(file) {
  const js = fs.readFileSync(path.join(ROOT, file), "utf8");
  return JSON.parse(js.slice(js.indexOf(".concat(") + 8, js.lastIndexOf(")")));
}

test("templates.js and templates-ph.js match templates/", () => {
  const za = bundle("templates.js"), ph = bundle("templates-ph.js");
  assert.strictEqual(za.length, 8);
  assert.strictEqual(ph.length, 10);
  for (const t of za) {
    if (t.pages) { assert.strictEqual(t.pages.length, 4); continue; }
    assert.strictEqual(t.data, fs.readFileSync(path.join(ROOT, "templates", "za", t.file + ".docx")).toString("base64"));
  }
  for (const t of ph) {
    if (t.pages) { assert.ok(t.pages.length && t.pages[0].svg.startsWith("<svg"), t.file); continue; }
    assert.strictEqual(t.data, fs.readFileSync(path.join(ROOT, "templates", "ph", t.file + ".docx")).toString("base64"));
  }
});

// ---- Philippines ----------------------------------------------------------

const PH = {
  sFirst: "Arjun", sMiddle: "K", sSurname: "Nair", sSex: "male", sDob: "2005-03-09", sBirthPlace: "Kochi",
  sCivil: "single", sReligion: "Hindu", sHealth: "Good", sMobile: "9000000001", sEmail: "arjun@example.com",
  address: "Thekkethil House, Kakkanad, Ernakulam, Kerala 682030", passport: "z1234567", ppPlace: "Kochi",
  ppIssue: "2022-01-10", ppExpiry: "2032-01-09", fatherName: "Ravi Nair", fatherEmail: "ravi@example.com",
  fatherMobile: "9000000002", motherName: "Lekha Nair", motherEmail: "lekha@example.com", motherMobile: "9000000003",
  sponsor: "father", spAge: "52", spPassport: "p7654321", spPpPlace: "Kochi", spPpDate: "2020-05-04", city: "Kochi",
  regNo: "AER-0042", course: "Commercial Pilot Licence (CPL) – Package A", batchStart: "2027-02-01",
  feeUsd: "45000", otherUsd: "3000", livingUsd: "5000", date: "2026-12-05",
  oldPp1: "j1111111", oldPpDate1: "2012-06-01", oldPpPlace1: "Cochin",
  authTitle: "Ms", authName: "Anu Thomas", authAadhaar: "1234 5678 9012", authAct: "both",
  signName: "Binu Mathew", signTitle: "Head of Administration",
};
const BATCH = [{ name: "Arjun K Nair", passport: "z1234567" }, { name: "Diya Menon", passport: "x7654321" }];
// Every Word template in the bundle, so a new or renamed one can't slip past these checks.
const PH_FILES = bundle("templates-ph.js").filter((t) => !t.pages).map((t) => t.file);

async function fillPh(file, form, batch = BATCH) {
  const bytes = fs.readFileSync(path.join(ROOT, "templates", "ph", file + ".docx"));
  const { data, missing } = await F.fillDocx(JSZip, bytes, F.computePhValues(form, batch));
  const zip = await JSZip.loadAsync(data);
  let text = "";
  for (const name of Object.keys(zip.files).filter((n) => F.PART_RE.test(n)).sort()) {
    const xml = await zip.file(name).async("string");
    text += xml.replace(/<w:br\/>/g, "\n").replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, "") + "\n";
  }
  return { text: text.replace(/&amp;/g, "&"), missing };
}

for (const file of PH_FILES) {
  test(`${file}: fills every placeholder, no yellow labels left`, async () => {
    const { text, missing } = await fillPh(file, PH);
    assert.deepStrictEqual(missing, []);
    assert.ok(!text.includes("{{") && !/\[[A-Z][^\]]*\]/.test(text), text.match(/\{\{\w+\}\}|\[[A-Z][^\]]*\]/g));
    assert.ok(!/yellow field|Template note|Drafted by the|Sent by the Admin/.test(text), "admin notes removed");
  });
}

test("philippines wording", async () => {
  const c = (await fillPh("T03_Covering_Letter", PH)).text;
  assert.ok(c.includes("I am Mr Arjun K Nair, a citizen of India, holding Indian Passport Number Z1234567."));
  assert.ok(c.includes("commence on 01-Feb-2027."));
  assert.ok(c.includes("Date :      /      /") && !c.includes("05-Dec-2026"), "date left blank to write by hand");
  const f = (await fillPh("T04_Financial_Support", Object.assign({}, PH, { sSex: "female", sponsor: "mother" }))).text;
  assert.ok(f.includes("I, Lekha Nair, aged 52 years, mother of Ms Arjun K Nair, residing at Thekkethil House, Kakkanad,"));
  assert.ok(f.includes("issued at Kochi on 04-May-2020.") && f.includes("my daughter during her entire training"));
  assert.ok(f.includes("Course fees: USD 45,000") && f.includes("Living expenses / pocket money: USD 5,000"));
  const j = (await fillPh("T08_Joining_Letter_Email", PH)).text;
  assert.ok(j.includes("CC: lekha@example.com, ceo@aerowis.com") === false && j.includes("CC: ravi@example.com, ceo@aerowis.com"));
  assert.ok(j.includes("by 12-Dec-2026") && j.includes("Dear Arjun,") && j.includes("₹10,000"));
  const l = (await fillPh("T07_Joining_Letter", PH)).text;
  assert.ok(l.includes("AER-0042") && l.includes("01-Feb-2027") && l.includes("As per the signed quotation"));
});

test("old passport declaration lists only the passports given", async () => {
  assert.strictEqual(F.computePhValues(PH).oldPpNeeded, true);
  assert.strictEqual(F.computePhValues(Object.assign({}, PH, { hasOldPp: true })).oldPpNeeded, false);
  const one = (await fillPh("T10_Old_Passport_Declaration", PH)).text;
  assert.ok(one.includes("Passport Number J1111111, issued on 01-Jun-2012 at Cochin"));
  assert.ok(!one.includes("2.") && !one.includes("3."), "unused lines are left out");
  const two = await fillPh("T10_Old_Passport_Declaration",
    Object.assign({}, PH, { oldPp2: "k2222222", oldPpDate2: "2016-01-02", oldPpPlace2: "Kochi" }));
  assert.ok(two.text.includes("Passport Number K2222222, issued on 02-Jan-2016 at Kochi") && !two.text.includes("3."));
  assert.deepStrictEqual(two.missing, []);
  // a date typed without its passport number keeps the line and reports the number
  const noNum = await fillPh("T10_Old_Passport_Declaration", Object.assign({}, PH, { oldPpDate2: "2016-01-02", oldPpPlace2: "Kochi" }));
  assert.ok(noNum.text.includes("issued on 02-Jan-2016 at Kochi"));
  assert.deepStrictEqual(noNum.missing, ["2nd old passport no."]);
  // a 2nd passport number without its date is reported
  const half = await fillPh("T10_Old_Passport_Declaration", Object.assign({}, PH, { oldPp2: "k2" }));
  assert.deepStrictEqual(half.missing.sort(), ["2nd old passport issue date", "2nd old passport place of issue"]);
});

test("authorisation letter: picked students, submit or collect", async () => {
  const both = (await fillPh("T11_Authorisation_Letter", PH)).text;
  assert.ok(both.includes("We hereby authorise Ms Anu Thomas, holding Aadhaar No. 1234 5678 9012, to submit the visa applications and collect the passports"));
  assert.ok(both.includes("Arjun K Nair – Passport No. Z1234567") && both.includes("Diya Menon – Passport No. X7654321"));
  assert.ok(!both.includes("3.") && both.includes("allow her to act") && both.includes("; (3) Consulate acknowledgement letter(s)"));
  assert.ok(both.includes("Binu Mathew") && both.includes("Head of Administration"));
  const submit = (await fillPh("T11_Authorisation_Letter", Object.assign({}, PH, { authAct: "submit", authTitle: "Mr" }), BATCH.slice(0, 1))).text;
  assert.ok(submit.includes("to submit the visa applications of the following") && submit.includes("allow him to act"));
  assert.ok(!submit.includes("(3)") && !submit.includes("Diya") && !submit.includes("2."));
});

test("pdf forms report what is missing", () => {
  const forms = require("../forms.js");
  const visa = { file: "T02_Visa_Application_Form", pages: [] };
  const v = F.computePhValues(PH);
  assert.strictEqual(v.dob, "09/03/2005");
  assert.strictEqual(v.age, "21");
  assert.deepStrictEqual(forms.missing(visa, v), ["National ID no."]);
  const noDob = F.computePhValues(Object.assign({}, PH, { sDob: "" }));   // both the birth date and the age box
  assert.deepStrictEqual(forms.missing(visa, noDob).filter((m) => m === "Date of birth").length, 2);
  assert.deepStrictEqual(forms.missing({ file: "T05_Registration_Form" }, v), ["Stay in ROYHLE accommodation"]);
  const noParents = F.computePhValues(Object.assign({}, PH, { accommodation: "yes", fatherEmail: "", motherMobile: "" }));
  assert.deepStrictEqual(forms.missing({ file: "T05_Registration_Form" }, noParents), ["Father's email", "Mother's mobile"]);
  assert.ok(!forms.FIELDS.T05_Registration_Form.some((f) => ["dateSlash", "city"].includes(f.k)), "date and place by hand");
});
