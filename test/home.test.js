import { test } from "node:test";
import assert from "node:assert/strict";
import { isLocal, remoteIncludes, guessCountry, findCountry } from "../extension/src/core/places.js";
import { analyze } from "../extension/src/core/analyze.js";
import { scoreJob } from "../extension/src/core/score.js";
import { DEFAULT_WEIGHTS as W } from "../extension/src/core/defaults.js";
import { P } from "./helpers.js";

const IN = { country: "India", city: "Visakhapatnam" }, DE = { country: "Germany" }, US = { country: "United States" };

test("local roles: country, big city or the user's own city", () => {
  assert.equal(isLocal("Bengaluru, Karnataka", IN), true);
  assert.equal(isLocal("Visakhapatnam, Andhra Pradesh", IN), true);
  assert.equal(isLocal("Berlin, Germany", IN), false);
  assert.equal(isLocal("Berlin", DE), true);
  assert.equal(isLocal("Austin, TX, US", US), true);
  assert.equal(isLocal("Join us in Austin", { country: "Canada" }), false);
});

test("remote scope includes the user by country or region", () => {
  assert.equal(remoteIncludes("Remote (APAC)", IN), true);
  assert.equal(remoteIncludes("Remote (EMEA)", DE), true);
  assert.equal(remoteIncludes("Remote (EMEA)", IN), false);
  assert.equal(remoteIncludes("Remote (USA Only)", IN), false);
  assert.equal(remoteIncludes("Remote (USA Only)", US), true);
  assert.equal(remoteIncludes("Remote, anywhere in the world", US), true);
});

test("guess country from the browser time zone", () => {
  assert.equal(guessCountry("Asia/Kolkata"), "India");
  assert.equal(guessCountry("America/Chicago"), "United States");
  assert.equal(guessCountry("Antarctica/Troll"), "");
  assert.equal(findCountry("uk").name, "United Kingdom");
});

test("analyze uses home: remote eligibility and local flag", () => {
  assert.equal(analyze("Fully remote", "Remote (EMEA)", [], DE).workMode, "remote_eligible");
  assert.equal(analyze("Fully remote", "Remote (EMEA)", [], IN).workMode, "remote_region");
  assert.equal(analyze("Fully remote", "Remote (India)", [], IN).workMode, "remote_eligible");
  const a = analyze("You must have the right to work in Germany. Fluent German required.", "Berlin, Germany", [], DE);
  assert.equal(a.local, true); assert.equal(a.workMode, "local");
});

test("local roles: no penalty for work-permit wording or the local language", () => {
  const p = P({ keywords: ["data analyst"], locations: ["Germany"], excludeRequirements: "right to work in", hardFilters: { language: true, noSponsorship: true } });
  const text = "Data Analyst. You must have the right to work in Germany. Fluent German required.";
  const local = scoreJob({ title: "Data Analyst", description: text }, analyze(text, "Berlin, Germany", [], DE), p, "exact", W);
  assert.deepEqual(local.hardFail, []);
  assert.ok(local.breakdown.some((b) => b.signal === "in your country"));
  assert.ok(!local.breakdown.some((b) => /requires|German required|sponsorship/.test(b.signal)));
  const abroad = scoreJob({ title: "Data Analyst", description: text }, analyze(text, "Berlin, Germany", [], IN), p, "exact", W);
  assert.ok(abroad.hardFail.includes("language: German"));
  assert.ok(abroad.breakdown.some((b) => b.signal === "requires: right to work in"));
});
