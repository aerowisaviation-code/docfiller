"""Turn the original yellow-label documents into fill-in templates.

Reads originals/za and originals/ph, swaps every yellow [Label] for a {{placeholder}}
(keeping its font, size and bold), and writes:

  templates/za, templates/ph    the placeholder templates
  templates.js, templates-ph.js the same as base64 (PDF forms as page pictures), so
                                index.html also works when opened straight from disk

Run from the repo root:  python tools/build_templates.py
"""
import base64
import json
import re
import sys
import zipfile
from pathlib import Path

from lxml import etree

ROOT = Path(__file__).resolve().parent.parent
W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
NS = {"w": W}
XML_SPACE = "{http://www.w3.org/XML/1998/namespace}space"

def w(tag):
    return "{%s}%s" % (W, tag)


def run_text(r):
    out = ""
    for c in r:
        tag = etree.QName(c).localname
        if tag == "t":
            out += c.text or ""
        elif tag == "br":
            out += "\n"
        elif tag == "tab":
            out += "\t"
    return out


def set_run_text(r, text):
    for c in list(r):
        if etree.QName(c).localname != "rPr":
            r.remove(c)
    for i, line in enumerate(text.split("\n")):
        if i:
            etree.SubElement(r, w("br"))
        if line:
            t = etree.SubElement(r, w("t"))
            t.text = line
            t.set(XML_SPACE, "preserve")


ZA_FIELDS = {
    "[Student name]": "{{sName}}", "[Mr/Ms]": "{{sTitle}}", "[son/daughter]": "{{child}}",
    "[son\u2019s/daughter\u2019s]": "{{childs}}", "[his/her]": "{{his}}", "[he/she]": "{{he}}", "[He/She]": "{{He}}",
    "[Passport number]": "{{passport}}", "[Address]": "{{address}}",
    # the address is written as one block, so its other two lines are dropped (see "drop")
    "[Address line 1]": "{{addressBlock}}",
    "[Mr/Mrs]": "{{pTitle}}", "[Sponsor name]": "{{pName}}", "[Father\u2019s/Mother\u2019s name]": "{{pName}}",
    "[father/mother]": "{{pRel}}", "[Father/Mother]": "{{pRelCap}}", "[father/mother/parents]": "{{pRel}}",
    "[00]": "{{pAge}}", "[Profession]": "{{pProfession}}",
    "[Mach1 Aviation Academy / Worcester Flying School]": "{{school}}",
    "[Springs Airfield / Worcester Airfield]": "{{airfield}} Airfield",
    "[school accommodation address \u2013 Mach1: 9, Ninth Road, Vlakfontein, 69-IR, Benoni 1501 / Worcester: "
    "6 Vreugde Avenue, Worcester West, 6850]": "{{saAddress}}",
}
ZA_ADDRESS = ["[Address line 2]", "[District, State, PIN]"]

ZA_SPECS = {
    "ZA_T02_Self_Affidavit": {"title": "Self Affidavit", "drop": ZA_ADDRESS, "keep": "DEPONENT"},
    "ZA_T03_Support_Affidavit": {"title": "Support Affidavit", "drop": ZA_ADDRESS, "keep": "VERIFICATION",
        "replace": {"[his/her] course": "{{his}} course"}},   # this one isn't yellow in the original
    "ZA_T04_Financial_Support_Letter": {"title": "Financial Support Letter", "drop": ZA_ADDRESS,
        "seq": {"[MR/MS]": ["{{sTitleCap}}"], "[STUDENT NAME]": ["{{sNameCap}}"]}},
    "ZA_T05_Sponsorship_Letter": {"title": "Sponsorship Letter", "drop": ZA_ADDRESS, "keep": "All the facts stated above",
        # "..., my son A and his sibling B." or, without siblings, "... and my son A."
        "runs": {"1.  I permanently reside": {6: "{{famSep}} my ", 10: "{{siblingClause}}",
                                              11: "", 12: "", 13: "", 14: "", 15: ""}},
        "seq": {"[Mr/Mrs]": ["{{pTitle}}", "{{spTitle}}"], "[wife/husband]": ["{{spouseRel}}"],
                "[Spouse name]": ["{{spName}}"], "[Profession]": ["{{aProfession}}"],
                "[Company / business]": ["{{company}}"], "[salary/business income]": ["{{incomeMain}}"],
                "[salary/business]": ["{{incomeShort}}"], "[Place, District]": ["{{propPlace}}, {{propDistrict}}"],
                "[00]": ["{{pAge}}", "{{propCents}}", "{{goldSov}}"],
                "[00,00,000]": ["{{propValue}}", "{{goldValue}}", "{{incomeValue}}"],
                "[amount in words]": ["{{propWords}}", "{{goldWords}}", "{{incomeWords}}"]}},
    "ZA_T06_Study_Checklist": {"title": "Study Checklist", "pdf": True},
    "ZA_T07_VFS_Authorisation_Letter": {"title": "VFS Authorisation Letter",
        "seq": {"[Mr/Ms]": ["{{sTitle}}", "{{vfsTitle}}"], "[Aerowis staff member\u2019s name]": ["{{vfsName}}"],
                "[Aadhaar number]": ["{{vfsAadhaar}}"], "[+91 mobile number]": ["{{mobile91}}"],
                "[email ID]": ["{{sEmail}}"]}},
    "ZA_T09_One_and_Same_Affidavit": {"title": "One and Same Affidavit", "drop": ["Use the same form for a sponsor"],
        "seq": {"[Full name as in passport]": ["{{osName}}"], "[Name as in passport]": ["{{osName}}"] * 3,
                "[son/daughter]": ["{{osChild}}"], "[Father\u2019s name]": ["{{osFather}}"], "[00]": ["{{osAge}}"],
                "[Full address with PIN]": ["{{address}}"], "[Other name]": ["{{osOther}}"],
                "[Other name as in the other document(s)]": ["{{osOther}}"]}},
    "ZA_T10_Covering_Letter": {"title": "Covering Letter", "drop": ZA_ADDRESS,
        # item 15 is for Mach1 only, so the numbers after it depend on the school
        "replace": {f"{n}.  ": "{{n%d}}.  " % n for n in range(16, 23)},
        "runs": {"23.  [If applicable": {0: "{{n23}}.  ", 1: "{{extraDocs}}"}},
        "seq": {"[Proof of residence (tax invoice) \u2013 Mach1 only]": ["{{residenceProof}}"]},
        "cond": {"residenceProof": "residenceProof", "extraDocs": "extraDocs"}},
}

PH_FIELDS = {
    "[Student Full Name]": "{{sName}}", "[Student Full Name as in Passport]": "{{sName}}",
    "[Mr/Ms Student Full Name]": "{{sTitle}} {{sName}}", "[Student Name]": "{{sFirst}}",
    "[Student Email]": "{{sEmail}}", "[Email Address]": "{{sEmail}}",
    "[Mobile Number]": "{{sMobile}}", "[Phone Number]": "{{sMobile}}", "[Student Phone]": "{{sMobile}}",
    "[Address]": "{{addressBlock}}", "[Passport Number]": "{{passport}}", "[Student Passport Number]": "{{passport}}",
    "[Batch Start Date]": "{{batchStart}}",
    "[Sponsor Full Name]": "{{sponsorName}}", "[Age]": "{{spAge}}", "[father/mother]": "{{spRel}}",
    "[Sponsor's Full Address]": "{{spAddress}}", "[Sponsor Passport Number]": "{{spPassport}}",
    "[Place of Issue]": "{{spPpPlace}}", "[son/daughter]": "{{child}}", "[his/her]": "{{his}}",
    "[Amount as per quotation]": "{{feeUsd}}", "[City]": "{{city}}",
    "[Bank statement of the sponsor for the last 6 months, sealed and signed by the bank]":
        "Bank statement of the sponsor for the last 6 months, sealed and signed by the bank",
    "[Copy of the sponsor's passport]": "Copy of the sponsor's passport",
    "[Aerowis Reg. No.]": "{{regNo}}",
    "[ROYHLE Aviation Academy, Philippines]": "ROYHLE Aviation Academy, Philippines",
    "[Commercial Pilot Licence (CPL) \u2013 package / quotation code]": "{{course}}",
    "[Parent / Guardian Email]": "{{parentEmail}}",
    "[Partner School]": "ROYHLE Aviation Academy", "[Partner School, Country]": "ROYHLE Aviation Academy, Philippines",
    # Authorisation letter: the Aerowis person who goes to the Consulate, and who signs
    "[Mr/Ms Authorised Person Name]": "{{authFull}}", "[Aadhaar Number]": "{{authAadhaar}}",
    "[submit the visa applications and collect the passports]": "{{authAction}}",
    "[him/her]": "{{authHim}}", "[Signatory Name]": "{{signName}}", "[Designation]": "{{signTitle}}",
    "[Consulate acknowledgement letter(s) \u2013 keep only when collecting passports]": "{{ackEnclosure}}",
}

# "cond": {placeholder: switch} - the paragraph holding {{placeholder}} is left out of the letter
# when the switch value is empty (fill.js removes paragraphs marked {{?switch}}).
# "runs": {start of a paragraph: {n: text}} rewrites the nth piece of text in that paragraph,
# for wording that depends on more than one label. "keep": from the paragraph starting with this
# text to the address under the signature, everything stays on one page. "replace": plain text to change, e.g. a
# separator that belongs to an optional part.
PH_SPECS = {
    "T01_Appointment_Email": {"title": "Appointment Email", "drop": ["Drafted by the Admin"]},
    "T02_Visa_Application_Form": {"title": "Visa Application Form", "pdf": True},
    # The date is written by hand; the no-break spaces at the end leave room for the year.
    "T03_Covering_Letter": {"title": "Covering Letter", "replace": {"Date: ": "Date : "},
        "seq": {"[dd-mmm-yyyy]": ["     /      /" + "\u00a0" * 10]}},
    "T04_Financial_Support": {"title": "Financial Support", "drop": ["Template note"],
        "seq": {"[dd-mmm-yyyy]": ["{{spPpDate}}", "{{date}}", "{{date}}"],
                "[Amount]": ["{{otherUsd}}", "{{livingUsd}}"]}},
    "T05_Registration_Form": {"title": "Registration Form", "pdf": True},
    "T06_Appointment_Checklist": {"title": "Appointment Checklist"},
    "T07_Joining_Letter": {"title": "Joining Letter", "seq": {"[dd-mmm-yyyy]": ["{{date}}", "{{batchStart}}"]}},
    "T08_Joining_Letter_Email": {"title": "Joining Letter Email", "drop": ["Sent by the Admin"],
        "seq": {"[dd-mmm-yyyy]": ["{{replyBy}}"]}},
    "T10_Old_Passport_Declaration": {"title": "Old Passport Declaration",
        "seq": {"[dd-mmm-yyyy]": ["{{date}}", "{{oldPpDate1}}", "{{oldPpDate2}}", "{{oldPpDate3}}"],
                "[Place of Issue]": ["{{oldPpPlace1}}", "{{oldPpPlace2}}", "{{oldPpPlace3}}"],
                "[Old Passport Number 1]": ["{{oldPp1}}"], "[Old Passport Number 2]": ["{{oldPp2}}"],
                "[Old Passport Number 3]": ["{{oldPp3}}"]},
        "cond": {"oldPp2": "oldRow2", "oldPp3": "oldRow3"}},
    "T11_Authorisation_Letter": {"title": "Authorisation Letter",
        "seq": {"[dd-mmm-yyyy]": ["{{date}}"],
                "[Student Full Name]": ["{{st1Name}}", "{{st2Name}}", "{{st3Name}}"],
                "[Passport Number]": ["{{st1Pp}}", "{{st2Pp}}", "{{st3Pp}}"]},
        "cond": {"st2Name": "st2Name", "st3Name": "st3Name"},
        # enclosure (3) is only there when collecting passports; its "; (3) " comes with it
        "replace": {"; (3) ": ""}},
}


def is_yellow(r):
    h = r.find("w:rPr/w:highlight", NS)
    return h is not None and h.get(w("val")) == "yellow"


def para_text(p):
    return "".join(run_text(r) for r in p.iter(w("r")))


def merge_yellow_runs(p):
    """Google Docs may split one [Label] over several yellow runs: join neighbours into the first."""
    runs = list(p.iter(w("r")))
    for a, b in zip(runs, runs[1:]):
        if (a.getparent() is not None and b.getparent() is a.getparent() and a.getnext() is b
                and is_yellow(a) and is_yellow(b)):
            set_run_text(b, run_text(a) + run_text(b))
            a.getparent().remove(a)


def label_value(name, label, seq, fields):
    if label in seq:
        if not seq[label]:
            sys.exit(f"{name}: more {label} than listed in seq")
        return seq[label].pop(0)
    if label in fields:
        return fields[label]
    sys.exit(f"{name}: no placeholder for yellow text {label!r}")


def build(name, spec, code, fields):
    zin = zipfile.ZipFile(ROOT / "originals" / code / f"{name}.docx")
    part_names = ["word/document.xml"] + sorted(
        n for n in zin.namelist() if re.match(r"word/(header|footer)\d+\.xml$", n))
    roots = {p: etree.fromstring(zin.read(p)) for p in part_names}
    seq = {k: list(v) for k, v in spec.get("seq", {}).items()}
    drops = {d: 0 for d in spec.get("drop", [])}
    replaced = {k: 0 for k in spec.get("replace", {})}
    rewrites = dict(spec.get("runs", {}))
    for root in roots.values():
        for p in list(root.iter(w("p"))):
            hit = [d for d in drops if para_text(p).startswith(d)]
            if hit:
                drops[hit[0]] += 1
                p.getparent().remove(p)
                continue
            merge_yellow_runs(p)
            for start in [k for k in rewrites if para_text(p).startswith(k)]:
                pieces = [r for r in p.iter(w("r")) if run_text(r)]
                for n, text in rewrites.pop(start).items():
                    set_run_text(pieces[n], text)
                    for h in pieces[n].findall("w:rPr/w:highlight", NS):
                        h.getparent().remove(h)
        for r in root.iter(w("r")):
            text = run_text(r)
            if not is_yellow(r):
                for old, new in spec.get("replace", {}).items():
                    if old in text:
                        replaced[old] += 1
                        set_run_text(r, text.replace(old, new))
                continue
            # A yellow run holds one or more [Labels]; anything else in it is kept as typed.
            parts = re.split(r"(\[[^\]]*\])", text)
            if not any(re.fullmatch(r"\[[^\]]*\]", x) for x in parts):
                sys.exit(f"{name}: yellow text without a [Label]: {text!r}")
            set_run_text(r, "".join(label_value(name, x, seq, fields) if re.fullmatch(r"\[[^\]]*\]", x) else x for x in parts))
        for h in list(root.iter(w("highlight"))):
            h.getparent().remove(h)
        if spec.get("keep"):
            texts = [para_text(p) for p in root.iter(w("p"))]
            first = next(i for i, t in enumerate(texts) if t.startswith(spec["keep"]))
            last = max(i for i, t in enumerate(texts) if "{{addressBlock}}" in t)
            for p in list(root.iter(w("p")))[first:last]:
                ppr = p.find("w:pPr", NS)
                if ppr is None:
                    ppr = etree.Element(w("pPr"))
                    p.insert(0, ppr)
                # schema order: these come first, after an optional pStyle
                at = 1 if ppr.find("w:pStyle", NS) is not None else 0
                ppr.insert(at, etree.Element(w("keepNext")))
                ppr.insert(at + 1, etree.Element(w("keepLines")))
        # Lines that disappear when their value is empty get a {{?key}} marker in front.
        for key, switch in spec.get("cond", {}).items():
            for p in root.iter(w("p")):
                if "{{" + key + "}}" in para_text(p):
                    first = next(p.iter(w("t")))
                    first.text = "{{?" + switch + "}}" + (first.text or "")
    left = {k: v for k, v in seq.items() if v}
    if left or rewrites:
        sys.exit(f"{name}: not used: {left or rewrites}")
    for what, counts in (("drop", drops), ("replace", replaced)):
        missing = [k for k, n in counts.items() if not n]
        if missing:
            sys.exit(f"{name}: {what} text not found: {missing}")
    for key, switch in spec.get("cond", {}).items():
        if not any("{{?" + switch + "}}" in para_text(p) for root in roots.values() for p in root.iter(w("p"))):
            sys.exit(f"{name}: cond {key} not found")
    out = ROOT / "templates" / code / f"{name}.docx"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if item.filename in roots:
                data = etree.tostring(roots[item.filename], xml_declaration=True,
                                      encoding="UTF-8", standalone=True)
            zout.writestr(item, data)
    return out


def pdf_pages(name, code):
    """A flat PDF form becomes one SVG per page (vector, prints sharp); the app
    writes the answers on top. Needs PyMuPDF."""
    import pymupdf
    doc = pymupdf.open(ROOT / "originals" / code / f"{name}.pdf")
    return [{"w": round(p.rect.width, 2), "h": round(p.rect.height, 2),
             "svg": p.get_svg_image(text_as_path=True)} for p in doc]


def main():
    # Philippines has its own file (~6 MB), loaded only when it is picked.
    for code, specs, fields, path in (("za", ZA_SPECS, ZA_FIELDS, "templates.js"),
                                      ("ph", PH_SPECS, PH_FIELDS, "templates-ph.js")):
        (ROOT / "templates" / code).mkdir(parents=True, exist_ok=True)
        items = []
        for name, spec in specs.items():
            item = {"file": name, "title": spec["title"], "country": code}
            if spec.get("pdf"):
                item["pages"] = pdf_pages(name, code)
            else:
                item["data"] = base64.b64encode(build(name, spec, code, fields).read_bytes()).decode()
            items.append(item)
            print("built", code, name)
        js = "// Generated by tools/build_templates.py - do not edit by hand.\n"
        js += "window.LETTER_TEMPLATES = (window.LETTER_TEMPLATES || []).concat(" + json.dumps(items, indent=1) + ");\n"
        (ROOT / path).write_text(js, encoding="utf-8")
        print("built", path)


if __name__ == "__main__":
    main()
