import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseUk, parseNl, parseUs, buildIndex, matchCompany, sponsorSignal, rows } from "../extension/src/core/sponsors.js";
import { DEFAULT_WEIGHTS as W } from "../extension/src/core/defaults.js";
const F = (f) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), "utf8");

test("csv reader handles quotes and commas", () => {
  assert.deepEqual(rows('a,b\n"x, y","he said ""hi"""\r\n'), [["a", "b"], ["x, y", 'he said "hi"']]);
});

test("UK register keeps worker routes", () => {
  const names = parseUk(F("uk_register.csv"));
  assert.ok(names.includes("WISE PAYMENTS LIMITED"));
  assert.ok(!names.includes("Happy Farm, The"));
});

test("NL register from the HTML table", () => {
  assert.deepEqual(parseNl(F("nl_register.html")), ['"Aa-Dee" Machinefabriek en Staalbouw Nederland B.V.', "Booking.com B.V.", "Adyen N.V."]);
  assert.throws(() => parseNl("<html>maintenance</html>"), /format changed/);
});

test("US H-1B: approvals summed, zero-approval employers dropped", () => {
  assert.deepEqual(parseUs(F("us_h1b.csv")), [["STRIPE, INC.", 160], ["RAMP BUSINESS CORPORATION", 12]]);
});

test("matching: exact, starts-with, and no match when the name is too common", () => {
  const uk = buildIndex(parseUk(F("uk_register.csv")));
  assert.equal(matchCompany("Monzo", uk).how, "starts");
  assert.equal(matchCompany("Monzo Bank", uk).how, "exact");
  assert.equal(matchCompany("Wise", uk).how, "starts");
  assert.equal(matchCompany("Bolt", uk), null);          // four different "Bolt ..." companies: ambiguous
  assert.equal(matchCompany("Revolut", uk), null);
});

test("signal only for jobs in the register's country, never at home", () => {
  const idx = { uk: buildIndex(parseUk(F("uk_register.csv"))), nl: buildIndex(parseNl(F("nl_register.html"))), us: buildIndex(parseUs(F("us_h1b.csv"))) };
  const IN = { country: "India" };
  assert.equal(sponsorSignal({ company: "Monzo Bank", location: "London, England, United Kingdom" }, idx, IN, W).points, 2);
  assert.equal(sponsorSignal({ company: "Wise", location: "London" }, idx, IN, W).points, 1);
  assert.equal(sponsorSignal({ company: "Monzo", location: "Berlin, Germany" }, idx, IN, W), null);
  assert.equal(sponsorSignal({ company: "Monzo", location: "London" }, idx, { country: "United Kingdom" }, W), null);
  assert.match(sponsorSignal({ company: "Booking.com", location: "Amsterdam" }, idx, IN, W).signal, /Netherlands/);
  assert.match(sponsorSignal({ company: "Stripe", location: "New York, NY, US" }, idx, IN, W).signal, /160 H-1B/);
});

import "fake-indexeddb/auto";
import { openDb } from "../extension/src/store/db.js";
import { refreshRegisters, loadIndexes } from "../extension/src/sync/registers.js";
import { fakeHttp } from "./helpers.js";

test("refresh downloads each register, skips your own country, keeps old copy on failure", async () => {
  const db = await openDb("reg1");
  const { http } = fakeHttp([
    ["gov.uk/government", [[200, '<a href="https://assets.publishing.service.gov.uk/media/abc/SP_-_Worker_Register_-_2026-12-21.csv">CSV</a>']]],
    ["assets.publishing", [[200, "uk_register.csv"]]],
    ["ind.nl", [[200, "nl_register.html"]]],
    ["h1b-employer-data-hub-files", [[200, '<a href="/sites/default/files/document/data/h1b_datahubexport-2022.csv">22</a><a href="/sites/default/files/document/data/h1b_datahubexport-2023.csv">23</a>']]],
    ["h1b_datahubexport-2023", [[200, "us_h1b.csv"]]],
  ]);
  const r = await refreshRegisters(db, http, { home: { country: "India" } });
  assert.match(r.uk, /sponsors/); assert.equal(r.nl, "3 sponsors"); assert.equal(r.us, "2 sponsors");
  const idx = await loadIndexes(db);
  assert.ok(idx.uk && idx.nl && idx.us);
  assert.equal((await refreshRegisters(db, http, { home: { country: "India" } })).uk, "fresh");
  const { http: bad } = fakeHttp([["ind.nl", [[503, ""]]]]);
  const r2 = await refreshRegisters(db, bad, { force: true, home: { country: "Netherlands" } });
  assert.match(r2.nl, /own country/);
  assert.match(r2.uk, /error/);
  assert.equal((await db.getMeta("register.uk")).count > 0, true);   // last good copy kept
});
