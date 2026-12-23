import { test } from "node:test";
import assert from "node:assert/strict";
import { explainRun } from "../extension/src/ui/viewmodel.js";

const T = Date.parse("2026-12-23T10:35:00Z");
const run = (perSource, o = {}) => ({ startedAt: new Date(T).toISOString(), status: "done", summary: { newJobs: 0, failures: [] }, profiles: { p1: { id: "p1", locations: ["Germany"] } }, perSource, ...o });
const ps = (source, o = {}) => ({ profileId: "p1", source, since: T - 3600e3, queued: 4, done: 4, listings: 0, newJobs: 0, failures: [], ...o });

test("a run that found nothing says how far back it looked and offers a wider search", () => {
  const e = explainRun(run({ "p1|linkedin": ps("linkedin"), "p1|boards": ps("boards", { queued: 240, done: 240, since: T - 7200e3 }) }));
  assert.equal(e.since, T - 7200e3);
  assert.equal(e.searches, 244);
  assert.equal(e.quiet, true);
  assert.deepEqual(e.rows.map((r) => r.note), ["4 searches", "240 searches"]);
});

test("sources that had nothing to search say why", () => {
  const e = explainRun(run({ "p1|remotive": ps("remotive", { queued: 0, done: 0 }), "p1|boards": ps("boards", { queued: 0, done: 0 }), "p1|workable": ps("workable", { queued: 0, done: 0 }) }));
  assert.deepEqual(e.rows.map((r) => r.note), ["skipped: this profile has no Remote location", "skipped: no company boards turned on", "skipped: nothing to search for this profile"]);
  assert.equal(e.searches, 0);
  assert.equal(e.quiet, true);
});

test("not quiet when it found roles, failed, is still running, or looked back a long way", () => {
  assert.equal(explainRun(run({ a: ps("linkedin") }, { summary: { newJobs: 3, failures: [] } })).quiet, false);
  assert.equal(explainRun(run({ a: ps("linkedin") }, { summary: { newJobs: 0, failures: ["x"] } })).quiet, false);
  assert.equal(explainRun(run({ a: ps("linkedin") }, { status: "running" })).quiet, false);
  assert.equal(explainRun(run({ a: ps("linkedin", { since: T - 10 * 864e5 }) })).quiet, false);
});
