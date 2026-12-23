import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../extension/src/store/db.js";
import { startRun, tick } from "../extension/src/run/orchestrator.js";
import { createHttp } from "../extension/src/sources/http.js";
import { linkedinWindow } from "../extension/src/sources/linkedin.js";
import { plainFailure } from "../extension/src/ui/viewmodel.js";
import { P } from "./helpers.js";

let n = 0;
async function go(fails, items = 5) {
  const db = await openDb(`rt${n++}`), p = P({ keywords: ["analyst"], active: true }); p.id ||= "p1"; await db.putProfile(p);
  const calls = {}, order = [];
  const src = { id: "linkedin", plan: (pr) => Array.from({ length: items }, (_, i) => ({ id: `x|${i}`, profileId: pr.id, source: "linkedin", kind: "search", params: { i } })),
    async run(it) { const i = it.params.i; order.push(i); calls[i] = (calls[i] || 0) + 1; return calls[i] <= (fails[i] || 0) ? { listings: [], next: [], failure: `linkedin: bad ${i}` } : { listings: [], next: [] }; }, async describe() { return ""; } };
  const deps = { sources: { linkedin: src }, http: {}, now: () => Date.parse("2026-12-24T00:00:00Z"), clock: () => 0 };
  await startRun(db, deps); const r = await tick(db, deps, 1e9);
  return { db, r, calls, order, ps: Object.values(r.run.perSource)[0], cp: await db.getCheckpoint(p.id, "linkedin") };
}
test("a search LinkedIn refuses is tried again at the end, and then it isn't a problem", async () => {
  const { r, order, ps, cp } = await go({ 1: 1 });
  assert.deepEqual(order, [0, 1, 2, 3, 4, 1]); assert.deepEqual(r.summary.failures, []); assert.equal(ps.done, ps.queued); assert.equal(ps.queued, 5);
  assert.ok(cp, "the next run starts from here");
});
test("still failing after three tries is reported once, and that window is covered again", async () => {
  const { r, calls, cp } = await go({ 1: 9 });
  assert.equal(calls[1], 3); assert.deepEqual(r.summary.failures, ["linkedin: bad 1"]); assert.equal(cp ?? null, null);
});
test("a real block still stops the source quickly", async () => {
  const { calls, ps } = await go({ 0: 9, 1: 9, 2: 9, 3: 9, 4: 9 });
  assert.equal(ps.stopped, true); assert.equal(Object.values(calls).reduce((a, b) => a + b), 3);
});
test("a refused request waits briefly, then longer, before giving up", async () => {
  const slept = []; let t = 0; const seq = [429, 429, 200];
  const http = createHttp({ now: () => t, sleep: async (ms) => { slept.push(ms); t += ms; }, defaultDelay: 0, fetchImpl: async () => ({ status: seq.shift(), text: async () => "ok" }) });
  assert.equal((await http.get("https://a.com/")).status, 200); assert.deepEqual(slept, [5000, 15000]);
});
test("LinkedIn is asked only for the time since the last run, with an overlap", () => {
  const h = 3600e3; assert.equal(linkedinWindow(0, 8 * h), 11 * 3600); assert.equal(linkedinWindow(0, 0.1 * h), 4 * 3600); assert.equal(linkedinWindow(0, 72 * h), 75 * 3600);
});
test("problems read as sentences", () => {
  assert.equal(plainFailure("linkedin: page format not recognised on 'risk analytics @ Estonia'"), "LinkedIn sent an unreadable page for the search for “risk analytics” in Estonia. The next run covers it.");
  assert.match(plainFailure("linkedin: 429 (rate limited)"), /too busy to answer one search/); assert.equal(plainFailure("boards: x"), "boards: x");
});
