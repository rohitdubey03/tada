import { test } from "node:test";
import assert from "node:assert/strict";
import { fillAllowed } from "../extension/src/core/fillhosts.js";

test("autofill data goes to known application sites, or to a tab the user picked from the popup", () => {
  assert.ok(fillAllowed("https://job-boards.greenhouse.io/monzo/jobs/1", 4, []));
  assert.ok(fillAllowed("https://jobs.ashbyhq.com/deel/abc/application", 4, []));
  assert.ok(fillAllowed("https://jobs.eu.lever.co/x/1/apply", 4, []));
  assert.ok(!fillAllowed("https://evil-greenhouse.io.example.com/", 4, []));
  assert.ok(!fillAllowed("https://acme.wd3.myworkdayjobs.com/en-US/careers/job/1", 4, []), "not unless picked");
  assert.ok(fillAllowed("https://acme.wd3.myworkdayjobs.com/en-US/careers/job/1", 4, [4]));
  assert.ok(!fillAllowed("https://acme.com/careers", 5, [4]), "only the tab that was picked");
  assert.ok(!fillAllowed("not a url", 4, []));
});
