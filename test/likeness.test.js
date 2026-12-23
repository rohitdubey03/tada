import { test } from "node:test";
import assert from "node:assert/strict";
import { topTerms, fingerprint, similarity, likeSignal, seedsFrom, coreTitle, titleVariants, seedFromJD, profileFromSeed } from "../extension/src/core/likeness.js";
import { personalSignals, applyPersonal } from "../extension/src/core/personal.js";
import { DEFAULT_WEIGHTS as W } from "../extension/src/core/defaults.js";
import { filterJobs, savedView } from "../extension/src/ui/viewmodel.js";

const FRAUD_JD = `Senior Fraud Analyst
You will own our fraud rules engine and chargeback strategy. Analyse transaction monitoring alerts, tune rules to reduce false positives,
and investigate account takeover and chargebacks. Work with stakeholders across payments. SQL and Python required. Experience with
rules engine tuning, chargebacks and false positives is a must. You will collaborate with a great team in a fast-paced environment.`;
const FRAUD_2 = `Fraud Strategy Analyst. Build and tune rules in our rules engine to cut chargebacks and false positives. Investigate account takeover. SQL, Python.`;
const MARKETING = `Marketing Analyst. Own attribution and marketing mix models, campaign dashboards in Tableau, and work with the brand team. SQL.`;

test("top terms keep distinctive words and phrases, drop generic JD words", () => {
  const t = topTerms(FRAUD_JD);
  for (const w of ["chargebacks", "rules engine", "false positives", "account takeover"]) assert.ok(t.includes(w), `${w} in ${t}`);
  for (const w of ["stakeholders", "team", "experience", "environment", "collaborate", "fast paced", "will"]) assert.ok(!t.includes(w), `${w} not in terms`);
  assert.ok(t.length <= 30);
});

test("core title strips seniority and noise; variants add related titles", () => {
  assert.equal(coreTitle("Senior Fraud Analyst (Remote, EMEA)"), "fraud analyst");
  assert.equal(coreTitle("Lead Product Analyst - Payments"), "product analyst");
  assert.equal(coreTitle("Sr. Data Analyst II"), "data analyst");
  const v = titleVariants("Senior Fraud Analyst");
  assert.equal(v[0], "fraud analyst");
  assert.ok(v.includes("risk analyst") && v.includes("trust and safety analyst"), v.join());
  assert.deepEqual(titleVariants("Quantum Widget Wrangler"), ["quantum widget wrangler"]);
});

test("similarity: a close JD scores high, a different one low, with evidence", () => {
  const seed = fingerprint("Senior Fraud Analyst", FRAUD_JD);
  const close = fingerprint("Fraud Strategy Analyst", FRAUD_2);
  const far = fingerprint("Marketing Analyst", MARKETING);
  const a = similarity(seed, close), b = similarity(seed, far);
  assert.ok(a.score >= 0.5, `close ${a.score}`);
  assert.ok(b.score < 0.25, `far ${b.score}`);
  assert.ok(a.terms.includes("rules engine") && a.skills.includes("Fraud"));
});

test("like signal: explicit seed beats implicit, points by closeness, skips itself", () => {
  const job = { key: "k2", title: "Fraud Strategy Analyst", company: "Monzo", analysis: fingerprint("Fraud Strategy Analyst", FRAUD_2) };
  const seed = { id: "s1", label: "Senior Fraud Analyst · Revolut", ...fingerprint("Senior Fraud Analyst", FRAUD_JD), source: "pasted" };
  const s = likeSignal(job, [seed], W);
  assert.equal(s.like > 0.5, true);
  assert.equal(s.points, W.likeSeed);
  assert.match(s.signal, /like the JD you added: Senior Fraud Analyst · Revolut/);
  assert.match(s.evidence, /rules engine/);
  const implicit = { ...seed, id: "job:k9", label: "Lead Fraud Analyst · N26", source: "shortlisted" };
  const s2 = likeSignal(job, [implicit], W);
  assert.equal(s2.points, W.likeShortlisted);
  assert.match(s2.signal, /like Lead Fraud Analyst · N26, which you shortlisted/);
  assert.equal(likeSignal(job, [{ ...seed, id: "job:k2" }], W), null, "a role is not like itself");
  const far = { key: "k3", title: "Marketing Analyst", analysis: fingerprint("Marketing Analyst", MARKETING) };
  assert.equal(likeSignal(far, [seed], W), null);
});

test("seeds from roles you shortlisted or applied to, only when learning is on", () => {
  const jobs = [
    { key: "a", title: "Lead Fraud Analyst", company: "N26", status: "shortlisted", analysis: fingerprint("Lead Fraud Analyst", FRAUD_2) },
    { key: "b", title: "BI Analyst", company: "Canva", status: "new", analysis: fingerprint("BI Analyst", MARKETING) },
    { key: "c", title: "Data Analyst", company: "Bolt", status: "interview", analysis: { skills: ["SQL"] } },
  ];
  const s = seedsFrom({ likes: [{ id: "s1", title: "x", skills: [], terms: [] }], learnLikes: true }, jobs);
  assert.deepEqual(s.map((x) => x.id), ["s1", "job:a"], "too-thin fingerprints are skipped");
  assert.equal(s[1].source, "shortlisted");
  assert.deepEqual(seedsFrom({ likes: [], learnLikes: false }, jobs), []);
});

test("personal signals include the like signal and the view finds it", () => {
  const seed = { id: "s1", label: "Senior Fraud Analyst · Revolut", ...fingerprint("Senior Fraud Analyst", FRAUD_JD), source: "pasted" };
  const job = { key: "k2", title: "Fraud Strategy Analyst", company: "Monzo", score: 5, breakdown: [{ signal: "title", points: 5 }], analysis: fingerprint("Fraud Strategy Analyst", FRAUD_2) };
  const out = applyPersonal(job, { likes: [seed] }, W);
  assert.equal(out.score, 5 + W.likeSeed);
  const b = out.breakdown.find((x) => x.like);
  assert.ok(b.personal);
  const other = { key: "k5", title: "Other", score: 9, breakdown: [], analysis: {} };
  assert.deepEqual(filterJobs([other, out], savedView("Like your picks")).map((j) => j.key), ["k2"]);
  // rescoring twice doesn't stack
  assert.equal(applyPersonal(out, { likes: [seed] }, W).score, out.score);
});

test("seed from a pasted JD, and a search profile from it", () => {
  const s = seedFromJD(FRAUD_JD, "", []);
  assert.equal(s.title, "Senior Fraud Analyst");
  assert.ok(s.skills.includes("SQL") && s.terms.includes("chargebacks"));
  assert.equal(s.source, "pasted");
  const base = { name: "Main", keywords: ["data analyst"], locations: ["Germany", "Remote India"], excludeTitle: ["intern"], workMode: "any", seniority: "senior_plus", boostWords: ["relocation"], lookbackDays: 7 };
  const p = profileFromSeed(s, base);
  assert.equal(p.name, "Like: Senior Fraud Analyst");
  assert.ok(p.keywords.includes("fraud analyst") && p.keywords.includes("risk analyst"));
  assert.deepEqual(p.locations, base.locations);
  assert.ok(p.boostWords.includes("chargebacks") && p.boostWords.includes("relocation"));
  assert.ok(!p.id);
  assert.throws(() => seedFromJD("too short", "", []), /paste the whole/i);
});

test("a role picked with More like this doesn't match itself", async () => {
  const { seedFromJob } = await import("../extension/src/core/likeness.js");
  const job = { key: "k2", title: "Fraud Strategy Analyst", company: "Monzo", analysis: fingerprint("Fraud Strategy Analyst", FRAUD_2) };
  assert.equal(likeSignal(job, [seedFromJob(job)], W), null);
  assert.match(likeSignal({ ...job, key: "k7" }, [seedFromJob(job)], W).signal, /like Fraud Strategy Analyst · Monzo, which you picked/);
});
