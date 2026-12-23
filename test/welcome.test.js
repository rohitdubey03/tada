import { test } from "node:test";
import assert from "node:assert/strict";
import { profileFromAnswers, guessRole, needsWelcome } from "../extension/src/core/welcome.js";
import { titleMatch } from "../extension/src/core/filters.js";

const A = (o = {}) => ({ roles: "Fraud Analyst", level: "senior_plus", home: "India", remote: true, local: false, abroad: false, countries: [], ...o });

test("answers become a valid search profile", () => {
  const p = profileFromAnswers(A({ abroad: true, countries: ["Germany", "United Kingdom"] }));
  assert.ok(p.keywords.includes("fraud analyst") && p.keywords.includes("risk analyst"));
  assert.deepEqual(p.locations, ["Remote India", "Remote worldwide", "Germany", "United Kingdom"]);
  assert.equal(p.workMode, "any");
  assert.ok(p.boostWords.includes("visa sponsorship"));
  assert.equal(p.name, "Fraud Analyst");
  assert.equal(p.salaryFloor, null);
});

test("one kind of place sets the work mode; home gets no visa boosts", () => {
  assert.equal(profileFromAnswers(A()).workMode, "remote");
  assert.equal(profileFromAnswers(A({ remote: false, abroad: true, countries: ["Germany"] })).workMode, "visa_or_relocation");
  const l = profileFromAnswers(A({ remote: false, local: true }));
  assert.equal(l.workMode, "onsite_local"); assert.deepEqual(l.locations, ["India"]);
  assert.ok(!l.boostWords.includes("visa sponsorship"));
});

test("level: early career skips senior titles, senior skips junior ones", () => {
  const early = profileFromAnswers(A({ level: "early" })), senior = profileFromAnswers(A());
  assert.ok(!titleMatch("Senior Fraud Analyst", early)); assert.ok(titleMatch("Junior Fraud Analyst", early));
  assert.ok(!titleMatch("Junior Fraud Analyst", senior)); assert.ok(titleMatch("Senior Fraud Analyst", senior));
});

test("several roles, any profession, and clear errors", () => {
  assert.deepEqual(profileFromAnswers(A({ roles: "Nurse, Midwife" })).keywords, ["nurse", "midwife"]);
  assert.throws(() => profileFromAnswers(A({ roles: "  " })), /role/i);
  assert.throws(() => profileFromAnswers(A({ remote: false })), /where/i);
  assert.throws(() => profileFromAnswers(A({ remote: false, abroad: true })), /country/i);
});

test("role guessed from a resume: the title nearest the top", () => {
  assert.equal(guessRole("Asha D\nSenior Product Analyst, Pune\nWorked with data scientist teams"), "Product Analyst");
  assert.equal(guessRole("Asha\nRegistered Nurse\nCity hospital"), "Nurse");
  assert.equal(guessRole("no titles here"), "");
});

test("welcome shows only to someone who hasn't used tada", () => {
  assert.equal(needsWelcome({ welcomed: null, runs: 0, reviewed: null }), true);
  assert.equal(needsWelcome({ welcomed: null, runs: 3, reviewed: null }), false, "people updating keep their setup");
  assert.equal(needsWelcome({ welcomed: null, runs: 0, reviewed: true }), false);
  assert.equal(needsWelcome({ welcomed: true, runs: 0 }), false);
});
