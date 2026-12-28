import { test } from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import { countriesIn } from "../extension/src/core/places.js";
import { openDb } from "../extension/src/store/db.js";
import { prepare, isReady } from "../extension/src/core/applyqueue.js";
import { rescorePersonal } from "../extension/src/run/rescore.js";

test("a kept country answer can't be changed by whoever asked", () => {
  countriesIn("Berlin, Germany").push("X");
  assert.deepEqual(countriesIn("Berlin, Germany"), ["Germany"]);
});
test("several roles change in one go, and only the ones that should", async () => {
  const d = await openDb("speed1");
  await d.putJobs([{ key: "a", status: "new", notes: "n" }, { key: "b", status: "applied" }]);
  await d.updateJobs(["a", "b", "gone"], (j) => (j?.status === "new" ? { ...j, status: "skip" } : null));
  assert.deepEqual((await d.getJobs(["a", "b", "gone"])).map((j) => j?.status), ["skip", "applied", undefined]);
  assert.equal((await d.getJob("a")).notes, "n");
});
test("other parts of tada hear what changed, by role where possible", async () => {
  const d = await openDb("speed2"), heard = [];
  d.announce = (c) => heard.push(c);
  await d.putJobs([{ key: "a" }, { key: "b" }]);
  await d.updateJob("a", (j) => ({ ...j, x: 1 }));
  await d.patchJobs([["b", { x: 1 }]]);
  await d.setMeta("m", 1);
  await d.getMeta("m"); await d.allJobs();
  await d.importAll({});
  assert.deepEqual(heard, [{ jobs: ["a", "b"] }, { jobs: ["a"] }, { jobs: ["b"] }, { rest: true }, { all: true }]);
});
test("learning writes only the roles whose points changed", async () => {
  const d = await openDb("speed3"), heard = [];
  await d.putProfile({ id: "p", name: "x", active: true, keywords: ["analyst"], locations: ["Germany"] });
  await d.setMeta("settings", { watchlist: ["Acme"] });
  await d.putJobs(["Acme", "Bolt"].map((c, i) => ({ key: "k" + i, title: "Analyst", company: c, location: "Berlin, Germany", url: "https://x.com/" + i, score: 3, breakdown: [], profileIds: ["p"], listingIds: [], status: "new" })));
  await rescorePersonal(d);
  d.announce = (c) => heard.push(c);
  assert.equal(await rescorePersonal(d), 0);
  assert.deepEqual(heard, []);
});
test("the shortlist count is the number of rows the apply list shows", () => {
  const j = (key, o) => ({ key, title: "t", company: "c", url: "https://jobs.lever.co/a/1", status: "shortlisted", score: 1, ...o });
  const jobs = [j("a"), j("b", { closedAt: "x" }), j("c", { url: "" }), j("d", { status: "new" }), j("e", { url: "https://www.linkedin.com/jobs/view/1", apply: "easy" })];
  assert.equal(jobs.filter(isReady).length, prepare(jobs, [], { now: Date.now() }).rows.length);
});
