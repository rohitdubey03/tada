import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractSkills } from "../extension/src/core/skills.js";
import { fitFor, sortJobs, filterJobs } from "../extension/src/ui/viewmodel.js";
import { resumeText } from "../extension/src/resume.js";

test("skills found with aliases and word boundaries", () => {
  const s = extractSkills("Strong SQL and Python (pandas). Experience with A/B tests, PowerBI or Tableau; GA4. Familiar with R. Bonus: dbt, Big Query.");
  for (const k of ["SQL", "Python", "pandas", "A/B testing", "Power BI", "Tableau", "Google Analytics", "R", "dbt", "BigQuery"]) assert.ok(s.includes(k), k);
  assert.ok(!extractSkills("Our team is Remote-first and we Recruit globally").includes("R"));
  assert.ok(!extractSkills("Sequel to our last product").includes("SQL"));
});

test("extra skills from settings count too", () => {
  assert.deepEqual(extractSkills("Must know Hex and Sigma Computing", ["Hex", "Sigma Computing"]).sort(), ["Hex", "Sigma Computing"]);
});

const J = (key, skills, o = {}) => ({ key, title: key, company: key, score: 5, status: "new", hardFail: [], profileIds: ["p"], firstSeen: "2026-12-20T00:00:00Z", postedDate: "2026-12-20", analysis: { skills }, ...o });

test("fit = share of the role's skills found on the resume, with gaps listed", () => {
  const f = fitFor(J("a", ["SQL", "Python", "Tableau", "dbt"]), ["SQL", "Python", "Looker"]);
  assert.equal(f.pct, 50); assert.deepEqual(f.have, ["SQL", "Python"]); assert.deepEqual(f.missing, ["Tableau", "dbt"]);
  assert.equal(fitFor(J("b", ["SQL", "Python"]), ["SQL"]), null);   // too few skills in the description to judge
  assert.equal(fitFor(J("c", undefined), ["SQL"]), null);
  assert.equal(fitFor(J("d", ["SQL", "Python", "Tableau"]), []), null);
});

test("sorting", () => {
  const list = [J("b", ["SQL", "Python", "Tableau"], { score: 9, postedDate: "2026-12-18", firstSeen: "2026-12-21T00:00:00Z", company: "Bolt" }),
    J("a", ["SQL", "Excel", "Tableau"], { score: 4, postedDate: "2026-12-21", firstSeen: "2026-12-19T00:00:00Z", company: "Acme" }),
    J("c", undefined, { score: 6, postedDate: "", firstSeen: "2026-12-22T00:00:00Z", company: "cred" })];
  const keys = (l) => l.map((j) => j.key);
  assert.deepEqual(keys(sortJobs(list, "score")), ["b", "c", "a"]);
  assert.deepEqual(keys(sortJobs(list, "posted")), ["a", "b", "c"]);
  assert.deepEqual(keys(sortJobs(list, "found")), ["c", "b", "a"]);
  assert.deepEqual(keys(sortJobs(list, "company")), ["a", "b", "c"]);
  assert.deepEqual(keys(sortJobs(list, "fit", ["SQL", "Excel", "Tableau"])), ["a", "b", "c"]);
  assert.deepEqual(keys(filterJobs(list, { minFit: 80, resumeSkills: ["SQL", "Excel", "Tableau"] })), ["a"]);
});

test("resume text from pdf, docx and txt", async () => {
  const pdf = await resumeText(readFileSync("test/fixtures/resume.pdf"), "cv.pdf");
  assert.match(pdf, /A\/B testing/); assert.match(pdf, /BigQuery/);
  const docx = await resumeText(readFileSync("test/fixtures/resume.docx"), "cv.docx");
  assert.match(docx, /Power BI, Excel, Snowflake/);
  assert.equal(await resumeText(new TextEncoder().encode("SQL and Python"), "cv.txt"), "SQL and Python");
  await assert.rejects(resumeText(new Uint8Array([1, 2]), "cv.pages"), /PDF, Word/);
});
