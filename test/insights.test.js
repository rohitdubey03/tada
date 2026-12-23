import { test } from "node:test";
import assert from "node:assert/strict";
import { autopsy, companyReplyTimes, skillGaps, withHistory } from "../extension/src/core/insights.js";

const profile = { keywords: ["product analyst", "data analyst"], excludeTitle: [] };
const now = Date.parse("2026-12-22T00:00:00Z");
const day = (d) => new Date(now - d * 86400000).toISOString();

test("status history is kept on every change", () => {
  let j = { status: "new", statusAt: day(10) };
  j = withHistory(j, "applied", day(9)); j = withHistory(j, "interview", day(4));
  assert.deepEqual(j.history.map((h) => h.status), ["applied", "interview"]);
  assert.equal(j.status, "interview");
});

test("autopsy groups tracker and tada applications, with sample sizes", () => {
  const applied = [...Array.from({ length: 20 }, (_, i) => ({ company: `C${i}`, role: "Product Analyst", outcome: i < 6 ? "positive" : "negative" })),
    ...Array.from({ length: 30 }, (_, i) => ({ company: `D${i}`, role: "Data Analyst", outcome: "negative" }))];
  const jobs = [
    { key: "a", company: "Bolt", title: "Senior Data Analyst", location: "Tallinn, Estonia", status: "interview", postedDate: "2026-12-10", listingIds: ["linkedin:1"], history: [{ status: "applied", at: "2026-12-10T10:00:00Z" }, { status: "interview", at: "2026-12-15T10:00:00Z" }] },
    { key: "b", company: "Wise", title: "Product Analyst", location: "London", status: "applied", postedDate: "2026-12-01", listingIds: ["greenhouse:2"], history: [{ status: "applied", at: "2026-12-09T10:00:00Z" }] },
    { key: "c", company: "N26", title: "Product Analyst", status: "new", listingIds: ["linkedin:3"] },
  ];
  const a = autopsy(applied, jobs, profile);
  assert.equal(a.total, 52); assert.equal(a.positives, 7);
  const pa = a.byTitle.find((g) => g.key === "product analyst");
  assert.deepEqual([pa.n, pa.pos], [21, 6]); assert.equal(pa.enough, true);
  assert.deepEqual([a.byTitle.find((g) => g.key === "data analyst").n, a.byTitle.find((g) => g.key === "data analyst").enough], [31, true]);
  assert.deepEqual(a.bySource.map((g) => [g.key, g.n, g.pos]).sort(), [["Greenhouse", 1, 0], ["LinkedIn", 1, 1]]);
  assert.deepEqual(a.bySpeed.find((g) => g.key === "Same day").n, 1);
  assert.equal(a.bySpeed.find((g) => g.key === "Over a week").n, 1);
  assert.equal(a.byCountry.find((g) => g.key === "Estonia").pos, 1);
  assert.match(a.advice[0], /product analyst/i);
});

test("company reply times from status history", () => {
  const jobs = [
    { company: "Bolt", status: "interview", history: [{ status: "applied", at: day(20) }, { status: "assessment", at: day(16) }] },
    { company: "Bolt", status: "rejected", history: [{ status: "applied", at: day(30) }, { status: "rejected", at: day(28) }] },
    { company: "Acme", status: "applied", history: [{ status: "applied", at: day(40) }] },
    { company: "Nova", status: "applied", history: [{ status: "applied", at: day(5) }] },
  ];
  const r = companyReplyTimes(jobs, now);
  assert.deepEqual(r.replied.map((x) => [x.company, x.medianDays, x.n]), [["Bolt", 3, 2]]);
  assert.deepEqual(r.silent.map((x) => [x.company, x.days]), [["Acme", 40]]);
});

test("skill gaps across current matches", () => {
  const jobs = [
    { status: "new", score: 6, analysis: { skills: ["SQL", "dbt", "Python"] } },
    { status: "shortlisted", score: 7, analysis: { skills: ["SQL", "dbt", "Looker"] } },
    { status: "skip", score: 7, analysis: { skills: ["Rust"] } },
    { status: "new", score: 5, analysis: { skills: ["SQL", "Airflow"] } },
    { status: "new", score: 2, analysis: { skills: ["Kafka"] } },
  ];
  const g = skillGaps(jobs, ["SQL", "Python"], { minScore: 3 });
  assert.equal(g.roles, 3);
  assert.deepEqual(g.missing.map((x) => [x.skill, x.count, x.pct]), [["dbt", 2, 67], ["Airflow", 1, 33], ["Looker", 1, 33]]);
  assert.deepEqual(g.have.map((x) => x.skill), ["SQL", "Python"]);
});
