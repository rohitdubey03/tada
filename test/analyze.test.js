import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze } from "../extension/src/core/analyze.js";

const a = (t, loc = "X", b = []) => analyze(t, loc, b);

test("N26 relocation confirmed", () => {
  const r = a("A relocation package with visa support for those who need it.", "Berlin");
  assert.equal(r.workMode, "visa_or_relocation"); assert.equal(r.sponsorship, "confirmed");
  assert.match(r.evidence.sponsorship, /relocation package/);
});
test("relocation in title", () => assert.equal(a("Senior Product Analyst (Relocation to Bangkok, Thailand)").workMode, "visa_or_relocation"));
test("Wise refused", () => {
  const r = a("Wise does not provide visa sponsorship for this role. Applicants must have the right to work in the UK.", "London");
  assert.equal(r.sponsorship, "refused"); assert.notEqual(r.workMode, "visa_or_relocation"); assert.match(r.evidence.sponsorship, /right to work|sponsorship/);
});
test("not mentioned", () => assert.equal(a("Join our team.").sponsorship, "not_mentioned"));
test("German not required", () => assert.deepEqual(a("English C1 or above. German is not required.").languages, []));
test("Spanish required", () => assert.deepEqual(a("Fluent in Spanish and English.").languages, ["Spanish"]));
test("years and EUR salary", () => {
  const r = a("4+ years of experience. Salary €51.000- €58.000 gross");
  assert.equal(r.years, 4); assert.equal(r.salary.min, 51000); assert.equal(r.salary.currency, "EUR");
});
test("GBP k", () => { const r = a("£60k - £85k"); assert.equal(r.salary.min, 60000); assert.equal(r.salary.currency, "GBP"); });
test("LPA", () => { const r = a("Compensation up to 40-48 LPA"); assert.equal(r.salary.min, 4000000); assert.equal(r.salary.currency, "INR"); });
test("company age ignored for years", () => assert.equal(a("for more than 25 years. You have 3+ years of SQL.").years, 3));
test("boosts in given order", () => assert.deepEqual(a("fraud prevention, relocation support", "B", ["fraud", "relocation", "crypto"]).boosts, ["fraud", "relocation"]));
test("remote India location is eligible for someone in India", () => assert.equal(analyze("", "Remote, India", [], { country: "India" }).workMode, "remote_eligible"));
test("anywhere in the world is eligible", () => assert.equal(a("Fully remote, anywhere in the world.", "Tallinn").workMode, "remote_eligible"));
test("Remote - United States is region limited", () => assert.equal(a("", "Remote - United States").workMode, "remote_region"));
test("Remote Europe is region limited", () => assert.equal(a("We are remote-first.", "Remote, Europe").workMode, "remote_region"));
test("remote EU only text is region limited", () => assert.equal(a("This role is fully remote within the EU only.", "Berlin").workMode, "remote_region"));
test("plain onsite is unclear", () => assert.equal(a("Office in Paris.", "Paris").workMode, "unclear"));
