import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { markClicked, markApplied, matchApplied } from "../extension/src/core/applied.js";

// the content script is a classic script; load its pure detector in a sandbox
const ctx = { globalThis: {}, location: { href: "" }, URL };
ctx.globalThis = ctx;
vm.runInNewContext(readFileSync("extension/content/applied-watch.js", "utf8"), ctx);
const { isConfirmation } = ctx.__jfDetect;

test("confirmation pages on ATS hosts", () => {
  assert.equal(isConfirmation("Thank you for applying to N26!", "https://job-boards.greenhouse.io/n26/jobs/123/confirmation"), true);
  assert.equal(isConfirmation("Your application has been submitted.", "https://jobs.ashbyhq.com/deel/abc/application"), true);
  assert.equal(isConfirmation("We've received your application", "https://jobs.lever.co/bolt/uuid/thanks"), true);
  assert.equal(isConfirmation("Application Submitted", "https://acme.wd3.myworkdayjobs.com/en-US/Careers/job/x"), true);
  assert.equal(isConfirmation("Submit your application. Fields marked * are required.", "https://jobs.lever.co/bolt/uuid/apply"), false);
  assert.equal(isConfirmation("Before you submit your application, review it", "https://jobs.ashbyhq.com/deel/abc/application"), false);
});

test("LinkedIn only counts the sent modal or the Applied label", () => {
  assert.equal(isConfirmation("Your application was sent to N26!", "https://www.linkedin.com/jobs/view/4012"), true);
  assert.equal(isConfirmation("Senior Fraud Analyst · Applied 3 minutes ago", "https://www.linkedin.com/jobs/view/4012"), true);
  assert.equal(isConfirmation("Thank you for applying", "https://www.linkedin.com/feed/"), false);
  assert.equal(isConfirmation("Applied 3 days ago", "https://www.linkedin.com/jobs/view/4012"), false);
});

const NOW = "2026-12-22T10:00:00.000Z";
const job = (o) => ({ key: "k1", title: "Senior Fraud Analyst", company: "N26", status: "new", statusAt: "2026-12-21T00:00:00Z", listingIds: ["linkedin:4012", "greenhouse:5551234"], ...o });

test("clicking a new role marks it clicked; later statuses untouched", () => {
  assert.equal(markClicked(job(), NOW).status, "clicked");
  assert.equal(markClicked(job(), NOW).statusAt, NOW);
  assert.equal(markClicked(job({ status: "shortlisted" }), NOW), null);
});

test("auto-applied only moves forward from new/clicked/shortlisted", () => {
  const r = markApplied(job({ status: "clicked" }), NOW);
  assert.equal(r.status, "applied"); assert.equal(r.prevStatus, "clicked"); assert.equal(r.appliedAuto, true);
  assert.equal(markApplied(job({ status: "interview" }), NOW), null);
  assert.equal(markApplied(job({ status: "applied" }), NOW), null);
});

test("match by the tab the role was opened in, then by listing id in the URL, then company among recent clicks", () => {
  const jobs = [job(), job({ key: "k2", company: "Bolt", title: "Fraud Analyst", listingIds: ["lever:aaaa-bbbb-cccc"] })];
  assert.equal(matchApplied({ href: "https://x.com/anything", tabJobKey: "k2" }, jobs, []), "k2");
  assert.equal(matchApplied({ href: "https://job-boards.greenhouse.io/n26/jobs/5551234/confirmation" }, jobs, []), "k1");
  assert.equal(matchApplied({ href: "https://www.linkedin.com/jobs/search/?currentJobId=4012" }, jobs, []), "k1");
  assert.equal(matchApplied({ href: "https://jobs.lever.co/bolt/zzzz/thanks", title: "Bolt - Fraud Analyst" }, jobs, [{ key: "k2", at: NOW }]), "k2");
  assert.equal(matchApplied({ href: "https://jobs.lever.co/bolt/zzzz/thanks", title: "Bolt" }, jobs, []), null);
  assert.equal(matchApplied({ href: "https://x.com/12", title: "" }, jobs, []), null);
});
