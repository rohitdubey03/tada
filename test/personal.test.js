import { test } from "node:test";
import assert from "node:assert/strict";
import { outcomeOf, historyStats, personalSignals, applyPersonal, isWatched, followUpDue } from "../extension/src/core/personal.js";
import { DEFAULT_WEIGHTS as W } from "../extension/src/core/defaults.js";

test("tracker outcomes", () => {
  for (const s of ["Interview", "Assessment sent", "HR round", "Recruiter replied", "Offer", "Moved to next round", "Phone screen"]) assert.equal(outcomeOf(s), "positive", s);
  for (const s of ["Rejected", "Declined", "Not selected", "Unsuccessful"]) assert.equal(outcomeOf(s), "negative", s);
  for (const s of ["Applied", "", undefined, "Waiting"]) assert.equal(outcomeOf(s), "pending", String(s));
});

const apps = [
  ...Array.from({ length: 20 }, (_, i) => ({ company: `Co${i}`, role: "Senior Product Analyst", outcome: i < 4 ? "positive" : "negative" })),
  ...Array.from({ length: 40 }, (_, i) => ({ company: `Ae${i}`, role: "Analytics Engineer", outcome: "negative" })),
  ...Array.from({ length: 40 }, (_, i) => ({ company: `Da${i}`, role: "Data Analyst", outcome: i < 2 ? "positive" : "pending" })),
  { company: "Bolt", role: "Fraud Analyst", outcome: "positive" },
  { company: "Acme GmbH", role: "Data Analyst", outcome: "negative" }, { company: "Acme", role: "BI Analyst", outcome: "negative" }, { company: "ACME", role: "Product Analyst", outcome: "pending" },
];
const profile = { keywords: ["product analyst", "analytics engineer", "data analyst", "fraud analyst"], excludeTitle: [] };

test("history stats: overall rate, per company, per keyword", () => {
  const s = historyStats(apps, profile);
  assert.equal(s.total, 104); assert.equal(s.positives, 7);
  assert.deepEqual(s.companies.get("bolt"), { apps: 1, pos: 1 });
  assert.deepEqual(s.companies.get("acme"), { apps: 3, pos: 0 });
  assert.equal(s.keywords.find((k) => k.kw === "product analyst").apps, 21);
  assert.equal(s.keywords.find((k) => k.kw === "analytics engineer").pos, 0);
});

test("personal signals: replied company, cold company, strong and dead title types, watchlist", () => {
  const s = historyStats(apps, profile);
  const sig = (company, title, watch = []) => personalSignals({ company, title }, { stats: s, watchlist: watch, profile }, W).map((x) => `${x.points}|${x.signal}`);
  assert.ok(sig("Bolt", "Senior Data Analyst")[0].startsWith("2|replied or interviewed you before"));
  assert.ok(sig("Acme", "Senior Data Analyst").some((x) => x.startsWith("-1|applied 3 times before")));
  assert.ok(sig("Nova", "Product Analyst").some((x) => x.startsWith("1|titles like this got a reply")));
  assert.ok(sig("Nova", "Analytics Engineer II").some((x) => x.startsWith("-1|titles like this got no reply")));
  assert.deepEqual(sig("Nova", "Data Analyst"), []);
  assert.ok(sig("Wise", "Data Analyst", ["Wise"]).some((x) => x.startsWith("2|on your watchlist")));
});

test("applyPersonal replaces old personal lines and keeps the total right", () => {
  const s = historyStats(apps, profile);
  const job = { company: "Bolt", title: "Fraud Analyst", score: 6, breakdown: [{ signal: "title matches a keyword", points: 3 }, { signal: "old", points: 5, personal: true }] };
  const j = applyPersonal(job, { stats: s, watchlist: [], profile }, W);
  assert.equal(j.breakdown.filter((b) => b.personal).length, 1);
  assert.equal(j.score, 6 - 5 + 2);
  assert.equal(applyPersonal(j, { stats: historyStats([], profile), watchlist: [], profile }, W).score, 1);
});

test("watchlist matches company names loosely", () => {
  assert.equal(isWatched({ company: "Bolt Technology OÜ" }, ["bolt technology"]), true);
  assert.equal(isWatched({ company: "Boltz" }, ["Bolt"]), false);
});

test("follow-up due after N days at applied, reset by marking followed up", () => {
  const now = Date.parse("2026-12-22T10:00:00Z");
  const j = (o) => ({ status: "applied", statusAt: "2026-12-12T10:00:00Z", ...o });
  assert.equal(followUpDue(j(), now, 7), 10);
  assert.equal(followUpDue(j({ statusAt: "2026-12-18T10:00:00Z" }), now, 7), null);
  assert.equal(followUpDue(j({ followedUpAt: "2026-12-20T10:00:00Z" }), now, 7), null);
  assert.equal(followUpDue(j({ followedUpAt: "2026-12-13T10:00:00Z" }), now, 7), 9);
  assert.equal(followUpDue(j({ status: "interview" }), now, 7), null);
  assert.equal(followUpDue(j(), now, 0), null);
});

test("rescorePersonal updates saved roles when the watchlist changes", async () => {
  await import("fake-indexeddb/auto");
  const { openDb } = await import("../extension/src/store/db.js");
  const { rescorePersonal } = await import("../extension/src/run/rescore.js");
  const d = await openDb("rescore1");
  await d.putProfile({ id: "p", name: "P", keywords: ["fraud analyst"], locations: ["x"] });
  await d.putJob({ key: "k", company: "Bolt", title: "Fraud Analyst", score: 3, breakdown: [{ signal: "title matches a keyword", points: 3 }], profileIds: ["p"] });
  await d.setMeta("settings", { watchlist: ["Bolt"] });
  await rescorePersonal(d);
  assert.equal((await d.getJob("k")).score, 5);
  await d.setMeta("settings", { watchlist: [] });
  await rescorePersonal(d);
  assert.equal((await d.getJob("k")).score, 3);
});
