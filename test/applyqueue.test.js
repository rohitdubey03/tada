import { test } from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import { openDb } from "../extension/src/store/db.js";
import { formUrl, applyVia, prepare, startQueue, currentItem, finishItem, stopQueue } from "../extension/src/core/applyqueue.js";
import { questionKey, canRemember, rememberAnswers, findAnswer } from "../extension/src/core/answers.js";
import { exportBackup, importBackup } from "../extension/src/backup.js";

const NOW = Date.parse("2026-12-27T10:00:00Z"), iso = (d) => new Date(NOW - d * 864e5).toISOString();
const J = (key, o) => ({ key, title: "Data Analyst", company: `Co ${key}`, location: "Berlin", url: `https://jobs.lever.co/co/${key}`, status: "shortlisted", score: 5, postedDate: "2026-12-20", listingIds: [], history: [], ...o });

test("goes straight to the form where the address is known", () => {
  for (const [a, b] of [["https://jobs.lever.co/acme/1f-2", "https://jobs.lever.co/acme/1f-2/apply"], ["https://jobs.lever.co/acme/1f-2/apply?x=1", "https://jobs.lever.co/acme/1f-2/apply?x=1"], ["https://jobs.eu.lever.co/acme/1f-2?src=in", "https://jobs.eu.lever.co/acme/1f-2/apply?src=in"],
    ["https://jobs.ashbyhq.com/acme/1f-2", "https://jobs.ashbyhq.com/acme/1f-2/application"], ["https://apply.workable.com/acme/j/AB12/", "https://apply.workable.com/acme/j/AB12/apply/"], ["https://job-boards.greenhouse.io/acme/jobs/1", "https://job-boards.greenhouse.io/acme/jobs/1"], ["https://jobs.lever.co/acme", "https://jobs.lever.co/acme"], ["not a url", "not a url"]]) assert.equal(formUrl(a), b);
});
test("how each role is applied to", () => {
  assert.equal(applyVia(J("a")), "fill"); assert.equal(applyVia(J("a", { url: "https://acme.wd3.myworkdayjobs.com/x" })), "site"); assert.equal(applyVia(J("a", { url: "https://www.linkedin.com/jobs/view/1" })), "linkedin");
  assert.equal(applyVia(J("a", { url: "https://www.linkedin.com/jobs/view/1", apply: "easy" })), "easy"); assert.equal(applyVia(J("a", { url: "https://evil-greenhouse.io/x" })), "site"); assert.equal(applyVia(J("a", { url: "" })), "none");
});
test("the list to apply to: shortlisted, best first, with a reason when one is left out", () => {
  const jobs = [J("lo", { score: 3 }), J("hi", { score: 8 }), J("fresh", { score: 3, postedDate: "2026-12-26" }), J("new", { status: "new" }), J("shut", { closedAt: iso(1) }), J("ez", { apply: "easy", url: "https://www.linkedin.com/jobs/view/1" }),
    J("again", { company: "Wise", score: 9 }), J("old", { company: "Wise Ltd", status: "rejected", title: "Risk Analyst", history: [{ status: "applied", at: iso(20) }] }), J("longago", { company: "N26", score: 2 }), J("n", { company: "N26", status: "applied", history: [{ status: "applied", at: iso(300) }] }), J("track", { company: "Bolt", score: 1 })];
  const r = prepare(jobs, [{ company: "Bolt", role: "Ops Analyst", date: "2026-12-01" }], { now: NOW, limit: 15 });
  assert.deepEqual(r.rows.map((x) => x.job.key), ["again", "hi", "fresh", "lo", "longago", "track", "ez"]);
  const by = Object.fromEntries(r.rows.map((x) => [x.job.key, x]));
  assert.equal(by.hi.on, true); assert.equal(by.again.on, false); assert.match(by.again.note, /Risk Analyst.*20 days ago/); assert.equal(by.longago.on, true); assert.match(by.track.note, /Ops Analyst/); assert.equal(by.ez.on, false); assert.match(by.ez.note, /LinkedIn/);
});
test("the daily limit counts what you already applied to today", () => {
  const jobs = [...["a", "b", "c"].map((k) => J(k)), J("x", { status: "applied", history: [{ status: "applied", at: new Date(NOW).toISOString() }] }), J("y", { status: "applied", history: [{ status: "applied", at: iso(1) }] })];
  const r = prepare(jobs, [], { now: NOW, limit: 3 }); assert.equal(r.today, 1); assert.equal(r.left, 2); assert.deepEqual(r.rows.map((x) => x.on), [true, true, false]);
  assert.equal(prepare(jobs, [], { now: NOW, limit: 0 }).left, Infinity);
});
test("the queue: one at a time, skip, applied, and it ends", async () => {
  const d = await openDb("q"); await d.putJobs(["a", "b", "c", "e"].map((k) => J(k)));
  await startQueue(d, ["a", "b", "c", "e"], NOW); let q = await d.getMeta("applyQueue"); assert.equal(currentItem(q).key, "a"); assert.equal(q.status, "active");
  await finishItem(d, "a", "applied"); q = await d.getMeta("applyQueue"); assert.equal(currentItem(q).key, "b");
  await finishItem(d, "a", "skipped"); q = await d.getMeta("applyQueue"); assert.equal(currentItem(q).key, "b", "a late message about the previous role changes nothing"); assert.equal(q.items[0].state, "applied");
  await d.updateJob("c", (j) => ({ ...j, status: "applied" })); await finishItem(d, "b", "skipped"); q = await d.getMeta("applyQueue"); assert.equal(currentItem(q).key, "e", "applied elsewhere meanwhile: passed over"); assert.equal(q.items[2].state, "gone");
  await finishItem(d, "e", "applied"); q = await d.getMeta("applyQueue"); assert.equal(q.status, "done"); assert.equal(currentItem(q), null); assert.deepEqual(q.items.map((i) => i.state), ["applied", "skipped", "gone", "applied"]);
  await startQueue(d, ["b"], NOW); await stopQueue(d); assert.equal((await d.getMeta("applyQueue")).status, "stopped"); assert.equal((await d.getJob("b")).status, "shortlisted");
  assert.equal(await startQueue(d, ["zzz"], NOW), null);
});

const save = (l, q, a, company = "Acme") => rememberAnswers(l, [{ q, a }], { company, now: "2026-12-27" });
test("the same question is recognised however it's decorated", () => {
  assert.equal(questionKey("Years of SQL *"), questionKey("years of sql (required)")); assert.equal(questionKey("Why do you want to work at Acme?", "Acme"), questionKey("Why do you want to work at Bolt?", "Bolt"));
  const l = save([], "How many years of SQL do you have?*", "6"); assert.deepEqual(findAnswer(l, "How many years of SQL do you have?", {}), { a: "6", sure: true });
});
test("a near match is only a suggestion, and a different question isn't a match", () => {
  const l = save([], "How many years of experience do you have working with SQL databases?", "6");
  assert.equal(findAnswer(l, "How many years of experience do you have with SQL databases?", {}).sure, false);
  for (const q of ["How many years of experience do you have working with NoSQL databases?", "Years of Python", "Do you have experience with SQL databases?"]) assert.equal(findAnswer(l, q, {}), null, q);
  const y = save([], "Do you have 3 years of hands on experience with dbt and Airflow pipelines?", "Yes"); assert.equal(findAnswer(y, "Do you have 5 years of hands on experience with dbt and Airflow pipelines?", {}), null);
  const n = save([], "Are you willing to work weekends in this position?", "Yes"); assert.equal(findAnswer(n, "Are you not willing to work weekends in this position?", {}), null);
});
test("answers that name the company are adapted and always left for you to check", () => {
  const l = save([], "Why Acme?", "I've used Acme for years. Acme is a wise choice."); assert.match(l[0].a, /\{company\}/);
  assert.deepEqual(findAnswer(l, "Why Bolt?", { company: "Bolt" }), { a: "I've used Bolt for years. Bolt is a wise choice.", sure: false }); assert.equal(findAnswer(l, "Why Bolt?", {}), null, "company unknown: nothing filled");
  assert.equal(save([], "Your approach", "wise choices", "Wise")[0].a, "wise choices");
  assert.equal(findAnswer(save([], "Describe a project", "x".repeat(300)), "Describe a project", {}).sure, false);
});
test("private things are never remembered", () => {
  for (const q of ["Social Security Number", "Aadhaar number", "PAN card number", "Passport number", "Date of birth", "Password", "Gender", "Do you have a disability?", "Have you ever been convicted of a crime?", "Bank account number", "Will you require visa sponsorship?", "Are you authorized to work in Germany?", "Race / ethnicity", "Religion", "Sexual orientation", "How old are you?", ""]) assert.equal(canRemember(q, "x"), false, q);
  assert.equal(canRemember("Years of SQL", ""), false); assert.equal(canRemember("Years of SQL", "6"), true); assert.equal(canRemember("Do you have experience at a company like ours?", "Yes"), true); assert.deepEqual(save([], "Passport number", "K123"), []);
});
test("saving again replaces the old answer", () => { const l = save(save([], "Years of SQL", "5"), "Years of SQL*", "6"); assert.equal(l.length, 1); assert.equal(l[0].a, "6"); });
test("saved answers are part of the backup", async () => {
  const a = await openDb("ba"), b = await openDb("bb"); await a.setMeta("answers", save([], "Years of SQL", "6")); await importBackup(b, JSON.parse(JSON.stringify(await exportBackup(a)))); assert.equal((await b.getMeta("answers"))[0].a, "6");
});
