import { test } from "node:test";
import assert from "node:assert/strict";
import { payCheck, needsVisa, visaSignal, salaryRange } from "../extension/src/core/visa.js";
import { buildIndex } from "../extension/src/core/sponsors.js";
import { DEFAULT_WEIGHTS as W } from "../extension/src/core/defaults.js";

const NOW = Date.parse("2026-12-23T12:00:00Z"), IN = { country: "India" };
const J = (title, location, text, currency, o = {}) => ({ title, location, company: "Wise", analysis: { salary: text ? { text, currency, min: 1 } : null, sponsorship: "not_mentioned", ...o } });
const pay = (j, o = {}) => payCheck(j, { home: IN, now: NOW, ...o });

test("salary ranges: yearly amounts only, k on either side", () => {
  assert.deepEqual(salaryRange("£70k–£85k"), [70000, 85000]);
  assert.deepEqual(salaryRange("£70-85k"), [70000, 85000]);
  assert.deepEqual(salaryRange("€55.000 - €65.000"), [55000, 65000]);
  assert.deepEqual(salaryRange("£40,000 to £45,000"), [40000, 45000]);
  assert.equal(salaryRange("€4,500 - €5,500"), null, "could be monthly");
  assert.equal(salaryRange("£400 - £500"), null, "a day rate");
  assert.equal(salaryRange("$10-20"), null);
});

test("UK: the higher of the general limit and the job's going rate", () => {
  assert.equal(pay(J("Senior Product Analyst", "London, UK", "£55k-£65k", "GBP")).verdict, "clears");
  const low = pay(J("Product Analyst", "London", "£34,000 - £39,000", "GBP"));
  assert.equal(low.verdict, "reduced"); assert.equal(low.need, 41700); assert.match(low.text, /under 26/);
  assert.equal(pay(J("Product Analyst", "London", "£25,000 - £30,000", "GBP")).verdict, "below");
  const dev = pay(J("Software Engineer", "London", "£45k-£50k", "GBP"));
  assert.equal(dev.need, 54700); assert.notEqual(dev.verdict, "clears");
  const part = pay(J("Software Engineer", "London", "£50k-£60k", "GBP"));
  assert.equal(part.verdict, "partly"); assert.match(part.text, /£54,700/);
  assert.equal(pay(J("Product Analyst", "London", "£34,000 - £39,000", "GBP"), { age: "under26" }).verdict, "clears");
});

test("UK data analysts: temporary list and no family, and no cheaper route", () => {
  const r = pay(J("Senior Data Analyst", "Manchester, United Kingdom", "£35k-£40k", "GBP"), { age: "under26" });
  assert.equal(r.verdict, "below");
  assert.match(r.notes.join(" "), /31 July 2028/); assert.match(r.notes.join(" "), /partner or children/);
  assert.equal(pay(J("Data Analyst", "London", null)).notes.length, 1);
  assert.equal(pay(J("Data Analyst Manager", "London", null)).notes.length, 0, "only the plain job");
});

test("Germany and the Netherlands use the limits in force when a visa would be decided", () => {
  const de = pay(J("Product Analyst", "Berlin, Germany", "€51k-€52k", "EUR"));
  assert.equal(de.need, 53100, "2027 limit, a hire started now is decided next year"); assert.equal(de.verdict, "reduced");
  assert.equal(pay(J("Product Analyst", "Berlin, Germany", "€51k-€52k", "EUR"), { now: Date.parse("2026-06-01") }).need, 50700);
  const lowDe = pay(J("Product Analyst", "Berlin", "€40k-€45k", "EUR"));
  assert.equal(lowDe.verdict, "below"); assert.match(lowDe.text, /ordinary skilled worker/i);
  const nl = pay(J("Data Engineer", "Amsterdam, Netherlands", "€60k-€70k", "EUR"));
  assert.equal(nl.need, 74016); assert.equal(nl.verdict, "reduced");
  assert.equal(pay(J("Data Engineer", "Amsterdam", "€60k-€70k", "EUR"), { age: "26to29" }).verdict, "clears");
  assert.equal(pay(J("Data Engineer", "Amsterdam", "€60k-€70k", "EUR"), { age: "30plus" }).verdict, "below");
});

test("no salary, wrong currency, other countries", () => {
  const u = pay(J("Product Analyst", "London", null));
  assert.equal(u.verdict, "unstated"); assert.match(u.text, /£41,700/);
  assert.equal(pay(J("Product Analyst", "London", "$100k-$120k", "USD")).verdict, "unstated");
  assert.equal(pay(J("Product Analyst", "Paris, France", "€60k-€70k", "EUR")), null);
  assert.equal(pay(J("Product Analyst", "Bengaluru, India", null)), null);
  assert.equal(pay({ ...J("Product Analyst", "Remote, Germany", null), analysis: { workMode: "remote_eligible" } }), null, "remote from home needs no visa");
});

test("who needs a visa", () => {
  assert.equal(needsVisa("India", "Germany"), true);
  assert.equal(needsVisa("Poland", "Germany"), false); assert.equal(needsVisa("Poland", "United Kingdom"), true);
  assert.equal(needsVisa("Ireland", "United Kingdom"), false); assert.equal(needsVisa("Switzerland", "Netherlands"), false);
  assert.equal(needsVisa("Germany", "Germany"), false); assert.equal(needsVisa("", "Germany"), false);
});

test("one combined signal: sponsor and pay", () => {
  const uk = { uk: buildIndex(["Wise"]) };
  const s = (j, o = {}) => visaSignal(j, { sponsors: uk, home: IN, now: NOW, ...o }, W);
  const both = s(J("Product Analyst", "London", "£55k-£65k", "GBP"));
  assert.equal(both.points, W.licensedSponsor + W.visaPayClears); assert.equal(both.visa, "likely"); assert.equal(both.source, "register");
  const low = s(J("Product Analyst", "London", "£25k-£30k", "GBP"));
  assert.equal(low.points, W.licensedSponsor + W.visaPayBelow); assert.equal(low.visa, "low");
  assert.equal(s(J("Product Analyst", "London", null)).visa, "sponsor");
  const de = s(J("Product Analyst", "Berlin", "€40k-€45k", "EUR"));
  assert.ok(!de, "Germany below the Blue Card limit isn't a dead end, so no points either way");
  assert.equal(s(J("Product Analyst", "Berlin", "€60k-€70k", "EUR")).visa, "pay");
  const no = s(J("Product Analyst", "London", "£55k-£65k", "GBP", { sponsorship: "refused" }));
  assert.equal(no.visa, "refused"); assert.equal(no.points, 0, "a sponsor that says no for this role earns nothing");
  assert.equal(s(J("Product Analyst", "Paris", null)), null);
});
