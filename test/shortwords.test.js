import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../extension/src/store/db.js";
import { titleMatch } from "../extension/src/core/filters.js";
import { archiveOldMismatches } from "../extension/src/run/rescore.js";
import { P } from "./helpers.js";
const p = P({ keywords: ["bi engineer", "bi developer", "ai engineer", "analytics engineer"], active: true });
test("short words count: BI engineer isn't every engineer", () => {
  for (const t of ["Software Engineer (Infrastructure)", "Business Developer - FX", "Engineering Manager (Seller Risk)", "Maintenance Engineer", "Mobile Engineer"]) assert.equal(titleMatch(t, p), null, t);
  assert.equal(titleMatch("Senior BI Engineer", p), "exact"); assert.equal(titleMatch("Engineer, BI & Reporting", p), "partial"); assert.equal(titleMatch("Senior AI Engineer", p), "exact"); assert.equal(titleMatch("Analytics Engineers", p), "exact");
});
test("untouched roles the bug let in are archived once; anything you touched stays", async () => {
  const db = await openDb("sw1"); await db.putProfile({ ...p, id: "p1" });
  const J = (key, title, status, o = {}) => ({ key, title, company: "C", status, listingIds: [], profileIds: ["p1"], ...o });
  await db.putJobs([J("a", "Software Engineer", "new"), J("b", "Software Engineer", "shortlisted"), J("c", "Software Engineer", "new", { notes: "hi" }), J("d", "BI Engineer", "new"), J("e", "Chef", "new")]);
  assert.equal(await archiveOldMismatches(db), 1);
  assert.deepEqual((await db.allJobs()).map((j) => j.key + j.status).sort(), ["aarchived", "bshortlisted", "cnew", "dnew", "enew"]);
  assert.equal(await archiveOldMismatches(db), 0);
});
