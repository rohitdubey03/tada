// LinkedIn answers a search with no results with a page holding only a doctype and an empty comment (checked live 25 Dec 2026).
import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { linkedin } from "../extension/src/sources/linkedin.js";
import { openDb } from "../extension/src/store/db.js";
import { startRun, tick } from "../extension/src/run/orchestrator.js";
import { runProblems } from "../extension/src/ui/viewmodel.js";
import { fakeHttp, P } from "./helpers.js";
const EMPTY = "<!DOCTYPE html>\n\n<!---->\n\n", NOW = Date.parse("2026-12-25T08:00:00Z");
const card = (id) => `<li><div data-entity-urn="urn:li:jobPosting:${id}"><h3 class="base-search-card__title">Data Analyst</h3><h4 class="base-search-card__subtitle">C${id}</h4><span class="job-search-card__location">Berlin, Germany</span></div></li>`;
const run = (body) => linkedin.run({ id: "x", profileId: "p", source: "linkedin", kind: "search", params: { kw: "Data Analyst", loc: "Cyprus", page: 0 } }, fakeHttp([["linkedin", [[200, body]]]]).http, { since: NOW - 864e5, now: NOW });

test("no results isn't a problem; a page tada can't read still is", async () => {
  for (const b of [EMPTY, "", "<!DOCTYPE html><html><head></head><body></body></html>"]) assert.equal((await run(b)).failure ?? null, null);
  for (const b of ["<!DOCTYPE html><html><body>Sign in to continue</body></html>", "<li><div class='new-card'>Data Analyst</div></li>", '<html><body><script src="x"></script></body></html>']) assert.match((await run(b)).failure, /unreadable page/);
});
test("empty countries first don't stop the rest of the LinkedIn searches", async () => {
  const d = await openDb("empty"); await d.putProfile(P({ id: "p", keywords: ["data analyst"], locations: ["Cyprus", "Estonia", "Malta", "Latvia", "Germany"] }));
  const http = { get: async (u) => ({ status: 200, text: /Germany/.test(u) ? card(1) : EMPTY }) };
  const deps = { sources: { linkedin: { ...linkedin, describe: async () => "Work with data." } }, http, now: () => NOW, clock: () => 0 };
  await startRun(d, deps); let r; do r = await tick(d, deps, 1e9); while (!r.done);
  assert.deepEqual(r.summary.failures, []); assert.equal((await d.allJobs()).length, 1); assert.ok(await d.getCheckpoint("p", "linkedin"), "the next run starts from here");
});
test("a blank job page doesn't say the job is still open", async () => {
  const { http } = fakeHttp([["jobPosting/7", [[200, EMPTY]]]]);
  assert.equal((await linkedin.run({ kind: "check", params: { sourceId: "7" } }, http, { now: NOW, since: NOW })).check, null);
});
test("runs saved by older versions: empty searches become one calm line", () => {
  const f = (c) => `linkedin: page format not recognised on 'Data Analyst @ ${c}'`;
  const r = runProblems({ summary: { failures: [f("Cyprus"), f("Estonia"), "linkedin: stopped after 3 errors in a row for My search; will retry next run", "workable: HTTP 500 on 'x'"] } });
  assert.equal(r.empty, 2); assert.deepEqual(r.problems.map((p) => p.text), ["LinkedIn failed 3 times in a row, so its remaining searches for “My search” were skipped. The next run covers them.", "workable: HTTP 500 on 'x'"]);
});
