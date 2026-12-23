import { test } from "node:test";
import assert from "node:assert/strict";
import { jobKey, upsert } from "../extension/src/core/dedupe.js";

const scored = (total = 5) => ({ total, breakdown: [], hardFail: [], analysis: { workMode: "unclear", sponsorship: "not_mentioned" } });
const L = (source, sourceId, o = {}) => ({ source, sourceId, title: "Senior Fraud Analyst", company: "N26 GmbH", location: "Berlin, Germany", url: "u" + sourceId, postedDate: "2026-12-20", ...o });

test("key ignores (m/f/d) and GmbH", () => {
  assert.equal(jobKey("N26 GmbH", "Senior Fraud Analyst (m/f/d)", "Berlin, Germany"), jobKey("n26", "senior fraud analyst", "Munich, Germany"));
});
test("two sources one job", () => {
  const a = upsert(null, L("linkedin", "1"), scored(5), "P1", "t1");
  const b = upsert(a.job, L("greenhouse", "9"), scored(7), "P1", "t2");
  assert.equal(a.isNew, true); assert.equal(b.isNew, false);
  assert.deepEqual(b.job.listingIds, ["linkedin:1", "greenhouse:9"]);
  assert.equal(b.job.score, 7); assert.equal(b.job.lastSeen, "t2"); assert.equal(b.job.firstSeen, "t1");
});
test("rerun keeps status and notes", () => {
  const a = upsert(null, L("linkedin", "1"), scored(), "P1", "t1").job;
  a.status = "applied"; a.statusAt = "x"; a.notes = "sent CV"; a.notesAt = "y";
  const b = upsert(a, L("linkedin", "1"), scored(2), "P1", "t2").job;
  assert.deepEqual([b.status, b.statusAt, b.notes, b.notesAt, b.listingIds.length], ["applied", "x", "sent CV", "y", 1]);
});
test("same title different country is a different job", () => {
  assert.notEqual(jobKey("N26", "Analyst", "Berlin, Germany"), jobKey("N26", "Analyst", "Madrid, Spain"));
});
test("profile ids accumulate", () => {
  const a = upsert(null, L("linkedin", "1"), scored(), "P1", "t1").job;
  assert.deepEqual(upsert(a, L("linkedin", "1"), scored(), "P2", "t2").job.profileIds, ["P1", "P2"]);
});
