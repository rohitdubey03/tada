import { test } from "node:test";
import assert from "node:assert/strict";
import { validateProfile, profileSearchHash } from "../extension/src/core/profile.js";
import { STARTER_PROFILE, DEFAULT_SETTINGS, SEED_BOARDS } from "../extension/src/core/defaults.js";

test("defaults fill missing optional fields", () => {
  const r = validateProfile({ name: "X", keywords: ["product analyst"], locations: ["Germany"] });
  assert.equal(r.ok, true);
  const p = r.profile;
  assert.equal(p.workMode, "any"); assert.equal(p.seniority, "any"); assert.equal(p.lookbackDays, 7);
  assert.equal(p.salaryFloor, null); assert.deepEqual(p.hardFilters, { language: false, noSponsorship: false, belowSalary: false });
  assert.equal(p.sources.linkedin, true); assert.ok(p.id);
});

test("missing keywords is an error naming the field", () => {
  const r = validateProfile({ name: "X", keywords: [], locations: ["Germany"] });
  assert.equal(r.ok, false); assert.match(r.errors[0], /keywords/i);
});

test("bad work mode rejected", () => {
  const r = validateProfile({ name: "X", keywords: ["a"], locations: ["b"], workMode: "hybridish" });
  assert.equal(r.ok, false); assert.match(r.errors.join(" "), /work mode/i);
});

test("search hash changes with keywords, not with boost words", () => {
  const a = validateProfile(STARTER_PROFILE).profile;
  const b = { ...a, boostWords: ["x"] };
  const c = { ...a, keywords: [...a.keywords, "growth analyst 2"] };
  assert.equal(profileSearchHash(a), profileSearchHash(b));
  assert.notEqual(profileSearchHash(a), profileSearchHash(c));
});

test("starter profile and seeds are valid", () => {
  assert.equal(validateProfile(STARTER_PROFILE).ok, true);
  assert.ok(SEED_BOARDS.length > 200);
  assert.deepEqual(DEFAULT_SETTINGS.schedule.times, ["12:00", "20:00"]);
});
