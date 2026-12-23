import { test } from "node:test";
import assert from "node:assert/strict";
import { bestRoute } from "../extension/src/core/insights.js";

const NOW = Date.parse("2026-12-22T00:00:00Z"), day = (d) => new Date(NOW - d * 864e5).toISOString(), home = { country: "India" };
let n = 0;
const app = (location, status, ago = 40, o = {}) => ({ key: `r${n++}`, title: "Analyst", company: "C", location, status, statusAt: day(ago), score: 6, analysis: {}, history: [{ status: "applied", at: day(ago) }], ...o });
const many = (k, f) => Array.from({ length: k }, f);

test("a clear winner is named, with the open roles waiting there", () => {
  const jobs = [...many(20, (_, i) => app("Berlin, Germany", i < 8 ? "interview" : "rejected")), ...many(25, (_, i) => app("London, UK", i < 2 ? "interview" : "applied")),
    ...many(3, () => ({ key: `o${n++}`, title: "A", location: "Munich, Germany", status: "new", score: 7 })), { key: "z", location: "Berlin", status: "new", score: 7, closedAt: "x" }];
  const r = bestRoute([], jobs, home, NOW);
  assert.equal(r.state, "winner"); assert.equal(r.best.key, "Germany"); assert.equal(r.best.open, 3);
  assert.match(r.text, /Germany/); assert.match(r.text, /5 times/);
});

test("too little data says how much more is needed; close results say so", () => {
  const few = bestRoute([], many(6, () => app("Berlin, Germany", "applied")), home, NOW);
  assert.equal(few.state, "early"); assert.equal(few.need, 24);
  const oneRoute = bestRoute([], many(40, () => app("Berlin, Germany", "applied")), home, NOW);
  assert.equal(oneRoute.state, "one");
  const close = bestRoute([], [...many(20, (_, i) => app("Berlin, Germany", i < 4 ? "interview" : "applied")), ...many(20, (_, i) => app("London", i < 3 ? "interview" : "applied"))], home, NOW);
  assert.equal(close.state, "close");
});

test("fresh applications don't count as silence; remote and home are their own routes", () => {
  const r = bestRoute([], [...many(15, () => app("Berlin, Germany", "applied", 3)), ...many(12, (_, i) => app("Remote", i < 4 ? "interview" : "rejected", 40, { analysis: { workMode: "remote_eligible" } })), ...many(12, () => app("Pune, India", "rejected"))], home, NOW);
  assert.equal(r.waiting, 15);
  assert.deepEqual(r.routes.map((x) => [x.key, x.n]).sort(), [["India", 12], ["Remote", 12]]);
});

test("tracker rows with a location count too", () => {
  const applied = many(18, (_, i) => ({ company: "C" + i, role: "Analyst", outcome: i < 6 ? "positive" : "negative", location: "Dublin, Ireland" }));
  const r = bestRoute([...applied, { company: "X", role: "Y", outcome: "pending" }], many(15, () => app("London", "rejected")), home, NOW);
  assert.equal(r.best.key, "Ireland"); assert.equal(r.state, "winner");
  assert.equal(r.unplaced, 1);
});

test("no replies anywhere is not a winner", () => {
  const r = bestRoute([], [...many(20, () => app("Berlin, Germany", "rejected")), ...many(20, () => app("London", "rejected"))], home, NOW);
  assert.equal(r.state, "none");
});

test("the open-roles button shows only roles you haven't applied to", async () => {
  const { filterJobs } = await import("../extension/src/ui/viewmodel.js");
  const jobs = [app("Berlin, Germany", "applied"), { key: "new", status: "new", score: 6, location: "Berlin, Germany" }, { key: "uk", status: "new", score: 6, location: "London" }];
  assert.deepEqual(filterJobs(jobs, { open: true, country: "Germany", minScore: 5 }).map((j) => j.key), ["new"]);
});
