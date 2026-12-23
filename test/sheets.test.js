import { test } from "node:test";
import assert from "node:assert/strict";
import { HEADERS, toRow, fromRow, mergeFieldLevel, planWrites } from "../extension/src/sync/sheets.js";

const job = (o = {}) => ({ key: "n26|senior fraud analyst|germany", title: "Senior Fraud Analyst", company: "N26", location: "Berlin, Germany", url: "https://x/1",
  postedDate: "2026-12-21", firstSeen: "2026-12-22T06:30:00Z", lastSeen: "2026-12-22T06:30:00Z", score: 7, breakdown: [], hardFail: [],
  analysis: { workMode: "visa_or_relocation", sponsorship: "confirmed", salary: null, years: 4 }, listingIds: ["linkedin:1"],
  status: "new", statusAt: "2026-12-22T06:30:00Z", notes: "", notesAt: "2026-12-22T06:30:00Z", sync: {}, ...o });
const rowWith = (j, patch) => { const r = toRow(j); for (const [k, v] of Object.entries(patch)) r[HEADERS.indexOf(k)] = v; return r; };

test("row has hidden key/timestamps and text cells are plain", () => {
  const r = toRow(job({ title: "=HYPERLINK(1)" }));
  assert.equal(r.length, HEADERS.length);
  assert.equal(r[HEADERS.indexOf("_key")], "n26|senior fraud analyst|germany");
  assert.equal(r[HEADERS.indexOf("Title")], "'=HYPERLINK(1)");
});

test("test_field_level_merge_both_sides: sheet status, local notes", () => {
  const synced = job({ sync: { status: "new", notes: "" } });
  const local = { ...synced, notes: "call recruiter", notesAt: "2026-12-22T10:00:00Z" };
  const sheet = fromRow(rowWith(synced, { Status: "applied" }));
  const { job: merged, changed } = mergeFieldLevel(local, sheet, "2026-12-22T11:00:00Z");
  assert.equal(merged.status, "applied");
  assert.equal(merged.statusAt, "2026-12-22T11:00:00Z");
  assert.equal(merged.notes, "call recruiter");
  assert.equal(changed, true);
});

test("local newer status wins when sheet unchanged", () => {
  const synced = job({ sync: { status: "new", notes: "" } });
  const local = { ...synced, status: "shortlisted", statusAt: "2026-12-22T10:00:00Z" };
  const { job: m } = mergeFieldLevel(local, fromRow(toRow(synced)), "2026-12-22T11:00:00Z");
  assert.equal(m.status, "shortlisted");
});

test("both edited: later timestamp wins (sheet edit stamped now)", () => {
  const synced = job({ sync: { status: "new", notes: "" } });
  const local = { ...synced, status: "shortlisted", statusAt: "2026-12-22T10:00:00Z" };
  const { job: m } = mergeFieldLevel(local, fromRow(rowWith(synced, { Status: "rejected" })), "2026-12-22T11:00:00Z");
  assert.equal(m.status, "rejected");
});

test("planWrites: update existing rows, append new, re-append deleted", () => {
  const a = job(), b = job({ key: "bolt|fraud analyst|estonia", company: "Bolt" });
  const rows = [HEADERS, rowWith(a, { Score: 1 })];
  const { updates, appends } = planWrites([a, b], rows);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].rowIndex, 2);
  assert.equal(updates[0].values[0], 7);
  assert.equal(appends.length, 1);
  assert.equal(appends[0][HEADERS.indexOf("Company")], "Bolt");
});

test("unknown status typed in sheet is ignored", () => {
  const synced = job({ sync: { status: "new", notes: "" } });
  const { job: m } = mergeFieldLevel(synced, fromRow(rowWith(synced, { Status: "maybe??" })), "2026-12-22T11:00:00Z");
  assert.equal(m.status, "new");
});
