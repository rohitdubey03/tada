import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { openDb } from "../extension/src/store/db.js";
import { applyMails, undoMail, answerMail, pollFeed } from "../extension/src/sync/gmail.js";

let n = 0;
const J = (key, company, title, status = "applied") => ({ key, company, title, status, statusAt: "2026-12-10T00:00:00Z", listingIds: [], history: [{ status: "applied", at: "2026-12-10T00:00:00Z" }] });
const NO = { from: "N26", email: "x@n26.com", subject: "Your application", text: "Unfortunately, we will not be moving forward with your application.", at: "2026-12-22T10:00:00.000Z" };
const setup = async (jobs) => { const db = await openDb(`gm${n++}`); await db.putJobs(jobs); return db; };

test("a clear email changes the status once, dated when it arrived, and can be undone", async () => {
  const db = await setup([J("a", "N26", "Fraud Analyst")]);
  const done = await applyMails(db, [NO, NO]);
  assert.equal(done.length, 1);
  let j = await db.getJob("a"); assert.equal(j.status, "rejected"); assert.equal(j.statusAt, NO.at);
  assert.equal((await applyMails(db, [NO])).length, 0);
  assert.equal(await undoMail(db, done[0].id), true);
  j = await db.getJob("a"); assert.equal(j.status, "applied"); assert.deepEqual(j.history.map((h) => h.status), ["applied"]);
  assert.equal((await applyMails(db, [{ ...NO, full: true }])).length, 0, "undone stays undone, even when you open the email");
});

test("an unclear preview is asked, then settled when you open the email", async () => {
  const db = await setup([J("a", "N26", "Fraud Analyst")]);
  await applyMails(db, [{ ...NO, subject: "Update on your application", text: "Hi Asha, thank you for" }]);
  assert.equal((await db.getMeta("mailLog"))[0].pending, true);
  const done = await applyMails(db, [{ ...NO, subject: "Update on your application", full: true }]);
  assert.equal(done[0].status, "rejected"); assert.equal((await db.getMeta("mailLog")).length, 1);
});

test("your answer to an unsure one", async () => {
  const db = await setup([J("a", "Wise", "Data Analyst"), J("b", "Wise", "Product Analyst")]);
  await applyMails(db, [{ ...NO, from: "Wise", email: "x@wise.com" }]);
  const [e] = await db.getMeta("mailLog"); assert.deepEqual(e.keys, ["a", "b"]);
  await answerMail(db, e.id, "b", "rejected");
  assert.equal((await db.getJob("b")).status, "rejected"); assert.equal((await db.getJob("a")).status, "applied");
  assert.equal(await answerMail(db, e.id, "a", "rejected"), false, "answered once");
});

test("emails themselves aren't stored", async () => {
  const db = await setup([J("a", "N26", "Fraud Analyst")]);
  await applyMails(db, [{ from: "Mum", email: "mum@home.com", subject: "Secret family news", text: "private words", at: NO.at }, { ...NO, text: `${NO.text} Private paragraph about something else.` }]);
  const kept = JSON.stringify([await db.getMeta("mailSeen"), await db.getMeta("mailLog")]);
  assert.ok(!/Mum|mum@|Secret|private words|Private paragraph/.test(kept));
});

test("feed: signed out or offline is reported, not guessed", async () => {
  assert.deepEqual(await pollFeed(async () => { throw new Error("x"); }), { ok: false });
  assert.deepEqual(await pollFeed(async () => ({ status: 200, text: async () => "<html>Sign in" })), { ok: false });
  assert.deepEqual(await pollFeed(async () => ({ status: 200, text: async () => '<feed version="0.3"></feed>' })), { ok: true, mails: [] });
});

test("the Gmail script loads without a page", () => {
  const ctx = {}; ctx.globalThis = ctx;
  vm.runInNewContext(readFileSync("extension/content/gmail.js", "utf8"), ctx);
  assert.equal(typeof ctx.__tadaMail.readRows, "function");
});
