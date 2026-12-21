// Student profiles: what is saved, picture links in typed-over letters, backups. Run with `npm test`.
const test = require("node:test");
const assert = require("node:assert");
const P = require("../profiles.js");

// Same methods as localStorage.
function memoryStorage() {
  const m = new Map();
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

const profile = (over = {}) => Object.assign({ v: 1, id: "abc-123", country: "ph", name: "Shadiya Showkath",
  data: { sFirst: "Shadiya", sSurname: "Showkath" }, edited: {}, done: false, created: 1, updated: 2, left: 5 }, over);

test("a profile keeps form values but not staff details or the date", () => {
  const s = P.snapshot({ sFirst: "Shadiya", sHealth: "", dateBlank: true, date: "2026-12-21", authName: "Anu",
    signTitle: "Head", obj: { x: 1 } });
  assert.deepStrictEqual(s, { sFirst: "Shadiya", sHealth: "", dateBlank: true });
});

test("a profile starts once the student's name is typed", () => {
  assert.strictEqual(P.nameOf("za", { sName: "  " }), "");
  assert.strictEqual(P.nameOf("za", { sName: " Sanha M " }), "Sanha M");
  assert.strictEqual(P.nameOf("ph", { sMiddle: "K" }), "");
  assert.strictEqual(P.nameOf("ph", { sSurname: "Showkath" }), "Showkath");
  assert.strictEqual(P.nameOf("ph", { sFirst: "Shadiya", sMiddle: "K", sSurname: "Showkath" }), "Shadiya K Showkath");
});

test("pictures in typed-over letters survive a reload", () => {
  const before = { T11: ['<div class="p"><img src="blob:http://x/1"><img src="blob:http://x/2">Hi</div>'] };
  const saved = P.mediaOut(before, { T11: { "word/media/image1.png": "blob:http://x/1", "word/media/image2.jpeg": "blob:http://x/2" } });
  assert.ok(!JSON.stringify(saved).includes("blob:"));
  assert.match(saved.T11[0], /docfiller-media:word\/media\/image1\.png/);
  // After a reload the pictures have new blob links.
  const after = P.mediaIn(saved, { T11: { "word/media/image1.png": "blob:http://y/9", "word/media/image2.jpeg": "blob:http://y/8" } });
  assert.strictEqual(after.T11[0], '<div class="p"><img src="blob:http://y/9"><img src="blob:http://y/8">Hi</div>');
});

test("profiles are saved one per key and read back", () => {
  const ls = memoryStorage();
  P.save(ls, profile());
  P.save(ls, profile({ id: "def-456", country: "za", name: "Sanha", data: { sName: "Sanha" }, updated: 5 }));
  ls.setItem("docfiller.staff", "{}");
  ls.setItem(P.PREFIX + "broken", "{not json");
  const all = P.all(ls);
  assert.deepStrictEqual(all.map((p) => p.id), ["def-456", "abc-123"]);   // newest first, broken one ignored
  assert.deepStrictEqual(P.load(ls, "abc-123"), profile());
  P.remove(ls, "abc-123");
  assert.strictEqual(P.load(ls, "abc-123"), null);
});

test("a save the browser didn't keep is reported", () => {
  const ls = memoryStorage();
  ls.setItem = () => { throw new Error("QuotaExceededError"); };
  assert.throws(() => P.save(ls, profile()), /Quota/);
  const quiet = memoryStorage();
  quiet.setItem = () => {};   // pretends to save
  assert.throws(() => P.save(quiet, profile()), /did not keep/);
});

test("backups are checked before anything is saved", () => {
  assert.strictEqual(P.validate(null), null);
  assert.strictEqual(P.validate(profile({ id: "../x" })), null);
  assert.strictEqual(P.validate(profile({ country: "us" })), null);
  assert.strictEqual(P.validate(profile({ data: "x" })), null);
  assert.strictEqual(P.validate(profile({ name: "", data: {} })), null);   // no name anywhere
  const p = P.validate(profile({ data: { sFirst: "A", n: 5, date: "2026-01-01", authName: "X", "bad key": "y" },
    edited: { T11: ["<div>ok</div>"], T08: [5], "../x": ["a"] }, done: "yes" }));
  assert.deepStrictEqual(p.data, { sFirst: "A" });
  assert.deepStrictEqual(p.edited, { T11: ["<div>ok</div>"] });
  assert.strictEqual(p.done, false);
});

test("importing adds new students and only replaces older copies", () => {
  const ls = memoryStorage();
  P.save(ls, profile({ id: "old-1", updated: 10, data: { sFirst: "Old" } }));
  P.save(ls, profile({ id: "new-1", updated: 50, data: { sFirst: "Mine" } }));
  const r = P.merge(ls, [
    profile({ id: "old-1", updated: 20, data: { sFirst: "Newer" } }),
    profile({ id: "new-1", updated: 40, data: { sFirst: "Older" } }),
    profile({ id: "add-1", updated: 1 }),
    { id: "junk" },
  ]);
  assert.deepStrictEqual(r, { added: 1, updated: 1, kept: 1, skipped: 1 });
  assert.strictEqual(P.load(ls, "old-1").data.sFirst, "Newer");
  assert.strictEqual(P.load(ls, "new-1").data.sFirst, "Mine");
  assert.ok(P.load(ls, "add-1"));
});
