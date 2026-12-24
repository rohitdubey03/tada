// Matching, scoring, merging and saving: the loopholes closed in 0.16.0.
import { test } from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import { openDb } from "../extension/src/store/db.js";
import { titleMatch, normCompany, normTitle, alreadyApplied } from "../extension/src/core/filters.js";
import { outcomeOf, historyStats, followUpDue } from "../extension/src/core/personal.js";
import { roleId, upsert } from "../extension/src/core/dedupe.js";
import { scoreJob, scoreSaved } from "../extension/src/core/score.js";
import { analyze, reread, READER } from "../extension/src/core/analyze.js";
import { payCheck } from "../extension/src/core/visa.js";
import { sponsorSignal } from "../extension/src/core/sponsors.js";
import { DEFAULT_SETTINGS, DEFAULT_WEIGHTS as W } from "../extension/src/core/defaults.js";
import { startRun, tick } from "../extension/src/run/orchestrator.js";
import { rescoreAll, repairSaved } from "../extension/src/run/rescore.js";
import { filterJobs, countriesOf } from "../extension/src/ui/viewmodel.js";
import { FEEDS } from "../extension/src/sources/feeds.js";
import { KINDS } from "../extension/src/sources/boards.js";
import { parseTracker } from "../extension/src/backup.js";
import { planWrites, toRow, HEADERS } from "../extension/src/sync/sheets.js";
import { fakeHttp, P } from "./helpers.js";
const T = (title, keywords, excludeTitle = []) => titleMatch(title, { keywords, excludeTitle });

test("titles: the same job written another way", () => {
  for (const [t, k] of [["Sr. Data Analyst", "senior data analyst"], ["Back-end Developer", "backend developer"], ["Full Stack Engineer", "fullstack engineer"], ["Business Intelligence Analyst", "BI analyst"], ["ML Engineer", "machine learning engineer"], ["C++ Developer", "c++ developer"], ["Développeur Python", "developpeur python"], ["Инженер данных", "инженер"]]) assert.equal(T(t, [k]), "exact", t);
  assert.equal(T("C Developer", ["C++ developer"]), null); assert.equal(T("Java Developer", [".NET developer"]), null);
  assert.equal(T("Data Analyst Interns", ["data analyst"], ["intern"]), null); assert.equal(T("Internal Data Analyst", ["data analyst"], ["intern"]), "exact"); assert.equal(T("Jr. Data Analyst", ["data analyst"], ["junior"]), null);
});
test("companies whose names aren't plain English letters stay apart", () => {
  assert.notEqual(normCompany("株式会社メルカリ"), normCompany("楽天")); assert.equal(normCompany("Nestlé"), "nestle"); assert.notEqual(normCompany("Global Technologies Group"), ""); assert.equal(normCompany("Wise Ltd"), "wise");
  assert.notEqual(normTitle("C++ Engineer"), normTitle("C# Engineer"));
  assert.equal(alreadyApplied("楽天", "Data Analyst", [{ company: "メルカリ", role: "Data Analyst" }]), false);
});
test("already applied: another country, another level or long ago isn't the same", () => {
  const a = (o) => [{ company: "Wise", role: "Data Analyst II", ...o }], now = Date.parse("2026-12-24");
  const is = (o, title = "Data Analyst II", location = "London, UK") => alreadyApplied("Wise", title, a(o), { location, now });
  assert.equal(is({}), true); assert.equal(is({}, "Data Analyst III"), false); assert.equal(is({ location: "Tallinn, Estonia" }), false); assert.equal(is({ location: "Manchester" }), true);
  assert.equal(is({ date: "2025-01-10" }), false); assert.equal(is({ date: "2026-11-10" }), true);
});
test("tracker dates are read when they're clear", () => {
  const r = parseTracker("Company,Role,Date applied\nWise,Analyst,2026-03-04\nN26,Analyst,12 Mar 2026\nKlarna,Analyst,soon", "t.csv");
  assert.deepEqual(r.map((x) => x.date || null), ["2026-03-04", "2026-03-12", null]);
});
test("no reply is not a reply", () => {
  for (const s of ["No reply", "no response yet", "Awaiting reply", "Waiting for call", "Not replied", "Never heard back"]) assert.notEqual(outcomeOf(s), "positive", s);
  for (const s of ["Replied", "Recruiter call", "Assessment", "Interview scheduled"]) assert.equal(outcomeOf(s), "positive", s); assert.equal(outcomeOf("latest"), "pending");
});
test("past replies: a short keyword doesn't claim every title", () => {
  assert.deepEqual(historyStats([{ company: "a", role: "Office Manager", status: "" }], { keywords: ["BI", "ML AI"] }).keywords, []);
});

test("one role on several sites is one role, however the place is written", () => {
  const id = (l, t = "Data Analyst") => roleId("Wise", t, l);
  assert.equal(id("London"), id("London, UK")); assert.equal(id("London, UK"), id("London, England, United Kingdom")); assert.equal(id("Remote"), id("Remote (Worldwide)"));
  assert.notEqual(id("London"), id("Berlin")); assert.notEqual(id("Remote"), id("Remote, US")); assert.equal(id("Berlin", "Data Analyst (m/w/d)"), id("Germany"));
});
test("an unread copy never hides what a read copy said", () => {
  const l = (s) => ({ source: s, sourceId: "1", title: "t", company: "c", location: "London", url: "u" }), s = (total, sponsorship, read) => ({ total, breakdown: [], hardFail: [], analysis: { v: READER, read, sponsorship } });
  const { job } = upsert(null, l("greenhouse"), s(-1, "refused", true), "p", "n"), two = upsert(job, l("linkedin"), s(4, "not_mentioned", false), "p", "n").job;
  assert.equal(two.score, -1); assert.equal(upsert(two, l("x"), s(5, "not_mentioned", true), "p", "n").job.analysis.sponsorship, "refused");
  assert.equal(upsert({ ...job, score: 9, analysis: { sponsorship: "confirmed" } }, l("greenhouse"), s(1, "not_mentioned", true), "p", "n").job.score, 1, "older rules give way to newer ones");
});

test("score: pay range, proof of work rights, visa vs relocation, languages you speak", () => {
  const p = P({ keywords: ["analyst"], salaryFloor: 100000, salaryCurrency: "USD", excludeRequirements: ["right to work in", "security clearance"] });
  const S = (d, o = {}) => scoreJob({ title: "Analyst", location: "London", description: d }, analyze(d, "London", [], { country: "India", ...o }), p, "exact", W).breakdown.map((b) => b.signal);
  assert.ok(!S("Pay: $90,000 - $150,000 a year").some((x) => /below/.test(x))); assert.ok(S("Pay: $60,000 - $90,000 a year").some((x) => /below/.test(x)));
  assert.ok(!S("Bring proof of your right to work in the UK on day one.").some((x) => /requires/.test(x))); assert.ok(S("You must have the right to work in the UK.").some((x) => /requires/.test(x)));
  assert.ok(!S("Security clearance is not required.").some((x) => /requires/.test(x))); assert.ok(S("Active security clearance.").some((x) => /requires/.test(x)));
  assert.ok(S("We offer relocation assistance.").includes("relocation help stated")); assert.ok(S("Fluent German required.").includes("German required")); assert.ok(!S("Fluent German required.", { languages: ["German"] }).includes("German required"));
});
test("visa check: the right country, the right pay, and no sponsor points when the ad says no", () => {
  const home = { country: "India" }, job = (o) => ({ title: "Marketing Lead", company: "Wise", location: "London", analysis: {}, ...o });
  const sal = (t) => analyze(t, "London").salary;
  assert.equal(payCheck(job({ analysis: { v: READER, salary: sal("Pay: £7.1K – £8.3K per month") } }), { home }).verdict, "clears"); assert.equal(payCheck(job({ analysis: { v: READER, salary: sal("£67,000 Total OTE (base salary + commission)") } }), { home }).verdict, "unstated");
  assert.equal(payCheck(job({ location: "San Francisco; London", visaCountry: "United Kingdom" }), { home }).country, "United Kingdom");
  const idx = { uk: { exact: new Map([["wise", { name: "Wise", count: 1 }]]), first: new Map() } };
  assert.ok(sponsorSignal(job({}), idx, home, W).points > 0); assert.equal(sponsorSignal(job({ analysis: { sponsorship: "refused" } }), idx, home, W).points, 0);
});

const NOW = Date.parse("2026-12-24T10:00:00Z");
const src = (listings, describe) => ({ id: "linkedin", plan: (p) => [{ id: `q|${p.id}`, profileId: p.id, source: "linkedin", kind: "search", params: {} }], run: async () => ({ listings, next: [] }), describe });
const deps = (s) => ({ sources: { linkedin: s }, http: {}, now: () => NOW, clock: () => 0 });
const L = (id, o = {}) => ({ source: "linkedin", sourceId: id, title: "Data Analyst", company: `C${id}`, location: "Berlin", url: `https://x/${id}`, postedDate: "2026-12-24", description: "", ...o });
const DESC = "We are a team of people who work with data. You will own dashboards and reports for the product team in Berlin. We can sponsor visas.";
async function setup(name, prof = {}, settings = {}) { const d = await openDb(name); await d.putProfile(P({ id: "p", keywords: ["data analyst"], locations: ["Germany"], ...prof })); await d.setMeta("settings", { home: { country: "India" }, ...settings }); return d; }
async function run(d, dp) { await startRun(d, dp); let r; do r = await tick(d, dp); while (!r.done); return r; }

test("a status you set while a run reads the ad isn't undone", async () => {
  const d = await setup("race"); await run(d, deps(src([L("1", { source: "linkedin" })], async () => DESC)));
  const key = (await d.allJobs())[0].key;
  await run(d, deps(src([L("2", { company: "C1" })], async () => { await d.updateJob(key, (j) => ({ ...j, status: "applied" })); return DESC; })));
  const [j] = await d.allJobs(); assert.equal(j.status, "applied"); assert.equal(j.listingIds.length, 2);
});
test("roles whose description wasn't read are read on the next run", async () => {
  const d = await setup("thin", {}, { maxDescribe: 1 }), reads = [];
  await run(d, deps(src([L("1"), L("2")], async (l) => { reads.push(l.sourceId); return DESC; })));
  assert.equal((await d.allJobs()).filter((j) => j.analysis.sponsorship === "confirmed").length, 1);
  await run(d, deps(src([], async (l) => { reads.push(l.sourceId); return DESC; })));
  assert.equal((await d.allJobs()).filter((j) => j.analysis.sponsorship === "confirmed").length, 2); assert.deepEqual(reads.sort(), ["1", "2"]);
  await run(d, deps(src([], async (l) => { reads.push(l.sourceId); return DESC; }))); assert.equal(reads.length, 2, "read once");
});
test("the same role from two places in one run is saved once", async () => {
  const d = await setup("same"); await run(d, deps(src([L("1", { company: "Wise", location: "Berlin" }), L("2", { company: "Wise", location: "Berlin, Germany" }), L("3", { company: "Wise", location: "Germany" })], async () => DESC)));
  assert.equal((await d.allJobs()).length, 1);
});
test("a role two searches find gets its best score, and counts for both", async () => {
  const d = await setup("two"); await d.putProfile(P({ id: "q", keywords: ["analyst"], locations: ["Germany"], boostWords: [] })); await run(d, deps(src([L("1")], async () => DESC)));
  const [j] = await d.allJobs(); assert.deepEqual(j.profileIds.sort(), ["p", "q"]); assert.ok(j.breakdown.some((b) => b.signal === "title matches a keyword"));
});

const J = (o) => ({ key: Math.random().toString(36), profileIds: ["p"], title: "Data Analyst", company: "Wise", location: "Berlin", url: "u", score: 3, breakdown: [{ signal: "title matches a keyword", points: 3, evidence: "" }], hardFail: [], analysis: { sponsorship: "not_mentioned", workMode: "unclear", languages: [], boosts: [], years: null, salary: null, evidence: {} }, firstSeen: "2026-12-20", lastSeen: "2026-12-20", status: "new", statusAt: "", notes: "", listingIds: [], sync: {}, ...o });
test("changing your search re-scores saved roles and sets aside the ones that no longer fit", async () => {
  const d = await setup("refit"); await d.putJobs([J({ key: "a" }), J({ key: "b", company: "N26", location: "Paris" }), J({ key: "c", company: "Klarna", location: "Paris", status: "applied" }), J({ key: "e", title: "Fraud Analyst", company: "Bolt" })]);
  await rescoreAll(d); const by = async () => Object.fromEntries((await d.allJobs()).map((j) => [j.key, !!j.offTarget]));
  assert.deepEqual(await by(), { a: false, b: true, c: false, e: true });
  const all = await d.allJobs(); assert.deepEqual(filterJobs(all, {}).map((j) => j.key).sort(), ["a", "c"]); assert.deepEqual(filterJobs(all, { offTarget: true }).map((j) => j.key).sort(), ["b", "e"]); assert.equal(filterJobs(all, { showHidden: true, showFlagged: true }).length, 4);
  await d.putProfile(P({ id: "p", keywords: ["fraud analyst", "data analyst"], locations: ["Germany", "France"] })); await rescoreAll(d); assert.deepEqual(await by(), { a: false, b: false, c: false, e: false });
});
test("re-scoring keeps a change made meanwhile", async () => {
  const d = await setup("patch"); await d.putJob(J({ key: "a" })); const p = rescoreAll(d); await d.updateJob("a", (j) => ({ ...j, status: "applied" })); await p; assert.equal((await d.getJob("a")).status, "applied");
});
test("repair: old misreadings, duplicates, and your own marks kept", async () => {
  const d = await setup("repair"), ev = (s) => ({ sponsorship: s });
  await d.putJobs([J({ key: "a", location: "London, UK", notes: "call Asha", status: "shortlisted", listingIds: ["linkedin:1"], firstSeen: "2026-12-21" }), J({ key: "b", location: "London", listingIds: ["greenhouse:9"], firstSeen: "2026-12-19", lastSeen: "2026-12-23" }),
    J({ key: "c", company: "X", score: 6, breakdown: [{ signal: "title matches a keyword", points: 3, evidence: "" }, { signal: "visa/relocation support stated", points: 3, evidence: "" }], analysis: { sponsorship: "confirmed", workMode: "visa_or_relocation", languages: [], boosts: [], evidence: ev("This position is not eligible for relocation assistance.") } }), J({ key: "z", company: "Y", status: "rejected" }), J({ key: "y", company: "Y", status: "applied" })]);
  await d.putListing({ id: "greenhouse:9", jobKey: "b", source: "greenhouse", sourceId: "9", company: "Wise" });
  const r = await repairSaved(d, "2026-12-24T10:00:00Z"); assert.equal(r.merged, 1);
  const a = await d.getJob("a"); assert.equal(await d.getJob("b"), null); assert.deepEqual([a.status, a.notes, a.firstSeen, a.lastSeen, a.listingIds.length], ["shortlisted", "call Asha", "2026-12-19", "2026-12-23", 2]); assert.equal((await d.listingsFor("a")).length, 1);
  const c = await d.getJob("c"); assert.equal(c.analysis.sponsorship, "not_mentioned"); assert.equal(c.score, 3);
  assert.ok(await d.getJob("z") && await d.getJob("y"), "two roles you marked are both kept");
  assert.equal((await repairSaved(d)).merged, 0, "once");
});
test("sheet: a merged duplicate's row is cleared", () => {
  const w = planWrites([J({ key: "a" })], [HEADERS, toRow(J({ key: "a" })), toRow(J({ key: "b" }))], { b: "a" }); assert.deepEqual(w.clears, [3]); assert.equal(w.appends.length, 0);
});
test("country filter finds a role under each of its countries", () => {
  const jobs = [J({ key: "a", location: "Paris; Berlin" })]; assert.deepEqual(countriesOf(jobs).map((x) => x[0]).sort(), ["France", "Germany"]); assert.equal(filterJobs(jobs, { country: "Germany" }).length, 1); assert.equal(filterJobs(jobs, { country: "France" }).length, 1);
});

test("feeds follow your profession", () => {
  const cats = (id, k) => FEEDS[id].plan(P({ keywords: k, locations: ["Remote worldwide"] }), {}).map((x) => Object.values(x.params)[0]);
  assert.ok(cats("remotive", ["backend engineer"]).includes("software-development")); assert.ok(cats("remotive", ["product designer"]).includes("design")); assert.deepEqual(cats("remotive", ["data analyst"]).includes("data"), true); assert.ok(cats("remotive", ["zookeeper"]).includes("all-others"));
  assert.ok(cats("weworkremotely", ["backend engineer"]).includes("remote-back-end-programming-jobs")); assert.ok(cats("weworkremotely", ["customer support specialist"]).includes("remote-customer-support-jobs")); assert.ok(cats("remotive", ["a engineer", "designer", "sales", "data", "writer"]).length <= 3);
});
test("boards: the first posting date, and what the board says about remote", async () => {
  const { http } = fakeHttp([["greenhouse", [[200, JSON.stringify({ jobs: [{ id: 1, title: "A", location: { name: "Berlin" }, absolute_url: "https://x", updated_at: "2026-12-23T00:00:00Z", first_published: "2026-01-05T00:00:00Z", content: "" }] })]]],
    ["ashby", [[200, JSON.stringify({ jobs: [{ id: "1", title: "A", location: "Berlin", workplaceType: "OnSite", isRemote: false, publishedAt: "2026-12-23" }, { id: "2", title: "B", location: "Berlin", workplaceType: "Remote", isRemote: true, publishedAt: "2026-12-23" }] })]]]]);
  const [[g, , updated]] = await KINDS.greenhouse(http, { slug: "g", name: "G" }); assert.equal(g.postedDate, "2026-01-05"); assert.equal(updated, "2026-12-23");
  assert.deepEqual((await KINDS.ashby(http, { slug: "a", name: "A" })).map(([l]) => l.remote), [false, true]);
});
test("older readings are corrected from the sentence that was kept", () => {
  const a = { sponsorship: "confirmed", workMode: "remote_region", languages: [], evidence: { sponsorship: "We can sponsor visas", remote: "Experience with Firebase Remote Config" } }, r = reread(a, "London", { country: "India" });
  assert.equal(r.sponsorship, "confirmed"); assert.equal(r.workMode, "visa_or_relocation"); assert.equal(r.v, undefined, "still read again in full when it can be");
  const s = scoreSaved(J({ analysis: r }), P({ keywords: ["data analyst"] }), DEFAULT_SETTINGS); assert.equal(s.total, W.titleExact + W.modeMatch);
});
test("no follow-up reminder without a date to count from", () => { assert.equal(followUpDue(J({ status: "applied", statusAt: "" }), NOW, 7), null); assert.equal(followUpDue(J({ status: "applied", statusAt: "2026-12-10" }), NOW, 7), 14); });
test("job boards\u2019 own test adverts are skipped", async () => { const d = await setup("fake"); await run(d, deps(src([L("1", { company: "Lever Implementation Training Environment" }), L("2", { company: "Demo Account" }), L("3", { company: "Test Triangle" })], async () => DESC))); assert.deepEqual((await d.allJobs()).map((j) => j.company), ["Test Triangle"]); });
