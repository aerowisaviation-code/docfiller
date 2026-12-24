"""Turn the original red-text letters into fill-in templates.

Reads originals/*.docx, swaps every red run for {{placeholders}} (keeping the
run's font, size and bold), makes the text black, and writes:

  templates/*.docx    the placeholder templates
  templates.js        the same templates as base64, so index.html also works
                      when opened straight from disk (no web server needed)

Run from the repo root:  python3 tools/build_templates.py

Spec format, per template: one entry per non-blank red run, in document order
(body first, then headers/footers by part name). An entry is:
  "text"   new text; the original run's leading/trailing whitespace is kept
  "=text"  exact new text (no whitespace kept), "=" alone empties the run
  DEL      delete the whole paragraph that holds this run
SPANS clears every run after red run i up to and including red run j.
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
DEL = object()

CHILD_NAME = "{{child}} {{sName}}"

SPECS = {
    "1_Sponsorship_Letter": {
        "title": "Sponsorship Letter",
        "red": [
            "{{pTitle}}", "{{pName}}", "{{pAge}}", "{{pRel}}", "{{sTitle}}", "{{sName}}",
            "{{address}}", "{{spouseRel}}", "{{spTitle}}", "{{spName}}",
            CHILD_NAME + "{{siblingClause}}", "=", "=", "=",          # 10-13
            CHILD_NAME, CHILD_NAME + ".", "{{aProfession}}", "{{incomeMain}}",
            CHILD_NAME, "{{his}}", "{{school}}", "{{airfield}}", "{{childs}}",
            "{{he}}", "{{child}}", CHILD_NAME, "{{child}}",
            "{{propCents}}", "{{propPlace}}, {{propDistrict}},",
            "{{propValue}}/- ({{propWords}}", ")",
            "{{goldSov}}", "{{goldValue}}/- ({{goldWords}}", ")",
            "{{incomeValue}}/- ({{incomeWords}}", ")", "{{incomeVia}}",
            "{{child}}", "{{his}}", "{{he}}", "{{his}}",
            "{{child}}", "{{he}}", "{{he}}", "{{his}}",
            CHILD_NAME, "{{his}}", "{{his}}",
            "{{pName}}", "({{pRelCap}})", "{{addressBlock}}", DEL,
            "{{footMob}}", "{{footEmail}}",
        ],
        "spans": {10: 13},
        "black": [("income derived from my salary.", "income derived from my {{incomeShort}}."),
                  ("I am working as a ", "I am working as ")],
    },
    "2_Self_Affidavit": {
        "title": "Self Affidavit",
        "red": [
            "{{sTitle}}. {{sName}} {{sdo}} {{pTitle}}. {{pName}}, {{address}}",
            "{{school}},", "{{airfield}}", "{{passport}}",
            "{{sName}}", "{{addressBlock}}",
            "{{footMob}}", "{{footEmail}}", "=", "=",
        ],
    },
    "3_Affidavit_of_Support": {
        "title": "Affidavit of Support",
        "red": [
            "{{pTitle}}", "{{pName}}", "{{pAge}}",
            "{{pRel}} of {{sTitle}}. {{sName}}, {{pProfession}},",
            "{{sName}}", "{{school}}", ", {{airfield}}", "{{address}}",
            "{{childs}}", "{{his}}", "={{sa1}}", "={{sa2}}", "={{sa3}}",
            "{{childs}}", "={{sa1}}", "={{sa2}}", "={{sa3}}", "=", "=",
            CHILD_NAME, "{{his}}", "{{his}}", CHILD_NAME, "{{child}}",
            "{{childs}}", "{{he}}", "{{his}}", "{{childs}}", "{{he}}", "{{he}}", "{{his}}",
            "{{pName}}", "({{pRelCap}})", "{{addressBlock}}", DEL, DEL, DEL,
            "{{footMob}}", "{{footEmail}}",
        ],
    },
    "4_Financial_Support_Letter": {
        "title": "Financial Support Letter",
        "red": [
            "{{sTitle}}. {{sName}}",
            "{{pTitle}}. {{pName}}, {{pRel}} of {{sTitle}}. {{sName}},",
            "{{child}}", "{{his}}", "{{He}}", "{{school}}", "{{airfield}}",
            "{{child}}", "{{his}}", "{{his}}",
            "{{pName}} ({{pRelCap}})", "{{addressBlock}}", DEL, DEL, DEL,
            "{{footMob}}", "{{footEmail}}",
        ],
    },
    "5_Covering_Letter": {
        "title": "Covering Letter",
        "red": [
            "{{sName}}", "{{addressBlock}}", "{{passport}}",
            "{{school}}", "{{airfield}}", "{{pRel}}", "{{school}}",
            "={{sa1}}", "={{sa2}}", "={{sa3}}", "=", "=",
            "{{sName}}", "{{footMob}}", "{{footEmail}}",
        ],
        # Here the date shares a run with "Date:", so DATE_RE doesn't catch it.
        "black": [("Date:    /     /2026        ", "Date: {{date}}")],
    },
}

# The blank "  /    /2026" date in every letter becomes {{date}}; when the
# date is left blank the app fills in the same "    /    /YYYY" gap.
DATE_RE = re.compile(r"^(\s*)/\s*/2026(\s*)$")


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


def is_red(r):
    c = r.find("w:rPr/w:color", NS)
    return c is not None and c.get(w("val"), "").lower() == "ff0000"


def fit_date(r):
    """Put {{date}} in place of the blank date. A written date is wider than
    the blank, so drop the padding after it and a few of the spaces that push
    "DATE :" to the right, or the date wraps onto the next line."""
    set_run_text(r, "{{date}}")
    runs = list(r.getparent().iter(w("r")))
    i = runs.index(r)
    for after in runs[i + 1:]:
        if not run_text(after).strip():
            set_run_text(after, "")
    if i:
        before = run_text(runs[i - 1])
        set_run_text(runs[i - 1], re.sub(r" {20,}", lambda m: m.group(0)[:-10], before, count=1).rstrip() + " ")


def new_text(orig, spec):
    if spec.startswith("="):
        return spec[1:]
    lead = orig[: len(orig) - len(orig.lstrip())]
    trail = orig[len(orig.rstrip()):]
    return lead + spec + trail


def build(name, spec):
    src = ROOT / "originals" / f"{name}.docx"
    zin = zipfile.ZipFile(src)
    part_names = ["word/document.xml"] + sorted(
        n for n in zin.namelist() if re.match(r"word/(header|footer)\d+\.xml$", n)
    )
    roots = {p: etree.fromstring(zin.read(p)) for p in part_names}

    reds = [r for p in part_names for r in roots[p].iter(w("r")) if is_red(r) and run_text(r).strip()]
    if len(reds) != len(spec["red"]):
        sys.exit(f"{name}: found {len(reds)} red runs but spec has {len(spec['red'])}")

    for i, (r, s) in enumerate(zip(reds, spec["red"])):
        if s is DEL:
            p = r.getparent()
            p.getparent().remove(p)
            continue
        set_run_text(r, new_text(run_text(r), s))
        if i in spec.get("spans", {}):
            end = reds[spec["spans"][i]]
            siblings = list(r.getparent().iter(w("r")))
            for other in siblings[siblings.index(r) + 1: siblings.index(end) + 1]:
                set_run_text(other, "")

    for root in roots.values():
        for r in root.iter(w("r")):
            text = run_text(r)
            if DATE_RE.match(text):
                fit_date(r)
            for old, new in spec.get("black", []):
                if old in text:
                    set_run_text(r, text.replace(old, new))
        # Everything left red (blank runs, paragraph marks) becomes default colour.
        for c in root.iter(w("color")):
            if c.get(w("val"), "").lower() == "ff0000":
                c.getparent().remove(c)

    out = ROOT / "templates" / f"{name}.docx"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if item.filename in roots:
                data = etree.tostring(roots[item.filename], xml_declaration=True,
                                      encoding="UTF-8", standalone=True)
            zout.writestr(item, data)
    return out


# ---- Philippines -----------------------------------------------------------
# These templates mark each blank with a yellow highlight and a [bracketed] label.
# Each yellow run becomes a placeholder: PH_FIELDS maps the label; "seq" lists the
# placeholder for each repeat of a label that means different things in one document.
# "drop" deletes the paragraphs that start with these words (notes for the admin).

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
# when the switch value is empty (fill.js removes paragraphs marked {{?switch}}). "replace": plain text to change, e.g. a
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


def ph_value(name, label, seq):
    if label in seq:
        if not seq[label]:
            sys.exit(f"{name}: more {label} than listed in seq")
        return seq[label].pop(0)
    if label in PH_FIELDS:
        return PH_FIELDS[label]
    sys.exit(f"{name}: no placeholder for yellow text {label!r}")


def build_ph(name, spec):
    zin = zipfile.ZipFile(ROOT / "originals" / "ph" / f"{name}.docx")
    part_names = ["word/document.xml"] + sorted(
        n for n in zin.namelist() if re.match(r"word/(header|footer)\d+\.xml$", n))
    roots = {p: etree.fromstring(zin.read(p)) for p in part_names}
    seq = {k: list(v) for k, v in spec.get("seq", {}).items()}
    drops = {d: 0 for d in spec.get("drop", [])}
    replaced = {k: 0 for k in spec.get("replace", {})}
    for root in roots.values():
        for p in list(root.iter(w("p"))):
            hit = [d for d in drops if para_text(p).startswith(d)]
            if hit:
                drops[hit[0]] += 1
                p.getparent().remove(p)
                continue
            merge_yellow_runs(p)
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
            set_run_text(r, "".join(ph_value(name, x, seq) if re.fullmatch(r"\[[^\]]*\]", x) else x for x in parts))
        for h in list(root.iter(w("highlight"))):
            h.getparent().remove(h)
        # Lines that disappear when their value is empty get a {{?key}} marker in front.
        for key, switch in spec.get("cond", {}).items():
            for p in root.iter(w("p")):
                if "{{" + key + "}}" in para_text(p):
                    first = next(p.iter(w("t")))
                    first.text = "{{?" + switch + "}}" + (first.text or "")
    left = {k: v for k, v in seq.items() if v}
    if left:
        sys.exit(f"{name}: seq entries not used: {left}")
    for what, counts in (("drop", drops), ("replace", replaced)):
        missing = [k for k, n in counts.items() if not n]
        if missing:
            sys.exit(f"{name}: {what} text not found: {missing}")
    for key, switch in spec.get("cond", {}).items():
        if not any("{{?" + switch + "}}" in para_text(p) for root in roots.values() for p in root.iter(w("p"))):
            sys.exit(f"{name}: cond {key} not found")
    out = ROOT / "templates" / "ph" / f"{name}.docx"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if item.filename in roots:
                data = etree.tostring(roots[item.filename], xml_declaration=True,
                                      encoding="UTF-8", standalone=True)
            zout.writestr(item, data)
    return out


def pdf_pages(name):
    """A flat PDF form becomes one SVG per page (vector, prints sharp); the app
    writes the answers on top. Needs PyMuPDF."""
    import pymupdf
    doc = pymupdf.open(ROOT / "originals" / "ph" / f"{name}.pdf")
    return [{"w": round(p.rect.width, 2), "h": round(p.rect.height, 2),
             "svg": p.get_svg_image(text_as_path=True)} for p in doc]


def main():
    (ROOT / "templates" / "ph").mkdir(parents=True, exist_ok=True)
    bundle = []
    ph = []  # in its own file (fonts make it ~6 MB), loaded only when Philippines is picked
    for name, spec in SPECS.items():
        out = build(name, spec)
        bundle.append({"file": name, "title": spec["title"], "country": "za",
                       "data": base64.b64encode(out.read_bytes()).decode()})
        print("built", out.relative_to(ROOT))
    for name, spec in PH_SPECS.items():
        if spec.get("pdf"):
            ph.append({"file": name, "title": spec["title"], "country": "ph", "pages": pdf_pages(name)})
            print("built", name, "(pdf form)")
            continue
        out = build_ph(name, spec)
        ph.append({"file": name, "title": spec["title"], "country": "ph",
                   "data": base64.b64encode(out.read_bytes()).decode()})
        print("built", out.relative_to(ROOT))
    for path, items in (("templates.js", bundle), ("templates-ph.js", ph)):
        js = "// Generated by tools/build_templates.py - do not edit by hand.\n"
        js += "window.LETTER_TEMPLATES = (window.LETTER_TEMPLATES || []).concat(" + json.dumps(items, indent=1) + ");\n"
        (ROOT / path).write_text(js, encoding="utf-8")
        print("built", path)

if __name__ == "__main__":
    main()
