import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../extension/src/store/db.js";
import { startRun, tick } from "../extension/src/run/orchestrator.js";
import { DEFAULT_SETTINGS } from "../extension/src/core/defaults.js";
import { bestUrl, slugs, sameRole } from "../extension/src/core/direct.js";
import { linkedin, applyType } from "../extension/src/sources/linkedin.js";
import { boards } from "../extension/src/sources/boards.js";
import { P, fakeHttp } from "./helpers.js";

const NOW = Date.parse("2026-12-22T14:30:00Z");
const li = "https://www.linkedin.com/jobs/view/1", gh = "https://boards.greenhouse.io/n26/jobs/9";

test("which link opens: the employer's page, unless it's Easy Apply", () => {
  const urls = new Map([["linkedin:1", li], ["greenhouse:9", gh], ["remotive:3", "https://remotive.com/3"]]);
  const J = (listingIds, o = {}) => ({ listingIds, url: li, ...o });
  assert.equal(bestUrl(J(["linkedin:1", "greenhouse:9"]), urls), gh);
  assert.equal(bestUrl(J(["linkedin:1"]), urls), li);
  assert.equal(bestUrl(J(["linkedin:1"], { applyUrl: "https://acme.wd3.myworkdayjobs.com/x/job/1" }), urls), "https://acme.wd3.myworkdayjobs.com/x/job/1");
  assert.equal(bestUrl(J(["linkedin:1", "remotive:3"]), urls), "https://remotive.com/3");
  assert.equal(bestUrl(J(["linkedin:1", "greenhouse:9"], { apply: "easy" }), urls), li, "Easy Apply stays as it is");
  assert.equal(bestUrl(J(["greenhouse:9", "linkedin:1"], { apply: "easy" }), urls), gh, "found on the employer's page first");
});

test("Easy Apply or company site, from LinkedIn's public page", () => {
  assert.equal(applyType('<button data-tracking-control-name="public_jobs_apply-link-onsite">Apply</button>'), "easy");
  assert.equal(applyType('<a data-tracking-control-name="public_jobs_apply-link-offsite_contextual-modal">Apply</a>'), "site");
  assert.equal(applyType("<div>nothing</div>"), null);
});

test("board names to try, and what counts as the same role", () => {
  assert.deepEqual(slugs("The Trade Desk, Inc."), ["thetradedesk", "the-trade-desk"]);
  assert.deepEqual(slugs("N26 GmbH"), ["n26"]);
  assert.deepEqual(slugs("AB"), []);
  const a = { title: "Senior Fraud Analyst (m/f/d)", location: "Berlin, Germany" };
  assert.ok(sameRole(a, { title: "Senior Fraud Analyst", location: "Berlin" }));
  assert.ok(sameRole(a, { title: "Senior Fraud Analyst", location: "Remote" }));
  assert.ok(!sameRole(a, { title: "Senior Fraud Analyst", location: "London, UK" }));
  assert.ok(!sameRole(a, { title: "Fraud Analyst", location: "Berlin" }));
});

const card = (id, title, company) => `<ul><li><div data-entity-urn="urn:li:jobPosting:${id}"><h3 class="base-search-card__title">${title}</h3><h4 class="base-search-card__subtitle">${company}</h4><span class="job-search-card__location">Berlin, Germany</span><time datetime="2026-12-22"></time></div></li></ul>`;
let n = 0;
async function go(posting, boardStatus, boardJobs) {
  const db = await openDb(`di${n++}`);
  await db.setMeta("settings", DEFAULT_SETTINGS); await db.putProfile(P({ keywords: ["fraud analyst"] })); await db.replaceBoards([]);
  const { http, fetchImpl } = fakeHttp([["seeMoreJobPostings", [[200, card(1, "Senior Fraud Analyst", "N26 GmbH")]]], ["jobPosting/1", [[200, posting]]], ["boards/n26/", [[boardStatus, JSON.stringify({ jobs: boardJobs })]]], ["ashbyhq", [[404, ""]]], ["lever.co", [[404, ""]]]]);
  const deps = { sources: { linkedin, boards }, http, now: () => NOW, clock: () => NOW };
  await startRun(db, deps, {}); while (!(await tick(db, deps, 20000)).done);
  return { db, job: (await db.allJobs())[0], calls: fetchImpl.calls.map((c) => c.url), run: (await db.getRuns(1))[0], again: async () => { fetchImpl.calls.length = 0; await startRun(db, { ...deps, now: () => NOW + 864e5 }, {}); while (!(await tick(db, { ...deps, now: () => NOW + 864e5 }, 20000)).done); return fetchImpl.calls.map((c) => c.url); } };
}
const site = '<a data-tracking-control-name="public_jobs_apply-link-offsite">Apply</a>', easy = '<button data-tracking-control-name="public_jobs_apply-link-onsite">Apply</button>';
const G = { id: 9, title: "Senior Fraud Analyst", location: { name: "Berlin" }, absolute_url: gh, updated_at: "2026-12-22T00:00:00Z", content: "" };

test("a LinkedIn role found on the employer's own board links straight there", async () => {
  const { db, job, run } = await go(site, 200, [G]);
  assert.equal(job.url, gh);
  assert.deepEqual(job.listingIds, ["linkedin:1", "greenhouse:9"]);
  assert.equal(run.summary.newJobs, 1); assert.deepEqual(run.summary.failures, []);
  assert.deepEqual((await db.getBoards()).map((b) => [b.kind, b.slug, b.name]), [["greenhouse", "n26", "N26 GmbH"]], "and that board is searched from now on");
});

test("Easy Apply roles are left alone; a board without the role changes nothing and isn't asked again", async () => {
  const e = await go(easy, 200, [G]);
  assert.equal(e.job.url, li); assert.equal(e.job.apply, "easy"); assert.ok(!e.calls.some((u) => u.includes("greenhouse")));
  const m = await go(site, 200, [{ ...G, title: "Chef" }]);
  assert.equal(m.job.url, li); assert.deepEqual(await m.db.getBoards(), []);
  assert.ok(!(await m.again()).some((u) => u.includes("greenhouse")));
});

test("a company whose board tada already reads: still finds the exact posting there", async () => {
  const db = await openDb(`di${n++}`);
  await db.setMeta("settings", DEFAULT_SETTINGS); await db.putProfile(P({ keywords: ["fraud analyst"] }));
  await db.replaceBoards([{ name: "N26", kind: "greenhouse", slug: "n26x", enabled: true }]);
  const old = { ...G, updated_at: "2026-10-01T00:00:00Z" };   // older than the run looks back, so the board search alone skips it
  const { http, fetchImpl } = fakeHttp([["seeMoreJobPostings", [[200, card(1, "Senior Fraud Analyst", "N26 GmbH")]]], ["jobPosting/1", [[200, site]]], ["boards/n26x/", [[200, JSON.stringify({ jobs: [old] })]]]]);
  const deps = { sources: { linkedin, boards }, http, now: () => NOW, clock: () => NOW };
  await startRun(db, deps, {}); while (!(await tick(db, deps, 20000)).done);
  assert.equal((await db.allJobs())[0].url, gh);
  assert.ok(!fetchImpl.calls.some((c) => c.url.includes("ashbyhq")), "no guessing when the board is known");
});
