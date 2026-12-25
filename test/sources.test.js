import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeHttp, P } from "./helpers.js";
import { linkedin, linkedinParams } from "../extension/src/sources/linkedin.js";
import { boards } from "../extension/src/sources/boards.js";
import { workable } from "../extension/src/sources/workable.js";
import { remoterocketship } from "../extension/src/sources/remoterocketship.js";

const SINCE = Date.parse("2026-12-15T00:00:00Z");
const NOW = Date.parse("2026-12-22T12:00:00Z");
const ctx = (profile, extra = {}) => ({ profile, since: SINCE, now: NOW, boards: [], ...extra });

test("linkedin plan ids stable and params", () => {
  const p = P({ keywords: ["fraud"], locations: ["Germany", "Remote worldwide"] });
  const a = linkedin.plan(p, ctx(p)).map((i) => i.id), b = linkedin.plan(p, ctx(p)).map((i) => i.id);
  assert.deepEqual(a, b); assert.equal(a.length, 2);
  assert.deepEqual(linkedinParams("Remote worldwide"), { geoId: "92000000", f_WT: "2" });
  assert.deepEqual(linkedinParams("Remote India"), { location: "India", f_WT: "2" });
  assert.deepEqual(linkedinParams("Germany"), { location: "Germany" });
});

test("linkedin parses cards", async () => {
  const { http } = fakeHttp([["seeMoreJobPostings", [[200, "linkedin_search.html"]]]]);
  const p = P({ keywords: ["fraud"] });
  const [item] = linkedin.plan(p, ctx(p));
  const r = await linkedin.run(item, http, ctx(p));
  assert.equal(r.listings.length, 3);
  const l = r.listings[0];
  assert.deepEqual([l.sourceId, l.title, l.company, l.location, l.postedDate, l.url],
    ["4502723386", "Senior Fraud Risk Management Analyst", "N26", "Berlin, Berlin, Germany", "2026-12-19", "https://www.linkedin.com/jobs/view/4502723386"]);
  assert.equal(r.listings[1].title, "Senior Data Analyst & Product");
  assert.equal(r.failure, undefined);
});

test("linkedin 429 twice is a failure, not a throw", async () => {
  const { http, clock } = fakeHttp([["seeMoreJobPostings", [429, 429, 429]]]);
  const p = P({ keywords: ["fraud"] });
  const r = await linkedin.run(linkedin.plan(p, ctx(p))[0], http, ctx(p));
  assert.deepEqual(r.listings, []); assert.match(r.failure, /429/); assert.ok(clock.slept.includes(15000));
});

test("pacing three seconds on linkedin", async () => {
  const { http, clock } = fakeHttp([["seeMoreJobPostings", [[200, ""]]]]);
  const p = P({ keywords: ["a", "b"] });
  for (const it of linkedin.plan(p, ctx(p))) await linkedin.run(it, http, ctx(p));
  assert.ok(clock.slept.reduce((a, b) => a + b, 0) >= 3000);
});

test("credentials omitted on job-site requests", async () => {
  const { http, fetchImpl } = fakeHttp([["seeMoreJobPostings", [[200, ""]]]]);
  const p = P();
  await linkedin.run(linkedin.plan(p, ctx(p))[0], http, ctx(p));
  assert.equal(fetchImpl.calls[0].opts.credentials, "omit");
});

test("malformed page is a failure, not a crash", async () => {
  const { http } = fakeHttp([["seeMoreJobPostings", [[200, "<html><body>Please verify you are human</body></html>"]]]]);
  const p = P();
  const r = await linkedin.run(linkedin.plan(p, ctx(p))[0], http, ctx(p));
  assert.deepEqual(r.listings, []); assert.match(r.failure, /unreadable page/);
});

test("linkedin description", async () => {
  const { http } = fakeHttp([["jobPosting/", [[200, "linkedin_posting.html"]]]]);
  const d = await linkedin.describe({ sourceId: "4502723386" }, http);
  assert.match(d, /relocation package with visa support/); assert.doesNotMatch(d, /Show more/);
});

test("boards greenhouse ashby lever workable", async () => {
  const { http } = fakeHttp([["greenhouse", [[200, "greenhouse.json"]]], ["ashbyhq", [[200, "ashby.json"]]],
    ["lever.co", [[200, "lever.json"]]], ["workable.com/api/v3", [[200, "workable_account.json"]]]]);
  const bl = [{ name: "Prospa", kind: "greenhouse", slug: "prospa" }, { name: "X", kind: "ashby", slug: "x" },
    { name: "Nord", kind: "lever", slug: "nord" }, { name: "Hyra", kind: "workable", slug: "hyra" }];
  const p = P({ locations: ["Australia", "Germany", "Remote worldwide", "Remote Europe"] });
  const c = ctx(p, { boards: bl });
  const items = boards.plan(p, c);
  assert.equal(items.length, 4);
  const all = [];
  for (const it of items) all.push(...(await boards.run(it, http, c)).listings);
  const got = all.map((l) => `${l.source}:${l.title}`).sort();
  assert.deepEqual(got, ["ashby:Senior Product Analyst", "greenhouse:Account Executive", "greenhouse:Senior Fraud Analyst", "lever:Fraud Analyst", "workable:Senior Data Analyst"]);
  const gh = all.find((l) => l.title === "Senior Fraud Analyst");
  assert.match(gh.description, /Visa sponsorship is available/); assert.equal(gh.company, "Prospa");
});

test("board 404 is a failure naming the board", async () => {
  const { http } = fakeHttp([["greenhouse", [404]]]);
  const p = P(); const c = ctx(p, { boards: [{ name: "Gone", kind: "greenhouse", slug: "gone" }] });
  const r = await boards.run(boards.plan(p, c)[0], http, c);
  assert.deepEqual(r.listings, []); assert.match(r.failure, /Gone/);
});

test("workable search keeps profile locations", async () => {
  const { http } = fakeHttp([["jobs.workable.com/api/v1/jobs", [[200, "workable_search.json"]]]]);
  const p = P({ keywords: ["product analyst"] });
  const r = await workable.run(workable.plan(p, ctx(p))[0], http, ctx(p));
  assert.deepEqual(r.listings.map((l) => [l.company, l.title]), [["Hyra", "Senior Product Analyst"]]);
});

test("remote rocketship recent only", async () => {
  const { http } = fakeHttp([["remoterocketship", [[200, "remoterocketship.html"]]]]);
  const p = P({ keywords: ["product analyst"], locations: ["Remote worldwide"] });
  const items = remoterocketship.plan(p, ctx(p));
  const r = await remoterocketship.run(items[0], http, ctx(p));
  assert.deepEqual(r.listings.map((l) => [l.company, l.title, l.postedDate]), [["Genesis Tech", "Middle/Senior Product Analyst", "2026-12-19"]]);
});
