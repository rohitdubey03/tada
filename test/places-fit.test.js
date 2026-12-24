import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../extension/src/store/db.js";
import { placeOk, countriesIn, elsewhere } from "../extension/src/core/places.js";
import { titleMatch } from "../extension/src/core/filters.js";
import { repairSaved } from "../extension/src/run/rescore.js";
import { P } from "./helpers.js";
const W = ["United Kingdom", "Germany", "Netherlands", "Ireland", "Spain", "Portugal", "Poland", "Estonia", "Cyprus", "United Arab Emirates", "Singapore", "Thailand", "Australia", "Remote worldwide", "Remote India", "Remote Europe"];

test("the roles from the screenshot don't fit", () => {
  for (const l of ["San Francisco, CA, US; Remote, US", "Palo Alto, CA, US; Remote, US", "Remote, Canada; Remote, United States", "Remote - US: Select locations", "United States", "Remote - USA", "Remote - US Austin Los Angeles Remote - Canada Seattle New York"]) {
    assert.equal(placeOk(l, true, W), false, l); assert.equal(elsewhere(l, W), true, l);
  }
});
test("what you asked for still fits", () => {
  for (const l of ["Remote", "Remote (Worldwide)", "Anywhere", "Remote - India", "Remote, APAC", "Remote, EMEA", "Remote - France", "Remote (DACH)", "London", "London; New York", "London Area, United Kingdom", "Berlin, DE", "Munich", "Dubai", "Remote, US; Remote, UK", "Remote (US, Canada, Europe)"]) assert.equal(placeOk(l, /remote|anywhere/i.test(l), W), true, l);
  for (const l of ["Paris", "Cambridge, MA", "London, Ontario", "Remote, LATAM", "Toronto", "US-CA-Dublin"]) assert.equal(placeOk(l, false, W), false, l);
  assert.equal(placeOk("Remote, US", true, ["Remote United States"]), true); assert.equal(placeOk("Karlsruhe", false, ["Karlsruhe"]), true);
  assert.equal(elsewhere("Karlsruhe", W), false, "a place tada doesn't know isn't dropped as elsewhere");
});
test("countries named", () => { assert.deepEqual(countriesIn("Cambridge, MA; Berlin"), ["United States", "Germany"]); assert.deepEqual(countriesIn("Raleigh, NC"), ["United States"]); assert.deepEqual(countriesIn("join us in Berlin"), ["Germany"]); });
test("data isn't database", () => {
  const p = P({ keywords: ["data engineer"] });
  assert.equal(titleMatch("Director of Engineering, Database Excellence", p), null); assert.equal(titleMatch("Data Engineering Lead", p), "exact"); assert.equal(titleMatch("Data Engineers", p), "exact");
});
test("wrong-country roles already saved are set aside if untouched", async () => {
  const db = await openDb("pf1"); await db.putProfile({ ...P({ keywords: ["data engineer"], locations: W, active: true }), id: "p1" });
  const J = (key, location, status) => ({ key, title: "Data Engineer", company: `C${key}`, location, status, listingIds: [], profileIds: ["p1"] });
  await db.putJobs([J("a", "Remote, US", "new"), J("b", "Remote, US", "applied"), J("c", "Berlin", "new"), J("d", "Remote", "new")]);
  await db.setCheckpoint("p1", "boards", "2026-12-24T06:00:00.000Z", "h"); await db.setCheckpoint("p1", "linkedin", "2026-12-24T06:00:00.000Z", "h");
  await repairSaved(db, "2026-12-24T09:00:00.000Z"); assert.equal((await db.getCheckpoint("p1", "boards")).at.slice(0, 10), "2026-12-10"); assert.equal((await db.getCheckpoint("p1", "linkedin")).at.slice(0, 10), "2026-12-24"); assert.deepEqual((await db.allJobs()).map((j) => !!j.offTarget), [true, false, false, false]);
});
