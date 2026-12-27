import { test } from "node:test";
import assert from "node:assert/strict";
import { undecided, canDecide, decide, snapshot, restore, steady, samePage } from "../extension/src/core/triage.js";

test("only untouched or opened roles wait for a decision", () => {
  assert.ok(undecided({ status: "new" }) && undecided({ status: "clicked" }));
  assert.ok(!undecided({ status: "shortlisted" }) && !undecided({ status: "applied" }));
});
test("a quick decision never touches a role you already applied to", () => {
  assert.equal(decide({ status: "applied" }, "shortlisted", "T"), null);
  assert.equal(decide({ status: "interview" }, "skip", "T"), null);
  assert.equal(decide(null, "skip", "T"), null);
  assert.equal(decide({ status: "shortlisted" }, "shortlisted", "T"), null);
  const j = decide({ key: "a", status: "clicked", history: [] }, "shortlisted", "T");
  assert.deepEqual([j.status, j.statusAt, j.history], ["shortlisted", "T", [{ status: "shortlisted", at: "T" }]]);
  assert.ok(canDecide({ status: "skip" }) && canDecide({ status: "shortlisted" }) && !canDecide({ status: "offer" }));
});
test("undo puts the status back and keeps everything else that changed since", () => {
  const before = { key: "a", status: "clicked", statusAt: "T0", history: [], score: 5 }, was = snapshot(before);
  const after = { ...decide(before, "skip", "T1"), score: 7, notes: "hi" };
  assert.deepEqual(restore(after, was, "skip"), { key: "a", status: "clicked", statusAt: "T0", history: [], appliedAuto: false, score: 7, notes: "hi" });
  assert.equal(restore({ ...after, status: "applied" }, was, "skip"), null);   // moved on since: nothing to undo
});
test("the list holds still while you go through it", () => {
  const j = (...k) => k.map((key) => ({ key })), keys = (l) => l.map((x) => x.key).join("");
  assert.equal(keys(steady(j("c", "a", "b"), ["a", "b", "c"])), "abc");
  assert.equal(keys(steady(j("n", "c", "a"), ["a", "b", "c"])), "acn");   // b is gone, n is new and waits at the end
  assert.equal(keys(steady(j("b", "a"), null)), "ba");
});
test("a job page is matched on its address, not on tracking bits", () => {
  assert.ok(samePage("https://jobs.lever.co/a/1/apply?src=x", "https://jobs.lever.co/a/1"));
  assert.ok(samePage("https://www.linkedin.com/jobs/view/123/?trk=1#x", "https://www.linkedin.com/jobs/view/123"));
  assert.ok(!samePage("https://x.com/careers?id=1", "https://x.com/careers?id=2"));   // the id is in the query
  assert.ok(samePage("https://x.com/careers?id=1&utm_source=a", "https://x.com/careers?id=1"));
  assert.ok(!samePage("chrome://newtab", "https://x.com"));
});
