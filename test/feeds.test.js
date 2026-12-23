import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeHttp, P } from "./helpers.js";
import { remotive, himalayas, remoteok, jobicy, arbeitnow, weworkremotely, workingnomads } from "../extension/src/sources/feeds.js";
import { SOURCES } from "../extension/src/sources/index.js";

const NOW = Date.parse("2026-12-22T12:00:00Z");
const ctx = (o = {}) => ({ profile: P({ keywords: ["product analyst", "data analyst", "fraud analyst"], locations: ["Germany", "Remote worldwide"], ...o }), since: Date.parse("2026-12-15T00:00:00Z"), now: NOW, boards: [] });
async function runAll(src, routes, c = ctx()) {
  const { http, fetchImpl } = fakeHttp(routes);
  const out = []; const fails = [];
  let queue = src.plan(c.profile, c);
  while (queue.length) { const it = queue.shift(); const r = await src.run(it, http, c); out.push(...r.listings); queue.push(...(r.next || [])); if (r.failure) fails.push(r.failure); }
  return { out, fails, calls: fetchImpl.calls.map((x) => x.url) };
}
const brief = (l) => [l.source, l.company, l.title, l.postedDate];

test("all new boards are registered", () => {
  for (const id of ["remotive", "himalayas", "remoteok", "jobicy", "arbeitnow", "weworkremotely", "workingnomads", "hnhiring", "relocateme"]) assert.ok(SOURCES[id], id);
});

test("remote-only boards are skipped when the profile has no remote location", () => {
  const c = ctx({ locations: ["Germany"] });
  for (const s of [remotive, himalayas, remoteok, jobicy, weworkremotely, workingnomads]) assert.deepEqual(s.plan(c.profile, c), [], s.id);
});

test("remotive: two category requests a run, old roles dropped", async () => {
  const { out, calls } = await runAll(remotive, [["remotive.com", [[200, "remotive.json"]]]]);
  assert.equal(calls.length, 2);
  assert.deepEqual(out.map(brief), [["remotive", "Deel", "Senior Product Analyst", "2026-12-21"], ["remotive", "Deel", "Senior Product Analyst", "2026-12-21"]].slice(0, out.length));
  assert.match(out[0].location, /Remote.*Worldwide/); assert.match(out[0].description, /Work from anywhere/);
});

test("himalayas: searched by keyword, unix dates, restrictions in location", async () => {
  const { out, calls } = await runAll(himalayas, [["himalayas.app", [[200, "himalayas.json"]]]]);
  assert.equal(calls.length, 3); assert.match(calls[0], /api\/search\?q=product\+analyst/);
  assert.deepEqual(out.map(brief)[0], ["himalayas", "Hotjar", "Senior Product Analyst", "2026-12-21"]);
  assert.ok(!out.some((l) => l.company === "OldCo"));
  assert.equal(out[0].url, "https://himalayas.app/companies/hotjar/jobs/senior-product-analyst");
});

test("remoteok skips the legal notice element", async () => {
  const { out } = await runAll(remoteok, [["remoteok.com", [[200, "remoteok.json"]]]]);
  assert.deepEqual(out.map(brief)[0], ["remoteok", "Wise", "Senior Data Analyst", "2026-12-21"]);
});

test("jobicy", async () => {
  const { out } = await runAll(jobicy, [["jobicy.com", [[200, "jobicy.json"]]]]);
  assert.deepEqual(out.map(brief)[0], ["jobicy", "Bolt", "Fraud Analyst", "2026-12-21"]);
  assert.match(out[0].location, /EMEA/);
});

test("arbeitnow: visa sponsorship stream marks the description, location filter applies", async () => {
  const { out, calls } = await runAll(arbeitnow, [["arbeitnow.com", [[200, "arbeitnow.json"]]]], ctx({ locations: ["Berlin"] }));
  assert.ok(calls.some((u) => u.includes("visa_sponsorship=true")));
  const visa = out.find((l) => l.company === "N26");
  assert.match(visa.description, /visa sponsorship/i);
  assert.ok(!out.some((l) => l.company === "Acme"));
});

test("we work remotely: RSS parsed without a DOM, company split from title", async () => {
  const { out } = await runAll(weworkremotely, [["weworkremotely.com", [[200, "wwr.xml"]]]]);
  assert.deepEqual(out.map(brief)[0], ["weworkremotely", "Doximity", "Senior Product Analyst & Insights", "2026-12-21"]);
  assert.match(out[0].location, /Anywhere in the World/); assert.match(out[0].description, /SQL & Amplitude/);
  assert.ok(!out.some((l) => l.company === "OldCo"));
});

test("working nomads", async () => {
  const { out } = await runAll(workingnomads, [["workingnomads.com", [[200, "workingnomads.json"]]]]);
  assert.deepEqual(out.map(brief)[0], ["workingnomads", "YNAB", "Risk Analyst", "2026-12-21"]);
});

test("a changed format is reported, not swallowed", async () => {
  const { fails } = await runAll(jobicy, [["jobicy.com", [[200, "<html>blocked</html>"]]]]);
  assert.match(fails[0], /jobicy/);
});

import { hnhiring, relocateme } from "../extension/src/sources/feeds.js";

test("HN who is hiring: latest thread, top-level posts only, role picked from the header, visa noted", async () => {
  const c = ctx({ locations: ["United Kingdom", "Remote worldwide"] });
  const { out, calls } = await runAll(hnhiring, [["tags=story", [[200, "hn-stories.json"]]], ["tags=comment", [[200, "hn-comments.json"]]]], c);
  assert.ok(calls.some((u) => /story_50716606/.test(u)));
  const monzo = out.filter((l) => l.company === "Monzo");
  assert.deepEqual(monzo.map((l) => l.title).sort(), ["Lead Data Analyst", "Senior Product Analyst"]);
  assert.equal(monzo[0].url, "https://news.ycombinator.com/item?id=50741134");
  assert.match(monzo[0].description, /Visa sponsorship is available/);
  assert.ok(!out.some((l) => l.company === "Acme"));       // no matching role words
  assert.ok(!out.some((l) => /remote\?/.test(l.title)));    // replies ignored
  const ramp = out.find((l) => l.company === "Ramp");
  assert.equal(ramp.title, "Fraud Analyst"); assert.match(ramp.location, /Remote/);
});

test("relocate.me: listings from the page, no date, relocation noted when described", async () => {
  const c = ctx({ locations: ["Netherlands", "Germany"] });
  const { http } = fakeHttp([["page=", [[200, "<html></html>"]]], ["relocate.me", [[200, "relocate.html"]]]]);
  let out = [];
  for (const it of relocateme.plan(c.profile, c)) out.push(...(await relocateme.run(it, http, c)).listings);
  assert.deepEqual(out.map((l) => [l.company, l.title, l.location]), [["Catawiki", "Senior Data Analyst", "Amsterdam, Netherlands"], ["N26", "Product Analyst", "Berlin, Germany"]]);
  assert.equal(out[0].url, "https://relocate.me/netherlands/amsterdam/catawiki/senior-data-analyst-10310");
  const { http: h2 } = fakeHttp([["relocate.me", [[200, "<html><main><h1>Senior Data Analyst</h1><p>SQL, dbt. We pay for your move.</p></main></html>"]]]]);
  const desc = await relocateme.describe(out[0], h2);
  assert.match(desc, /SQL, dbt/); assert.match(desc, /relocation support/i);
});
