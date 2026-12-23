// Run lifecycle: starting while busy, stopping, coming back after a long time, runs left behind.
import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../extension/src/store/db.js";
import { startRun, tick, cancelRun, requestRun, takePendingRun } from "../extension/src/run/orchestrator.js";
import { DEFAULT_SETTINGS } from "../extension/src/core/defaults.js";
import { P } from "./helpers.js";

let n = 0;
const NOW = Date.parse("2026-12-22T14:30:00Z"), DAY = 864e5;
const src = (id, pages) => ({ id, plan: (p, ctx) => pages.map((_, i) => ({ id: `${id}|${p.id}|${i}`, profileId: p.id, source: id, kind: "search", params: { i, since: ctx.since } })),
  async run(it) { return { listings: pages[it.params.i], next: [] }; }, async describe() { return ""; } });
const L = (id, title = "Senior Fraud Analyst", company = "N26") => ({ source: "linkedin", sourceId: id, title, company, location: "Berlin, Germany", url: "u" + id, postedDate: "2026-12-21", description: "" });
async function setup() {
  const db = await openDb(`lc${n++}`);
  await db.setMeta("settings", DEFAULT_SETTINGS);
  await db.putProfile(P({ keywords: ["fraud analyst"], email: "" }));
  return db;
}
const deps = (sources, t = NOW) => ({ sources, http: {}, now: () => t, clock: () => t });
const runAll = async (db, d) => { let r; do { r = await tick(db, d, 20000); } while (!r.done); return r; };

test("asking for a run while one is going: plain Run reports it, a wider or single-profile search waits its turn", async () => {
  const db = await setup();
  const s = { linkedin: src("linkedin", [[L("1")]]) };
  const a = await requestRun(db, deps(s), {});
  assert.equal(a.started, true);
  assert.deepEqual(await requestRun(db, deps(s), {}), { runId: a.runId, running: true });
  const b = await requestRun(db, deps(s), { days: 7 });
  assert.equal(b.queued, true);
  await runAll(db, deps(s));
  assert.deepEqual(await takePendingRun(db), { days: 7 });
  assert.equal(await takePendingRun(db), null, "taken once");
});

test("a run left showing 'running' (two starts at once, a crash) is marked interrupted when the next starts", async () => {
  const db = await setup();
  const s = { linkedin: src("linkedin", [[L("1")]]) };
  const first = await startRun(db, deps(s), {});
  await db.setMeta("activeRun", null); // lost track of it
  const second = await startRun(db, deps(s, NOW + 60000), {});
  assert.equal((await db.getRun(first)).status, "interrupted");
  assert.equal((await db.getRun(second)).status, "running");
});

test("coming back after weeks: one run looks back at most 30 days", async () => {
  const db = await setup();
  const s = { linkedin: src("linkedin", [[L("1")]]) };
  await startRun(db, deps(s, NOW - 60 * DAY), {});
  await runAll(db, deps(s, NOW - 60 * DAY));
  const id = await startRun(db, deps(s), {});
  const ps = Object.values((await db.getRun(id)).perSource)[0];
  assert.equal(ps.since, NOW - 30 * DAY);
});

test("Stop keeps the sources that had finished, so the next run doesn't redo them", async () => {
  const db = await setup();
  const s = { boards: src("boards", [[L("9")]]), linkedin: src("linkedin", [[L("1")], [L("2")], [L("3")]]) };
  const id = await startRun(db, deps(s), {});
  let t = NOW; const slow = { ...deps(s), clock: () => (t += 30000) }; // budget runs out after one item
  const r = await tick(db, slow, 20000);
  assert.equal(r.done, false);
  await cancelRun(db);
  const [p] = await db.getProfiles();
  assert.equal((await db.getRun(id)).status, "cancelled");
  assert.ok(await db.getCheckpoint(p.id, "boards"), "boards finished before Stop: kept");
  assert.equal((await db.getCheckpoint(p.id, "linkedin")) ?? null, null, "LinkedIn didn't finish: searched again next time");
});
