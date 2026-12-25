// Nothing from an earlier run may look like it came from the latest one.
import { test } from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import { openDb } from "../extension/src/store/db.js";
import { isFresh, runGroups, nextVisit, postedDays, postedAgo } from "../extension/src/core/fresh.js";
import { filterJobs, savedView, sortJobs } from "../extension/src/ui/viewmodel.js";
import { buildDigest } from "../extension/src/sync/telegram.js";
import { requestRun, tick } from "../extension/src/run/orchestrator.js";
import { P } from "./helpers.js";

const R = (s, e, o) => ({ id: s, startedAt: s, finishedAt: e, status: e ? "done" : "running", ...o });
const runs = [R("2026-12-25T06:30:00.000Z", null), R("2026-12-24T14:30:00.000Z", "2026-12-24T15:00:00.000Z")];
const J = (key, firstSeen, o) => ({ key, firstSeen, score: 3, status: "new", title: key, company: "C", location: "Berlin", analysis: {}, ...o });
const now1 = J("a", "2026-12-25T06:31:00.000Z", { score: 1 }), now2 = J("b", "2026-12-25T06:30:20.000Z", { score: 6 }), old = J("c", "2026-12-24T14:31:00.000Z", { score: 9 }), older = J("d", "2026-12-20T10:00:00.000Z");

test("the green dot means: found by the latest run and not opened", () => {
  assert.equal(isFresh(now1, runs), true); assert.equal(isFresh(old, runs), false, "yesterday's run"); assert.equal(isFresh({ ...now1, status: "clicked" }, runs), false, "opened"); assert.equal(isFresh(now1, []), false);
});
test("a new run that has found nothing yet doesn't leave the previous run's roles marked", () => assert.equal(filterJobs([old, older], { ...savedView("Latest run"), runs }).length, 0));
test("Latest run view, opened ones included", () => assert.deepEqual(filterJobs([now1, now2, old, { ...now1, key: "x", status: "clicked" }], { ...savedView("Latest run"), runs }).map((j) => j.key).sort(), ["a", "b", "x"]));
test("recently found: newest first, whatever the score, with a heading per run", () => {
  const list = sortJobs([older, old, now1, now2], "found", [], runs); assert.deepEqual(list.map((j) => j.key), ["a", "b", "c", "d"]);
  const g = runGroups(list, runs); assert.deepEqual(g.map((x) => [x.latest, x.jobs.map((j) => j.key).join("")]), [[true, "ab"], [false, "c"], [false, "d"]]); assert.equal(g[0].at, runs[0].startedAt); assert.equal(g[2].run, null);
  const same = [J("lo", now1.firstSeen, { score: 1 }), J("hi", now1.firstSeen, { score: 9 })]; assert.deepEqual(sortJobs(same, "found", [], runs).map((j) => j.key), ["hi", "lo"], "found by the same search: best match first");
  const saved = J("s", "2026-12-24T18:00:00.000Z"); assert.deepEqual(sortJobs([old, saved, now1], "found", [], runs).map((j) => j.key), ["a", "s", "c"], "saved between runs");
});

test("a visit: reloading keeps it, coming back after a break starts a new one", () => {
  const t = Date.parse("2026-12-25T06:00:00Z"), iso = (m) => new Date(t + m * 6e4).toISOString();
  let v = nextVisit(null, t); assert.equal(v.since, "1970-01-01"); v = nextVisit(v, t + 2 * 6e4); assert.equal(v.since, "1970-01-01"); assert.equal(v.seenAt, iso(2));
  v = nextVisit(v, t + 600 * 6e4); assert.equal(v.since, iso(2), "a tab left open overnight"); v = nextVisit(v, t + 605 * 6e4); assert.equal(v.since, iso(2));
  assert.equal(nextVisit(null, t, iso(-900)).since, iso(-900), "carries over from the older version");
});

test("posting dates have no hour, so none is shown", () => {
  const n = new Date(2026, 11, 25, 12, 17).getTime();
  assert.deepEqual(["2026-12-25", "2026-12-24", "2026-12-18", "2026-12-26", ""].map((d) => postedAgo(d, n)), ["posted today", "posted yesterday", "posted 7 days ago", "posted today", ""]);
  assert.equal(postedDays("2026-12-24", new Date(2026, 11, 25, 0, 5).getTime()), 1); assert.equal(postedDays("", n), null);
});
test("the daily message leaves out roles you already opened", () => {
  const t = buildDigest([J("Seen", "2026-12-25T01:00:00Z", { status: "clicked", url: "u" }), J("Unseen", "2026-12-25T01:00:00Z", { url: "u" })], { since: "2026-12-24T09:00:00Z", now: Date.parse("2026-12-25T09:00:00Z") });
  assert.match(t, /1 new role\b/); assert.doesNotMatch(t, /Seen at/);
});

test("last night's cut-off run doesn't continue as this morning's", async () => {
  const d = await openDb("stalled"); await d.putProfile(P({ id: "p", keywords: ["data analyst"], locations: ["Germany"] }));
  let now = Date.parse("2026-12-24T14:30:00Z"), n = 0;
  const L = (id) => ({ source: "linkedin", sourceId: id, title: "Data Analyst", company: `C${id}`, location: "Berlin", url: `https://x/${id}`, postedDate: "2026-12-24", description: "Work with data in Berlin." });
  const src = (id, items) => ({ id, plan: (p) => items.map((k) => ({ id: `${id}${k}|${p.id}`, profileId: p.id, source: id, kind: "search", params: { k } })), run: async (it) => ({ listings: [L(`${id}${it.params.k}`)], next: [] }), describe: async () => "" });
  const deps = { sources: { arbeitnow: src("arbeitnow", ["1"]), linkedin: src("linkedin", ["1", "2"]) }, http: {}, now: () => now, clock: () => n++ * 1e6 };
  const first = await requestRun(d, deps); await tick(d, deps); await tick(d, deps);
  now += 20 * 6e4; assert.equal((await requestRun(d, deps)).running, true, "a pause of minutes is normal");
  now = Date.parse("2026-12-25T06:30:00Z"); const second = await requestRun(d, deps); assert.equal(second.started, true); assert.notEqual(second.runId, first.runId);
  const cut = await d.getRun(first.runId); assert.equal(cut.status, "interrupted"); assert.equal(cut.summary.newJobs, 2); assert.ok(cut.finishedAt < "2026-12-25", "ended when it last did something");
  const run = await d.getRun(second.runId); assert.equal(run.perSource["p|arbeitnow"].since, Date.parse(cut.startedAt), "finished source moves on"); assert.ok(run.perSource["p|linkedin"].since < Date.parse(cut.startedAt), "unfinished one is searched again");
  let r; do r = await tick(d, deps); while (!r.done);
  assert.deepEqual((await d.allJobs()).map((j) => isFresh(j, [r.run, cut])).filter(Boolean).length, 1);
});
