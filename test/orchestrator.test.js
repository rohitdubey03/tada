import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../extension/src/store/db.js";
import { startRun, tick } from "../extension/src/run/orchestrator.js";
import { DEFAULT_SETTINGS } from "../extension/src/core/defaults.js";
import { P } from "./helpers.js";
import { profileSearchHash } from "../extension/src/core/profile.js";

let n = 0;
const NOW = Date.parse("2026-12-22T14:30:00Z");

// A fake source: plan returns `pages` items; each item yields the listings given for its page.
function fakeSource(id, pages, { failOn = -1, desc = "" } = {}) {
  return {
    id, calls: 0,
    plan: (p) => pages.map((_, i) => ({ id: `${id}|${p.id}|${i}`, profileId: p.id, source: id, kind: "search", params: { i } })),
    async run(it) { this.calls++; if (it.params.i === failOn) return { listings: [], next: [], failure: `${id}: boom` }; return { listings: pages[it.params.i], next: [] }; },
    async describe() { return desc; },
  };
}
const L = (source, id, title = "Senior Fraud Analyst", company = "N26") => ({ source, sourceId: id, title, company, location: "Berlin, Germany", url: "u" + id, postedDate: "2026-12-21", description: "" });

async function setup(profile = P({ keywords: ["fraud analyst", "product analyst"], email: "" })) {
  const db = await openDb(`o${n++}`);
  await db.setMeta("settings", DEFAULT_SETTINGS);
  await db.putProfile(profile);
  return { db, profile };
}
const deps = (sources, clock = { t: NOW }) => ({ sources, http: {}, now: () => clock.t, clock: () => clock.t });

async function runAll(db, d, budget = 20000) { let r; do { r = await tick(db, d, budget); } while (!r.done); return r; }

test("two sources one job; notification counts jobs not listings", async () => {
  const { db } = await setup();
  const sources = { linkedin: fakeSource("linkedin", [[L("linkedin", "1")]]), boards: fakeSource("boards", [[L("greenhouse", "9")]]) };
  await startRun(db, deps(sources), {});
  const r = await runAll(db, deps(sources));
  assert.equal((await db.allJobs()).length, 1);
  assert.equal(r.summary.newJobs, 1);
  assert.deepEqual((await db.allJobs())[0].listingIds.sort(), ["greenhouse:9", "linkedin:1"]);
});

test("resume after restart, no duplicates", async () => {
  const pages = [[L("linkedin", "1")], [L("linkedin", "2", "Senior Product Analyst")], [L("linkedin", "3", "Lead Product Analyst")]];
  const { db } = await setup();
  const src = { linkedin: fakeSource("linkedin", pages) };
  await startRun(db, deps(src), {});
  await tick(db, deps(src), 0); // budget 0 -> processes exactly one item then yields
  const r = await runAll(db, deps({ linkedin: fakeSource("linkedin", pages) }));
  assert.equal(r.done, true);
  assert.equal((await db.allJobs()).length, 3);
});

test("checkpoint not advanced on failure, advanced on success", async () => {
  const { db, profile } = await setup();
  const src = { linkedin: fakeSource("linkedin", [[L("linkedin", "1")], []], { failOn: 1 }), boards: fakeSource("boards", [[]]) };
  await startRun(db, deps(src), {});
  const r = await runAll(db, deps(src));
  assert.equal(await db.getCheckpoint(profile.id, "linkedin"), null);
  assert.ok(await db.getCheckpoint(profile.id, "boards"));
  assert.deepEqual(r.summary.failures, ["linkedin: boom"]);
});

test("next run since = checkpoint; profile edit resets", async () => {
  const { db, profile } = await setup();
  await db.setCheckpoint(profile.id, "linkedin", "2026-12-21T06:30:00.000Z", profileSearchHash(profile));
  let seen;
  const src = { linkedin: { ...fakeSource("linkedin", [[]]), plan(p, ctx) { seen = ctx.since; return []; } } };
  await startRun(db, deps(src), {});
  assert.equal(new Date(seen).toISOString(), "2026-12-21T06:30:00.000Z");
  await runAll(db, deps(src));
  await db.putProfile({ ...profile, keywords: [...profile.keywords, "growth analyst"] });
  await startRun(db, deps(src), {});
  assert.equal(new Date(seen).toISOString(), new Date(NOW - 7 * 86400000).toISOString());
});

test("applied roles skipped; hard-failed roles kept but marked", async () => {
  const { db } = await setup(P({ keywords: ["fraud analyst"], hardFilters: { language: true } }));
  await db.replaceApplied([{ company: "N26", role: "Senior Fraud Analyst" }]);
  const src = { linkedin: fakeSource("linkedin", [[L("linkedin", "1"), L("linkedin", "2", "Fraud Analyst", "Bolt")]], { desc: "Fluent German required." }) };
  await startRun(db, deps(src), {});
  await runAll(db, deps(src));
  const jobs = await db.allJobs();
  assert.deepEqual(jobs.map((j) => j.company), ["Bolt"]);
  assert.deepEqual(jobs[0].hardFail, ["language: German"]);
});

test("title filter applied and days override", async () => {
  const { db } = await setup();
  let seen;
  const src = { linkedin: { ...fakeSource("linkedin", [[L("linkedin", "1", "Software Engineer")]]), plan(p, ctx) { seen = ctx.since; return fakeSource("linkedin", [[L("linkedin", "1", "Software Engineer")]]).plan(p); } } };
  await startRun(db, deps(src), { days: 3 });
  await runAll(db, deps(src));
  assert.equal((await db.allJobs()).length, 0);
  assert.equal(seen, NOW - 3 * 86400000);
});

test("source stops after 3 failures in a row; others continue", async () => {
  const { db, profile } = await setup();
  const pages = Array.from({ length: 10 }, () => []);
  const li = fakeSource("linkedin", pages, { failOn: -2 });
  li.run = async function () { this.calls++; return { listings: [], next: [], failure: "linkedin: 429 (rate limited)" }; };
  const bd = fakeSource("boards", [[L("greenhouse", "9")]]);
  await startRun(db, deps({ linkedin: li, boards: bd }), {});
  const r = await runAll(db, deps({ linkedin: li, boards: bd }));
  assert.equal(li.calls, 3);
  assert.equal((await db.allJobs()).length, 1);
  assert.equal(r.summary.failures.length, 2);
  assert.match(r.summary.failures[1], /stopped after 3 errors in a row/);
  assert.equal(await db.getCheckpoint(profile.id, "linkedin"), null);
});

test("company boards never stop early: each board fails on its own", async () => {
  const { db } = await setup();
  const bd = fakeSource("boards", [[], [], [], [], [L("greenhouse", "9")]]);
  bd.run = async function (it) { this.calls++; return it.params.i < 4 ? { listings: [], next: [], failure: `boards: B${it.params.i}: HTTP 404` } : { listings: [L("greenhouse", "9")], next: [] }; };
  await startRun(db, deps({ boards: bd }), {});
  const r = await runAll(db, deps({ boards: bd }));
  assert.equal(bd.calls, 5);
  assert.equal(r.summary.failures.length, 4);
  assert.equal((await db.allJobs()).length, 1);
});

test("stopping a run mid-tick keeps it stopped and advances no checkpoints", async () => {
  const { db, profile } = await setup();
  const { cancelRun } = await import("../extension/src/run/orchestrator.js");
  const src = fakeSource("linkedin", [[L("linkedin", "1")], [], []]);
  const orig = src.run.bind(src);
  src.run = async (it) => { const r = await orig(it); if (it.params.i === 0) await cancelRun(db); return r; };
  await startRun(db, deps({ linkedin: src }), {});
  const r = await tick(db, deps({ linkedin: src }), 20000);
  assert.equal(r.done, true);
  assert.equal(src.calls, 1);
  const runs = await db.getRuns(1);
  assert.equal(runs[0].status, "cancelled");
  assert.equal(await db.getCheckpoint(profile.id, "linkedin"), null);
  assert.equal(await db.getMeta("activeRun"), null);
});

test("skills named in a description are kept on the role", async () => {
  const { db } = await setup(P({ keywords: ["fraud analyst"] }));
  const src = { linkedin: fakeSource("linkedin", [[L("linkedin", "1")]], { desc: "You know SQL, Python and Tableau, and have run A/B tests." }) };
  await startRun(db, deps(src), {});
  await runAll(db, deps(src));
  assert.deepEqual((await db.allJobs())[0].analysis.skills.sort(), ["A/B testing", "Fraud", "Python", "SQL", "Tableau"]);
});

test("company boards run before LinkedIn so the first roles show up fast", async () => {
  const { db } = await setup();
  const order = [];
  const mk = (id) => { const s = fakeSource(id, [[]]); const r = s.run.bind(s); s.run = async (it) => { order.push(id); return r(it); }; return s; };
  const src = { linkedin: mk("linkedin"), boards: mk("boards"), workable: mk("workable") };
  await startRun(db, deps(src), {});
  await runAll(db, deps(src));
  assert.deepEqual(order, ["boards", "workable", "linkedin"]);
});

test("past replies and the watchlist add personal points", async () => {
  const { db } = await setup(P({ keywords: ["fraud analyst"] }));
  await db.replaceApplied([{ company: "Bolt", role: "Risk Analyst", outcome: "positive" }]);
  await db.setMeta("settings", { ...DEFAULT_SETTINGS, watchlist: ["N26"] });
  const src = { linkedin: fakeSource("linkedin", [[L("linkedin", "1"), L("linkedin", "2", "Fraud Analyst", "Bolt")]]) };
  await startRun(db, deps(src), {});
  await runAll(db, deps(src));
  const jobs = Object.fromEntries((await db.allJobs()).map((j) => [j.company, j]));
  assert.ok(jobs.N26.breakdown.some((b) => b.personal && b.signal === "on your watchlist"));
  assert.ok(jobs.Bolt.breakdown.some((b) => b.personal && b.signal.startsWith("replied or interviewed you before")));
});

test("roles like a JD you added get points, and their key phrases are kept", async () => {
  const { db } = await setup(P({ keywords: ["fraud analyst"] }));
  const { seedFromJD } = await import("../extension/src/core/likeness.js");
  const jd = "Senior Fraud Analyst\nOwn our fraud rules engine and chargeback strategy. Tune rules in the rules engine to reduce false positives and stop account takeover. Chargebacks, false positives and account takeover are the focus. SQL and Python required, plus transaction monitoring.";
  await db.setMeta("settings", { ...DEFAULT_SETTINGS, likes: [seedFromJD(jd, "Fraud at Revolut")] });
  const desc = "Build rules in our rules engine to cut chargebacks and false positives, and investigate account takeover. SQL, Python, fraud.";
  const src = { linkedin: fakeSource("linkedin", [[L("linkedin", "1")]], { desc }) };
  await startRun(db, deps(src), {});
  await runAll(db, deps(src));
  const j = (await db.allJobs())[0];
  assert.ok(j.analysis.terms.includes("rules engine"));
  const b = j.breakdown.find((x) => x.like);
  assert.ok(b && b.signal.includes("Fraud at Revolut"), JSON.stringify(j.breakdown));
});

test("company logos from listings are remembered per company", async () => {
  const { db } = await setup(P({ keywords: ["fraud analyst"] }));
  const src = { linkedin: fakeSource("linkedin", [[{ ...L("linkedin", "1"), logo: "https://media.licdn.com/n26.png" }, { ...L("linkedin", "2", "Fraud Analyst", "Bolt"), logo: null }]]) };
  await startRun(db, deps(src), {});
  await runAll(db, deps(src));
  assert.deepEqual(await db.getMeta("logos"), { n26: "https://media.licdn.com/n26.png" });
});

test("leftover searches from an unfinished run don't swallow the next run", async () => {
  const { db } = await setup(P({ keywords: ["fraud analyst"] }));
  const src = { linkedin: fakeSource("linkedin", [[L("linkedin", "1")]]) };
  // a run that was abandoned with its searches still queued (e.g. the extension reloaded mid-run)
  const old = await startRun(db, deps(src), {});
  await db.setMeta("activeRun", null);
  const oldRun = await db.getRun(old); oldRun.status = "done"; await db.putRun(oldRun);
  assert.ok((await db.queueCount(old)) > 0);
  const fresh = await startRun(db, deps(src, { t: NOW + 60000 }), {});
  assert.notEqual(fresh, old);
  assert.ok((await db.queueCount(fresh)) > 0, "new run has its own searches");
  assert.equal(await db.queueCount(old), 0, "leftovers cleared");
  const r = await runAll(db, deps(src, { t: NOW + 60000 }));
  assert.equal(r.summary.newJobs, 1);
});

test("the same search queued twice within one run still runs once", async () => {
  const { db } = await setup(P({ keywords: ["fraud analyst"] }));
  const src = { linkedin: fakeSource("linkedin", [[L("linkedin", "1")]]) };
  const id = await startRun(db, deps(src), {});
  const n = await db.queueCount(id);
  const [it] = await db.takeBatch(id, 1);
  await db.enqueue(id, [it]);
  assert.equal(await db.queueCount(id), n);
});

test("a source whose searches went missing doesn't move its 'since' point forward", async () => {
  const { db } = await setup(P({ keywords: ["fraud analyst"] }));
  const src = { linkedin: fakeSource("linkedin", [[L("linkedin", "1")]]) };
  const id = await startRun(db, deps(src), {});
  await db.clearQueue(id);
  await runAll(db, deps(src));
  const [p] = await db.getProfiles();
  assert.equal(await db.getCheckpoint(p.id, "linkedin") ?? null, null);
  const run = await db.getRun(id);
  assert.ok(run.summary.failures.some((f) => /didn't finish/.test(f)), JSON.stringify(run.summary));
});
