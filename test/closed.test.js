import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../extension/src/store/db.js";
import { startRun, tick } from "../extension/src/run/orchestrator.js";
import { DEFAULT_SETTINGS } from "../extension/src/core/defaults.js";
import { isClosed, linkedinChecks } from "../extension/src/core/closed.js";
import { linkedin } from "../extension/src/sources/linkedin.js";
import { boards } from "../extension/src/sources/boards.js";
import { filterJobs, savedView } from "../extension/src/ui/viewmodel.js";
import { buildDigest } from "../extension/src/sync/telegram.js";
import { followUpDue } from "../extension/src/core/personal.js";
import { P, fakeHttp } from "./helpers.js";

const NOW = Date.parse("2026-12-22T14:30:00Z"), DAY = 864e5, iso = (t) => new Date(t).toISOString();
const G = (id, title = "Senior Fraud Analyst") => ({ id, title, location: { name: "Berlin, Germany" }, absolute_url: `https://x/${id}`, updated_at: "2026-12-21T10:00:00Z", content: "SQL" });
let n = 0;
async function setup() {
  const db = await openDb(`cl${n++}`);
  await db.setMeta("settings", DEFAULT_SETTINGS);
  await db.putProfile(P({ keywords: ["fraud analyst"] }));
  await db.replaceBoards([{ name: "N26", kind: "greenhouse", slug: "n26", enabled: true }]);
  return db;
}
async function run(db, status, body, t = NOW) {
  const { http } = fakeHttp([["greenhouse", [[status, typeof body === "string" ? body : JSON.stringify(body)]]]]);
  const deps = { sources: { boards }, http, now: () => t, clock: () => t };
  const id = await startRun(db, deps, {});
  while (!(await tick(db, deps, 20000)).done);
  return db.getRun(id);
}
const role = async (db, id) => (await db.allJobs()).find((j) => j.listingIds.includes(`greenhouse:${id}`));

test("a role gone from the company's own board is closed, and reopens if it comes back", async () => {
  const db = await setup();
  await run(db, 200, { jobs: [G(1), G(2, "Fraud Analyst Payments")] });
  const r = await run(db, 200, { jobs: [G(2, "Fraud Analyst Payments")] }, NOW + DAY);
  assert.equal((await role(db, 1)).closedAt, iso(NOW + DAY));
  assert.equal((await role(db, 2)).closedAt ?? null, null);
  assert.equal(r.summary.closed, 1);
  await run(db, 200, { jobs: [G(1), G(2, "Fraud Analyst Payments")] }, NOW + 2 * DAY);
  assert.equal((await role(db, 1)).closedAt, null);
});

test("an error or an empty answer from the board closes nothing", async () => {
  const db = await setup();
  await run(db, 200, { jobs: [G(1)] });
  await run(db, 500, "", NOW + DAY);
  await run(db, 200, { jobs: [] }, NOW + 2 * DAY);
  assert.equal((await role(db, 1)).closedAt ?? null, null);
});

test("older than the run's window but still on the board: stays open", async () => {
  const db = await setup();
  await run(db, 200, { jobs: [G(1)] });
  await run(db, 200, { jobs: [G(1)] }, NOW + 20 * DAY);
  assert.equal((await role(db, 1)).closedAt ?? null, null);
});

test("the employer's board outranks LinkedIn; other job sites are never proof", () => {
  const g = (gone) => ({ source: "greenhouse", goneAt: gone ? "x" : undefined }), l = (gone) => ({ source: "linkedin", goneAt: gone ? "x" : undefined });
  assert.equal(isClosed([g(true), l(false)]), true);
  assert.equal(isClosed([g(false), l(true)]), false);
  assert.equal(isClosed([g(true), g(false)]), false, "one of two openings is still up");
  assert.equal(isClosed([l(true)]), true);
  assert.equal(isClosed([l(true), { source: "remotive" }]), false);
  assert.equal(isClosed([{ source: "remotive" }]), false);
  assert.equal(isClosed([]), false);
});

test("LinkedIn: 404 or its closed marker means gone; errors and the words in a job ad don't", async () => {
  const it = { kind: "check", params: { sourceId: "7" } };
  const go = async (status, body) => { const { http } = fakeHttp([["jobPosting/7", [[status, body]]]]); return (await linkedin.run(it, http, { now: NOW, since: NOW })).check; };
  assert.deepEqual(await go(404, ""), { id: "linkedin:7", gone: true });
  assert.deepEqual(await go(200, '<figure class="closed-job"><figcaption class="closed-job__flavor--closed">No longer accepting applications</figcaption></figure>'), { id: "linkedin:7", gone: true });
  assert.deepEqual(await go(200, '<div class="show-more-less-html__markup">Late CVs: we are no longer accepting applications by email.</div>'), { id: "linkedin:7", gone: false });
  assert.equal(await go(999, "blocked"), null);
  assert.equal(await go(200, ""), null, "blank page proves nothing");
});

test("LinkedIn checks: only live roles worth it, shortlisted first, capped, rested between checks", () => {
  const old = iso(NOW - 5 * DAY);
  const J = (k, o = {}) => ({ key: k, status: "new", score: 6, listingIds: [`linkedin:${k}`], ...o });
  const jobs = [J("a"), J("b", { status: "shortlisted", score: 1 }), J("c", { score: 2 }), J("d", { status: "skip" }), J("e", { closedAt: old }), J("f", { listingIds: ["linkedin:f", "greenhouse:9"] }), J("g")];
  const listings = new Map(jobs.map((j) => [`linkedin:${j.key}`, { id: `linkedin:${j.key}`, sourceId: j.key, lastSeen: old }]));
  listings.get("linkedin:g").checkedAt = iso(NOW - DAY);
  assert.deepEqual(linkedinChecks(jobs, listings, NOW), ["b", "a"]);
  const many = Array.from({ length: 50 }, (_, i) => J(`m${i}`));
  assert.equal(linkedinChecks(many, new Map(many.map((j) => [`linkedin:${j.key}`, { sourceId: j.key, lastSeen: old }])), NOW).length, 20);
});

test("closed roles leave the to-do views but never hide something you're working on", () => {
  const J = (key, status, closedAt) => ({ key, status, closedAt, score: 9, title: key, company: "X", breakdown: [], firstSeen: iso(NOW), url: "u" });
  const jobs = [J("open", "new"), J("gone", "new", "x"), J("star", "shortlisted", "x"), J("app", "applied", "x")];
  const v = (name) => filterJobs(jobs, savedView(name)).map((j) => j.key).sort();
  assert.deepEqual(v("Best matches"), ["app", "open", "star"]);
  assert.deepEqual(v("Everything"), ["app", "gone", "open", "star"]);
  assert.deepEqual(filterJobs(jobs, { closed: true }).map((j) => j.key).sort(), ["app", "gone", "star"]);
  const text = buildDigest(jobs, { since: iso(NOW - DAY), now: NOW });
  assert.ok(!text.includes("gone"));
});

test("a company with two boards under one name: neither board closes the other's roles", async () => {
  const db = await setup();
  await run(db, 200, { jobs: [G(1)] });
  await db.replaceBoards([{ name: "N26", kind: "greenhouse", slug: "n26", enabled: true }, { name: "N26", kind: "greenhouse", slug: "n26eu", enabled: true }]);
  await run(db, 200, { jobs: [G(2)] }, NOW + DAY);
  assert.equal((await role(db, 1)).closedAt ?? null, null);
});
