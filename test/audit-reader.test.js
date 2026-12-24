// Every sentence here comes from a live job ad that tada misread before 0.16.0.
import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze } from "../extension/src/core/analyze.js";
import { stripHtml } from "../extension/src/sources/http.js";
const home = { country: "India", city: "Vizag" };
const A = (t, loc = "London", o) => analyze(t, loc, [], home, o);

test("visa and relocation: what the ad really says", () => {
  const S = (t) => A(t).sponsorship;
  for (const t of ["This position is not eligible for relocation assistance.", "Relocation expenses will not be provided for this role.", "ship on Visa, Mastercard and UATP", "builds executive sponsorship across the C-suite", "We may ask: will you now or in the future require visa sponsorship?",
    "OKX will be prioritising applicants who have a current right to work in Singapore, and do not require OKX's sponsorship of a visa", "You will need to show proof of your right to work in the UK on your first day.",
    "We don’t regard color, religion, race, national origin, citizenship, sex or any other legally protected status.", "Export laws without sponsorship for an export license.", "Select government assignments may require citizenship in the country of deployment"]) assert.equal(S(t), "not_mentioned", t);
  for (const t of ["Visa sponsorship is not available for this role.", "We regret not being able to provide sponsorship for this role.", "Visa Sponsorship: We are not currently able to sponsor visas for fellows.", "Please note we cannot sponsor visas for this role", "We are unable to offer visa sponsorship for this role in any of the listed locations.",
    "Sponsorship\nApplicants must have the legal right to work in the UK.", "You must be legally eligible to work in France", "A valid VISA or right to work in the UK without sponsorship", "Candidates must already be authorized to work in Australia.", "unfortunately unable to provide sponsorship at this time", "US citizenship and ability to obtain a security clearance"]) assert.equal(S(t), "refused", t);
  for (const t of ["We can sponsor visas for the UK (not Spain)", "We do sponsor visas! However, we aren't able to successfully sponsor visas for every role and every candidate.", "We can sponsor visas to Germany; for any other country, you need to have existing right to work.", "✈️ We can help you relocate to the UK ✅ We can sponsor visas", "Not in Barcelona? We offer an attractive relocation package",
    "Relocation support and visa sponsorship where applicable", "This position may be eligible for relocation assistance.", "Engineering Lead (Relocation to Singapore)", "A relocation package with visa support for those who need it."]) assert.equal(S(t), "confirmed", t);
  assert.equal(A("We offer relocation assistance").help, "relocation"); assert.equal(A("We offer visa sponsorship").help, "visa");
  assert.match(A("Great team. We can sponsor visas. Lunch.").evidence.sponsorship, /^We can sponsor visas/);
});

test("remote: only when the job is, not when the word appears", () => {
  const M = (t, loc = "London", o) => A(t, loc, o).workMode;
  for (const t of ["5 days of paid family emergency leave, 100% remote work option during pregnancy", "fully remote workers get extra support for their setup", "a globally distributed, fully remote team", "finalists for remote roles may be asked to verify their identity", "Experience with Firebase Remote Config", "We are an office-first company; we do not offer remote-only roles.", "remote team members across the US and Europe", "support via phone, email, Teams, remote desktop", "45 daily remote work allowance.",
    "Role based in our London office. Work from Anywhere Policy: up to 4 weeks a year", "a hybrid work model that balances remote focus with office days", "ClickHouse is a globally distributed company", "Managing interview logistics (remote and onsite)"]) assert.equal(M(t), "unclear", t);
  assert.equal(M("Nice team", "Remote (Worldwide)"), "remote_eligible"); assert.equal(M("Nice team", "Remote - India"), "remote_eligible"); assert.equal(M("Nice team", "Remote, US"), "remote_region"); assert.equal(M("Nice team", "Anywhere in Belgium"), "remote_region"); assert.equal(M("Nice team", "Texas Remote"), "remote_region"); assert.equal(M("Nice team", "Remote - US: All locations"), "remote_region");
  assert.equal(M("Nice team", "Remote"), "remote_eligible"); assert.equal(M("401k and dental", "Remote"), "remote_region"); assert.equal(M("You must be based in Canada", "Remote"), "remote_region");
  assert.equal(M("This is a fully remote role. Work from anywhere in the world."), "remote_eligible"); assert.equal(M("#LI-Remote"), "remote_region");
  assert.equal(M("This role is fully remote", "Paris", { remote: false }), "unclear", "the job board says it isn't");
});

test("languages: needed, optional, or not a language at all", () => {
  const L = (t, loc = "Berlin") => A(t, loc).languages;
  for (const [t, l] of [["Fluent German and very good English skills, both spoken and written", ["German"]], ["- Fluency in Dutch\n- Fluency in Italian is a plus", ["Dutch"]], ["Fluent in English and Polish", ["Polish"]], ["Proficiency in Mandarin is required", ["Mandarin"]], ["Dutch-speaker", ["Dutch"]],
    ["Fluency in at least one of German, French or Spanish", ["German or French or Spanish"]], ["Excellent written skills in both German and English languages", ["German"]]]) assert.deepEqual(L(t), l, t);
  for (const t of ["a budget for German language courses", "German is a plus", "Familiarity with German GAAP (HGB) as they apply to AP", "key accounts across the German defense landscape, must travel", "accuracy of French payroll required", "the German team works closely together", "E-Verify Participation Notice (English/Spanish)", "Fluent in English, German language skills are an advantage",
    "Fluent in English or German", "Fluency in multiple languages—English, French, German, or Spanish—is a nice to have", "Bilingual is highly preferred (Mandarin and English)"]) assert.deepEqual(L(t), [], t);
  const de = "Unser Ziel ist eine Solaranlage auf jedem Dach und ein Speicher in jedem Keller. Du bist für die Partner verantwortlich und arbeitest mit dem Team an der Lösung. Wir bieten dir ein gutes Gehalt und viele Vorteile, die nicht jeder hat.";
  assert.deepEqual(L(de), ["German"]); assert.match(A(de, "Berlin").evidence.adLanguage, /German/);
  assert.deepEqual(L("We are a team in Berlin. You will work with the data and the product team, and we value good food. Für alle: Obst und Kaffee."), []);
});

test("pay: yearly, and only when it's pay", () => {
  const P = (t, loc) => { const s = A(t, loc).salary; return s && [s.min, s.max, s.currency]; };
  for (const t of ["closing Emerging ($1-$30m) accounts", "expertise in closing $60-100k+ opportunities", "deal values (think: $10K to 100K)", "representing $4–4.5M in ARR", "deal sizes ranging from €10k to €300k", "lPAEN7CMFlpvo0lPAtKRjs", "deals (€25-50k deals on average)", "having raised £143 million in Series C", "Fertility HRA (up to $10,000 per year)", "Family planning: Up to £7,200 per year through Carrot", "a €4.50 per hour lunch pay", "Learning: €500/£450 yearly allowance", "£200 for WFH Setup"]) assert.equal(P(t), null, t);
  assert.deepEqual(P(stripHtml("Spain Annual Pay Range €65.000 &mdash; €80.000 EUR")), [65000, 80000, "EUR"]); assert.deepEqual(P("Salary: £ 80-100k (DOE)"), [80000, 100000, "GBP"]);
  assert.deepEqual(P("hourly pay range of £40-£45/hr"), [83200, 93600, "GBP"]); assert.deepEqual(P("Pay: £7.1K – £8.3K per month"), [85200, 99600, "GBP"]); assert.deepEqual(P("Compensation from €3,500 - €5,400 gross/month"), [42000, 64800, "EUR"]);
  assert.deepEqual(P("Compensation: €42,108, paid monthly"), [42108, 42108, "EUR"]);
  assert.deepEqual(P("Base salary: £60,000 per year"), [60000, 60000, "GBP"]); assert.deepEqual(P("The base salary range for this role is $160,000.00 - $212,500.00."), [160000, 212500, "USD"]);
  assert.deepEqual(P("CTC 40-50 LPA"), [4000000, 5000000, "INR"]); assert.deepEqual(P("Pay: ₹64,10,100 – ₹96,15,100"), [6410100, 9615100, "INR"]);
  assert.equal(A("Pay: $147K – $238K", "Sydney, Australia").salary.currency, null, "which dollar isn't said"); assert.equal(A("Pay: A$147K – A$238K", "Sydney").salary.currency, "AUD");
  assert.equal(A("£67,000 Total OTE (base salary + commission)").salary.ote, true);
});

test("years: experience asked for, nothing else", () => {
  const Y = (t) => A(t).years;
  assert.equal(Y("your data may be retained for 2 years from our last exchange. 6+ years of B2B sales experience"), 6); assert.equal(Y("For over 10 years we have led the market"), null); assert.equal(Y("Proven track record (5+ years) designing systems"), 5); assert.equal(Y("Ideally, 7-10 years’ PQE"), 7);
  assert.equal(Y("degree (within the last 3 years)"), null);
});
test("html entities", () => assert.equal(stripHtml("&euro;50 &ndash; &pound;60 &#8364;70 it&rsquo;s &#x2013;"), "€50 – £60 €70 it’s –"));
test("boost words are whole words and don't count when refused", () => {
  assert.deepEqual(analyze("a production reproduct", "", ["product"]).boosts, []); assert.deepEqual(analyze("Product analytics", "", ["product"]).boosts, ["product"]);
  assert.deepEqual(analyze("not eligible for relocation assistance", "", ["relocation"]).boosts, []);
});
