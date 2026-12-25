import { test } from "node:test";
import assert from "node:assert/strict";
import { countriesOf, filterJobs, savedView, toCsv, SAVED_VIEWS } from "../extension/src/ui/viewmodel.js";

const J = (o) => ({ key: o.title, title: "T", company: "C", location: "L", score: 5, status: "new", profileIds: ["p1"], hardFail: [],
  analysis: { workMode: "unclear", sponsorship: "not_mentioned" }, firstSeen: "2026-12-20T00:00:00Z", listingIds: ["linkedin:1"], notes: "", ...o });
const jobs = [
  J({ title: "Fraud Analyst", score: 9, analysis: { workMode: "visa_or_relocation", sponsorship: "confirmed" } }),
  J({ title: "Product Analyst", score: 3, status: "applied", analysis: { workMode: "remote_eligible", sponsorship: "not_mentioned" }, firstSeen: "2026-12-22T00:00:00Z" }),
  J({ title: "Data Analyst", score: 6, hardFail: ["language: German"], profileIds: ["p2"] }),
  J({ title: "Old", score: 8, status: "archived" }),
];

test("default hides archived/skip/hard-fail, sorted by score", () => {
  assert.deepEqual(filterJobs(jobs, {}).map((j) => j.title), ["Fraud Analyst", "Product Analyst"]);
});
test("filters combine", () => {
  assert.deepEqual(filterJobs(jobs, { showFlagged: true, profile: "p2" }).map((j) => j.title), ["Data Analyst"]);
  assert.deepEqual(filterJobs(jobs, { minScore: 5 }).map((j) => j.title), ["Fraud Analyst"]);
  assert.deepEqual(filterJobs(jobs, { text: "product" }).map((j) => j.title), ["Product Analyst"]);
  assert.deepEqual(filterJobs(jobs, { status: "archived" }).map((j) => j.title), ["Old"]);
});
test("saved views", () => {
  assert.ok(SAVED_VIEWS.length >= 6);
  assert.deepEqual(filterJobs(jobs, savedView("Visa or relocation help")).map((j) => j.title), ["Fraud Analyst"]);
  assert.deepEqual(filterJobs(jobs, savedView("Remote eligible")).map((j) => j.title), ["Product Analyst"]);
  assert.deepEqual(filterJobs(jobs, savedView("In progress")).map((j) => j.title), ["Product Analyst"]);
  assert.deepEqual(filterJobs(jobs, { ...savedView("New since last visit"), lastVisit: "2026-12-21T00:00:00Z" }).map((j) => j.title), ["Product Analyst"]);
});
test("csv escapes and neutralises formulas", () => {
  const csv = toCsv([J({ title: '=cmd, "x"', company: "A,B" })]);
  const [head, row] = csv.trim().split("\r\n");
  assert.match(head, /^Score,Status,Title,Company/);
  assert.match(row, /"'=cmd, ""x""","A,B"/);
});

test("follow-up and watchlist views", () => {
  const now = Date.parse("2026-12-22T10:00:00Z");
  const list = [J({ title: "A", company: "Bolt", status: "applied", statusAt: "2026-12-10T00:00:00Z" }), J({ title: "B", company: "Wise", status: "applied", statusAt: "2026-12-21T00:00:00Z" }), J({ title: "C", company: "N26" })];
  assert.deepEqual(filterJobs(list, { ...savedView("Follow up"), followUpDays: 7, now }).map((j) => j.title), ["A"]);
  assert.deepEqual(filterJobs(list, { ...savedView("Watchlist"), watchlist: ["N26", "Wise"] }).map((j) => j.title).sort(), ["B", "C"]);
});

test("posted today view", () => {
  const now = Date.parse("2026-12-22T10:00:00Z");
  const list = [J({ title: "A", postedDate: "2026-12-22" }), J({ title: "B", postedDate: "2026-12-21" }), J({ title: "C", postedDate: "2026-12-19" }), J({ title: "D", postedDate: "", firstSeen: "2026-12-22T02:00:00Z" })];
  assert.deepEqual(filterJobs(list, { ...savedView("Posted since yesterday"), now }).map((j) => j.title).sort(), ["A", "B", "D"]);
});

test("country filter: counts, most first, unknown last", () => {
  const l = [J({ location: "Remote" }), J({ location: "Berlin" }), J({ location: "London, UK" }), J({ location: "Munich, Germany" })];
  assert.deepEqual(countriesOf(l), [["Germany", 2], ["United Kingdom", 1], ["none", 1]]);
  assert.equal(filterJobs(l, { country: "Germany" }).length, 2); assert.equal(filterJobs(l, { country: "none" }).length, 1);
});
