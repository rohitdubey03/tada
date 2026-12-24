import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../extension/src/store/db.js";
import { loadVisaList, visaRolesFor, filterVisa, visaScope, saveVisaRole } from "../extension/src/core/visalist.js";
import { getSettings } from "../extension/src/run/orchestrator.js";
import { P } from "./helpers.js";

const R = (o) => ({ source: "greenhouse", sourceId: "1", title: "Data Analyst", company: "Monzo", location: "London, UK", url: "https://x.com/1", posted: "2026-12-20", country: "united-kingdom", family: "data-analyst", pay: "", group: "unstated", registered: "Monzo Ltd", ...o });
const file = (roles, o = {}) => async () => ({ status: 200, json: async () => ({ updated: "2026-12-23T00:00:00Z", roles, ...o }) });
const T = Date.parse("2026-12-23T10:00:00Z");

test("downloads at most hourly, keeps the last copy when offline, drops bad links", async () => {
  const db = await openDb("vl1"); let n = 0;
  const f = async () => { n++; return file([R({}), R({ url: "javascript:alert(1)" }), R({ country: "mars" })])(); };
  assert.equal((await loadVisaList(db, f, T)).roles.length, 1);
  await loadVisaList(db, f, T + 60e3); assert.equal(n, 1);
  const off = await loadVisaList(db, async () => { throw new Error("offline"); }, T + 2 * 36e5);
  assert.equal(off.failed, true); assert.equal(off.roles.length, 1);
  assert.equal((await loadVisaList(await openDb("vl2"), file([R({})], { sample: true }), T)).roles.length, 0, "never sample data");
});

test("your matches first, and nothing for a country you can already work in", () => {
  const list = { roles: [R({ title: "Designer", posted: "2026-12-22" }), R({}), R({ country: "netherlands", location: "Amsterdam" })] };
  const p = P({ keywords: ["data analyst"], active: true });
  assert.equal(visaRolesFor(list, { home: { country: "India" }, profiles: [p] })[0].title, "Data Analyst");
  assert.deepEqual(visaRolesFor(list, { home: { country: "Germany" }, profiles: [p] }).map((r) => r.country), ["united-kingdom", "united-kingdom"]);
});

test("filters", () => {
  const l = [R({}), R({ group: "check", pay: "£50k" }), R({ country: "netherlands", company: "Adyen" })];
  assert.equal(filterVisa(l, { country: "united-kingdom", sponsor: "yes" }).length, 1); assert.equal(filterVisa(l, { pay: "yes" }).length, 1); assert.equal(filterVisa(l, { q: "ady" }).length, 1);
  assert.equal(filterVisa(l, { days: "1" }, T).length, 0);
});

test("saving adds it shortlisted once and never resets an existing role", async () => {
  const db = await openDb("vl3"), ctx = { settings: await getSettings(db), profiles: [P({ keywords: ["data analyst"], active: true })] };
  const j = await saveVisaRole(db, R({}), ctx);
  assert.equal(j.status, "shortlisted"); assert.deepEqual(j.listingIds, ["greenhouse:1"]);
  await db.putJob({ ...j, status: "applied" });
  assert.equal((await saveVisaRole(db, R({}), ctx)).status, "applied"); assert.equal((await db.allJobs()).length, 1);
});

test("opens on your roles; similar means the same kind of work", () => {
  const p = P({ keywords: ["product analyst", "bi engineer", "risk analytics"], excludeTitle: ["intern"], active: true });
  const l = visaRolesFor({ roles: ["Product Analyst", "Treasury Analyst", "Software Engineer", "Analyst Intern", "Data Scientist"].map((title) => R({ title })) }, { home: { country: "India" }, profiles: [p] });
  const t = (scope) => filterVisa(l, { scope }).map((r) => r.title);
  assert.deepEqual(t("mine"), ["Product Analyst"]); assert.deepEqual(t("close"), ["Product Analyst", "Treasury Analyst"]); assert.equal(t("all").length, 5);
  assert.equal(visaScope(l), "mine"); assert.equal(visaScope(l.filter((r) => !r.match)), "close"); assert.equal(visaScope([]), "mine");
});
