import { test } from "node:test";
import assert from "node:assert/strict";
import { titleMatch, alreadyApplied } from "../extension/src/core/filters.js";
import { scoreJob } from "../extension/src/core/score.js";
import { analyze } from "../extension/src/core/analyze.js";
import { validateProfile } from "../extension/src/core/profile.js";
import { DEFAULT_WEIGHTS as W } from "../extension/src/core/defaults.js";

const P = (o = {}) => validateProfile({ name: "P", keywords: ["analyst"], locations: ["Germany"], ...o }).profile;

test("exact and partial title", () => {
  const p = P({ keywords: ["product analyst", "fraud analyst"] });
  assert.equal(titleMatch("Senior Product Analyst, Growth", p), "exact");
  assert.equal(titleMatch("Analyst, Fraud Operations", p), "partial");
  assert.equal(titleMatch("Software Engineer", p), null);
});
test("exclude word wins, whole word only", () => {
  assert.equal(titleMatch("Senior Product Analyst Intern", P({ keywords: ["product analyst"], excludeTitle: ["intern"] })), null);
  assert.equal(titleMatch("Product Analyst, International", P({ keywords: ["product analyst"], excludeTitle: ["intern"] })), "exact");
});
test("already applied", () => {
  const ap = [{ company: "bolt", role: "Senior Growth Analyst" }];
  assert.ok(alreadyApplied("Bolt", "Senior Growth Analyst", ap));
  assert.ok(alreadyApplied("Bolt Technology OÜ", "Senior growth analyst ", ap));
  assert.ok(!alreadyApplied("Bolt", "Staff Product Analyst, Rides", ap));
  assert.ok(!alreadyApplied("Wise", "Senior Growth Analyst", ap));
});

const job = (title, description) => ({ title, description });

test("relocation scores high for visa profile, breakdown sums", () => {
  const p = P({ keywords: ["fraud"], workMode: "visa_or_relocation", seniority: "senior_plus", boostWords: ["fraud", "relocation"] });
  const d = "A relocation package with visa support. Fraud.";
  const s = scoreJob(job("Senior Fraud Risk Analyst", d), analyze(d, "Berlin", p.boostWords), p, "exact", W);
  assert.ok(s.total >= 7);
  assert.equal(s.breakdown.reduce((a, b) => a + b.points, 0), s.total);
  assert.deepEqual(s.hardFail, []);
});
test("refused sponsorship negative; hard fail only when flag on", () => {
  const d = "Wise does not provide visa sponsorship for this role.";
  const a = analyze(d, "London");
  const soft = scoreJob(job("Senior Data Analyst", d), a, P({ workMode: "visa_or_relocation" }), "partial", W);
  assert.ok(soft.total < 0); assert.deepEqual(soft.hardFail, []);
  const hard = scoreJob(job("Senior Data Analyst", d), a, P({ workMode: "visa_or_relocation", hardFilters: { noSponsorship: true } }), "partial", W);
  assert.deepEqual(hard.hardFail, ["sponsorship refused"]);
});
test("salary currency mismatch no penalty; below floor flagged", () => {
  const p = P({ salaryFloor: 50000, salaryCurrency: "USD" });
  const eur = scoreJob(job("Analyst", "€51.000- €58.000"), analyze("€51.000- €58.000"), p, "exact", W);
  assert.ok(!eur.breakdown.some((b) => b.signal.includes("salary")));
  const p2 = P({ salaryFloor: 50000, salaryCurrency: "GBP", hardFilters: { belowSalary: true } });
  const low = scoreJob(job("Analyst", "£30k - £35k"), analyze("£30k - £35k"), p2, "exact", W);
  assert.ok(low.breakdown.some((b) => b.signal === "salary below floor")); assert.deepEqual(low.hardFail, ["salary below floor"]);
});
test("language and exclude phrase", () => {
  const d = "Fluent German required. Must hold security clearance.";
  const s = scoreJob(job("Analyst", d), analyze(d), P({ excludeRequirements: ["security clearance"], hardFilters: { language: true } }), "exact", W);
  assert.ok(s.breakdown.some((b) => b.signal === "German required"));
  assert.ok(s.breakdown.some((b) => b.signal === "requires: security clearance"));
  assert.deepEqual(s.hardFail, ["language: German"]); assert.ok(s.total < 0);
});
test("remote limited to other regions penalised unless accepted", () => {
  const a = analyze("", "Remote - United States");
  const s = scoreJob(job("Analyst", ""), a, P({ workMode: "remote" }), "exact", W);
  assert.ok(s.breakdown.some((b) => b.signal === "remote, limited to other regions" && b.points === -2));
  const ok = scoreJob(job("Analyst", ""), a, P({ workMode: "remote", acceptRegionRemote: true }), "exact", W);
  assert.ok(ok.breakdown.some((b) => b.signal === "remote" && b.points === 3));
});
