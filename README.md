# Visa Letter Filler

Pick **South Africa** or **Philippines** at the top. Each has its own form and documents.

## South Africa

Fills the South Africa study visa documents for a student from one form:

1. Self Affidavit
2. Support Affidavit
3. Financial Support Letter
4. Sponsorship Letter
5. Study Checklist (Home Affairs / VFS form, PDF only)
6. VFS Authorisation Letter
7. One and Same Affidavit (only when a name differs between documents)
8. Covering Letter

You type the details once. The page works out the rest: his/her, son/daughter, Mr/Ms/Mrs,
wife/husband, sibling wording, the student's address in South Africa and amounts in words
(Indian format, e.g. `₹45,00,000/- (Rupees Forty Five Lakh only)`). You get A4 PDFs with the original
Word layout. Pages break between paragraphs, and the signature block of an affidavit stays together.

- Every date is left blank to write by hand.
- **Study Checklist:** the ticks and N/A are printed on the form; the page adds the student's name, the
  initials and surname ("Mishal Sudheer" becomes "M Sudheer"; correct it in the Student section if needed) and the
  passport number. Signature and date are left for the student.
- **VFS Authorisation Letter:** the Aerowis staff member's name and Aadhaar number are remembered in that
  browser and stay after **Clear**.
- **One and Same Affidavit:** included once the other name is typed; for the student or the sponsor.
- **Covering Letter list:** the tax invoice line is for Mach1 only, and the last line appears only with the one
  and same affidavit or the old-passport undertaking tickbox. The numbers adjust.

Everything runs in your browser. Student details are saved only in that browser (see Student profiles) and never sent anywhere.

## Using it

- **Online:** open the GitHub Pages link (see setup below) and bookmark it.
- **Offline:** download this repo and double-click `index.html`.

The form is split into sections that fold open and shut. Each shows how many of its boxes are filled
(boxes marked optional don't count); only the first unfinished one is open, and the next opens when you
finish one. Fill the form, check the live preview (blue = filled, red = still empty), then press
**Save all documents as PDF** (one PDF, each document starting on a new page) or
**Save just this letter as PDF**. The browser's print window opens: choose **Save as PDF**
as the destination (Safari on a Mac: **PDF ▾ → Save as PDF**, bottom left). The file name
is filled in with the student's name. For Word files instead, use **Word (.zip)** (all the letters)
or **…as Word** (the letter on screen). Press **+ New student** (or **Clear**) before the next student; the current one stays saved.

To change a letter's wording for one student, click into the preview and type. The change goes into
the PDF (not the Word files), and that letter stops following the form until you press **Reset this letter**.

## Philippines

Fills up to 10 documents from one form: Consulate appointment email, Visa application form, Covering
letter, Affidavit of financial support, ROYHLE registration form, Appointment checklist, Joining
letter, Joining letter email, and when needed the Old passport declaration and the Authorisation letter.

Each document comes out in one format only:
- **Save the PDF documents** (one PDF): Visa application form, Covering letter, Registration form,
  Appointment checklist, Joining letter, and the Old passport declaration when it is needed.
- **Authorisation letter** (PDF): from its own tab with **Save just this letter as PDF**, because it names several students.
- **The 3 Word documents (.zip)**: Consulate appointment email, Financial support, Joining letter email.

The tabs show which is which. You can type over the PDF letters in the preview (like South Africa);
the Word ones are edited in Word after download.

- The visa and registration forms are PDFs without fillable boxes. The page shows each page as a
  picture and types the student's answers on top, in CAPITALS (emails stay as typed). The fixed answers
  (occupation STUDENT PILOT TRAINING, ROYHLE's address, 59 days, Manila, the document ticks, every Yes/No,
  sponsor N/A; CPL, IR and MEL, landline N/A, introduced by AEROWIS AVIATION LLP) are already printed on
  the form pictures in `originals/ph/`. On page 2 of the visa form the student's name is typed above the signature line; the student signs under it, and the date is left blank until submission.
- On the registration form, Date and Place are left blank to write by hand.
- The covering letter's date is always left blank (`Date :      /      /`) to write by hand.
- **Old passport declaration**: included unless "The student has their physical old passport (or never had one)"
  is ticked. Old passports 2 and 3
  are optional; an empty one is left out of the letter, and a date or place without its number is reported.
- **Authorisation letter** (for the Aerowis person who goes to the Consulate): tick up to 3 saved
  Philippines students (finished ones too, for collecting passports); their names and passport numbers go into the letter (unused lines are left out).
  Choose submit, collect, or both; enclosure (3) is added only when collecting. The authorised person and
  the signatory are remembered in that browser and stay after **Clear**. The letter is not counted in a
  student's "still empty" list.
- The Philippines files (~6 MB) load the first time you switch to it.

To change a Philippines template, edit it in `originals/ph/` (fields are yellow-highlighted
`[Labels]`, mapped in `PH_FIELDS` / `PH_SPECS` in `tools/build_templates.py`) and rebuild.
Answer positions on the two PDF forms are in `forms.js`.

## Student profiles

Each student is saved as a profile, so you can fill in what you have now and the rest later.

- **Saving is automatic.** As soon as the student's name is typed, the profile is saved, and every
  change after that (form boxes and typed-over letter text) is saved straight away. The box under the
  list says when it was last saved. If it ever turns red ("Not saved!"), export a backup.
- **Saved students** lists the profiles of the country you are on, with how many details are still
  empty. Pick one to carry on with it. The page reopens the student you had open last time.
- **Mark as done** moves a finished student to the *Finished* group (still there to reopen).
  **Delete** removes a profile for good.
- **Not saved in a profile:** the Philippines letter date (it is always today when you open a student) and the authorisation-letter details (those belong to the browser).
- **Where they are kept:** in that browser on that computer only. A colleague on another computer
  won't see them.
  Under **Backup**, **Export backup** downloads every saved student (plus saved schools and the authorisation-letter details) as one
  file; **Import backup** adds them in another browser or after a reset. Importing never deletes:
  a student already there is only replaced by a newer copy.
- **Back up regularly.** Clearing the browser's history/site data deletes the profiles. Safari on a
  Mac may also clear a website's storage if it isn't opened for about a week.

## Built-in choices (South Africa)

| Field | Behaviour |
|---|---|
| School | Mach1 or Worcester built in. **Other…** asks for name, airfield/town and the student's address in South Africa (where they will stay); after a download it is saved in that browser as its own button (remove it with **Remove this saved school**). Saved schools are per browser, not shared between colleagues. |
| No siblings | The "and his/her sibling…" part is left out |
| Business income | "salary" wording becomes "business income" / "business" |
| Address | Written on one line in the letter body; split into lines (at commas, or as typed) under the signature |

## Setting up GitHub Pages (once)

1. On GitHub, open the repo's **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to *Deploy from a branch*.
3. Pick the branch with this code (e.g. `main`) and folder `/ (root)`, then **Save**.

After a minute the page is at `https://<your-username>.github.io/docfiller/`.

## Changing a template

The original documents are in `originals/za` and `originals/ph`. To change the wording:

1. Edit the document there (the per-student parts are yellow-highlighted `[Labels]`).
2. If you added or renamed a label, map it in `ZA_FIELDS` / `ZA_SPECS` (or `PH_FIELDS` / `PH_SPECS`) in
   `tools/build_templates.py`. The build stops with a message if a label isn't known.
3. Run `npm run build` (needs Python 3 with `lxml` and `PyMuPDF`, run as `python`), then `npm test`.

To add a document, put it in the country's folder, add an entry to its `SPECS`, then rebuild and test. Any
detail the form doesn't ask for yet also needs a form box (`index.html`) and a value (`fill.js`).

## Files

| Path | What it is |
|---|---|
| `index.html`, `app.js` | The page: form, preview, downloads |
| `fill.js` | Wording rules, amounts in words, filling the templates |
| `forms.js` | Where the answers go on the PDF forms |
| `profiles.js` | Saving, checking and backing up student profiles (browser storage) |
| `render.js` | Lays a filled letter out as pages like Word does, for the preview and the PDF |
| `templates/`, `templates.js`, `templates-ph.js` | Generated templates (don't edit by hand) |
| `originals/` | Your original documents per country (`za/`, `ph/`): yellow `[Labels]`, and the PDF forms |
| `tools/build_templates.py` | Turns `originals/` into `templates/` |
| `tests/` | `npm test` fills every letter for sample students and checks the wording |
| `vendor/jszip.min.js` | [JSZip](https://stuk.github.io/jszip/) 3.10.1 (MIT), for reading the .docx templates |
