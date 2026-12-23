import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { withApplyLink } from "../extension/src/core/direct.js";
const ctx = { URL }; ctx.globalThis = ctx; vm.runInNewContext(readFileSync("extension/content/linkedin-apply.js", "utf8"), ctx);
const { unwrap, findApply, jobId } = ctx.__tadaApply;
const go = (u) => `https://www.linkedin.com/safety/go/?url=${encodeURIComponent(u)}&urlhash=x&mt=y`;
const A = (href, label, svg) => ({ href, getAttribute: () => label, querySelector: () => svg });
const doc = (...l) => ({ querySelectorAll: () => l });

test("reads the employer's address out of LinkedIn's wrapper, keeping its own parameters", () => {
  assert.equal(unwrap(go("https://acme.com/jobs/1?utm_source=linkedin&a=2")), "https://acme.com/jobs/1?utm_source=linkedin&a=2");
  for (const bad of [go("javascript:alert(1)"), go("https://www.linkedin.com/jobs/1"), "https://evil.com/safety/go/?url=https%3A%2F%2Fa.com", "https://www.linkedin.com/safety/go/", "x"]) assert.equal(unwrap(bad), null, bad);
});
test("picks the Apply button, not links in the job text", () => {
  const text = A(go("https://blog.com/"), null, null), btn = A(go("https://acme.com/1"), "Apply on company website", {});
  assert.equal(findApply(doc(text, btn)), "https://acme.com/1");
  assert.equal(findApply(doc(text, A(go("https://acme.com/1"), "Auf Unternehmenswebsite bewerben", {}))), "https://acme.com/1", "other languages");
  assert.equal(findApply(doc(text)), null); assert.equal(findApply(doc()), null, "Easy Apply");
});
test("job id from both address styles", () => { assert.equal(jobId("https://www.linkedin.com/jobs/view/4504802170/?x=1"), "4504802170"); assert.equal(jobId("https://www.linkedin.com/jobs/view/data-analyst-at-x-4504802170"), "4504802170"); });
test("the role links to the employer from then on", () => {
  const urls = new Map([["linkedin:1", "https://www.linkedin.com/jobs/view/1"]]), j = { listingIds: ["linkedin:1"], url: urls.get("linkedin:1"), apply: null };
  const n = withApplyLink(j, "https://acme.com/1", urls); assert.equal(n.url, "https://acme.com/1");
  assert.equal(withApplyLink(n, "https://acme.com/1", urls), null);
});
