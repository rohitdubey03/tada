import { test } from "node:test";
import assert from "node:assert/strict";
import { visaRoles, buildPages, familyOf } from "../site/pages.mjs";
import { collect, stamp } from "../site/build.mjs";
import { buildIndex } from "../extension/src/core/sponsors.js";
import { fakeHttp } from "./helpers.js";

const now = Date.parse("2026-12-23T00:00:00Z");
const idx = { uk: buildIndex(["Monzo Ltd", "WISE PAYMENTS LIMITED", "Bolt Construction Ltd", "Bolt Kitchens Ltd"]), nl: buildIndex(["Adyen N.V."]) };
const L = (o) => ({ title: "Senior Data Scientist", company: "Monzo", location: "London, United Kingdom", url: `https://x.com/${Math.random()}`, postedDate: "2026-12-20", description: "Salary £80,000 - £95,000 a year", ...o });

test("only roles with evidence get in, in the right group", () => {
  const g = (o) => visaRoles([L(o)], idx, now)[0]?.group;
  assert.equal(g({}), "clears");
  assert.equal(g({ description: "" }), "unstated");
  assert.equal(g({ company: "Wise" }), "check", "a name match is never shown as a confirmed sponsor");
  assert.equal(g({ company: "Bolt" }), undefined, "several firms could match");
  assert.equal(g({ company: "Nobody" }), undefined);
  assert.equal(g({ description: "Salary £30,000 - £35,000 a year" }), undefined, "pay too low");
  assert.equal(g({ description: "£80,000 - £95,000 a year. We are unable to sponsor visas." }), undefined);
  assert.equal(g({ postedDate: "2026-09-01" }), undefined, "old");
  assert.equal(g({ location: "Berlin, Germany", company: "Nobody", description: "€80,000 - €95,000 a year" }), "clears");
  assert.equal(g({ location: "Berlin, Germany", description: "" }), undefined, "no register and no pay is no evidence");
  assert.equal(g({ url: "javascript:alert(1)" }), undefined);
});

test("pages: escaped, thin ones not indexed, sitemap only lists indexed ones", () => {
  const roles = visaRoles([L({}), L({}), L({ title: "Data Scientist <script>x</script>" }), L({ title: "Product Manager" })], idx, now);
  const f = buildPages(roles, { now, base: "https://h.io/t/" });
  const p = f["united-kingdom/data-scientist/index.html"];
  assert.ok(!p.includes("<script>")); assert.ok(!p.includes("noindex"));
  assert.ok(f["united-kingdom/product-manager/index.html"].includes("noindex"));
  assert.ok(f["sitemap.xml"].includes("https://h.io/t/united-kingdom/data-scientist/")); assert.ok(!f["sitemap.xml"].includes("product-manager"));
  assert.ok(buildPages(roles, { now, base: "https://h.io/", sample: true })["index.html"].includes("Sample data"));
});

test("home page lists every role with what the filters need", () => {
  const h = buildPages(visaRoles([L({}), L({ company: "Wise", description: "" })], idx, now), { now })["index.html"];
  assert.match(h, /data-country="united-kingdom" data-type="data-scientist" data-sponsor="yes" data-pay="yes"/);
  assert.match(h, /data-sponsor="check" data-pay="no"/);
  assert.ok(!h.includes('value="germany"'), "only offers choices that exist");
});

test("a broken register or mostly dead boards stops the build", async () => {
  const { http } = fakeHttp([["gov.uk", [[500, ""]]]]);
  await assert.rejects(collect(http, [], () => {}));
});

test("families", () => { assert.equal(familyOf("Senior Product Analyst"), "product-analyst"); assert.equal(familyOf("Fraud Data Analyst"), "data-analyst"); assert.equal(familyOf("Chef"), null); assert.equal(familyOf("Strategic Account Executive, Financial Services"), null); assert.equal(familyOf("Data Scientist (Future Opening)"), null); });

test("assets get a new address when they change", () => {
  assert.match(stamp('<link href="../../style.css"><script src="filter.js">'), /style\.css\?v=[0-9a-f]{8}".*filter\.js\?v=[0-9a-f]{8}"/);
});
