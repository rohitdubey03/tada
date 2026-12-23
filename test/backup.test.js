import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { openDb } from "../extension/src/store/db.js";
import { exportBackup, validateBackup, importBackup, parseTracker } from "../extension/src/backup.js";

let n = 0;
test("backup round trip", async () => {
  const a = await openDb(`b${n++}`);
  await a.putJob({ key: "k", title: "T" }); await a.setMeta("settings", { x: 1 }); await a.putProfile({ id: "p", name: "P" });
  const bk = await exportBackup(a);
  assert.equal(bk.version, 1);
  assert.deepEqual(validateBackup(JSON.parse(JSON.stringify(bk))), []);
  const b = await openDb(`b${n++}`);
  await importBackup(b, bk);
  assert.equal((await b.getJob("k")).title, "T");
  assert.deepEqual(await b.getMeta("settings"), { x: 1 });
});

test("invalid backup names the field", () => {
  assert.deepEqual(validateBackup({ version: 1, jobs: "x", profiles: [] }), ["jobs must be a list"]);
  assert.match(validateBackup({ hello: 1 })[0], /not a tada backup/);
});

test("tracker xlsx with Company/Role", () => {
  const ws = XLSX.utils.aoa_to_sheet([["Date", "company ", "Role", "Status"], ["1", "Bolt", "Fraud Analyst", "Rejected"], ["2", "Bolt", "Fraud Analyst", "x"], ["3", "", "", ""]]);
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Apps");
  const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  assert.deepEqual(parseTracker(buf, "t.xlsx"), [{ company: "Bolt", role: "Fraud Analyst", outcome: "negative" }]);
});

test("csv with Job Title header and quoted commas", () => {
  assert.deepEqual(parseTracker('Company Name,Job Title\n"Acme, Inc",Product Analyst\n', "t.csv"), [{ company: "Acme, Inc", role: "Product Analyst", outcome: "pending" }]);
});

test("missing columns explained", () => {
  assert.throws(() => parseTracker("a,b\n1,2\n", "t.csv"), /Company/);
});

test("tracker outcome column is read, and the best outcome wins for repeats", () => {
  const rows = parseTracker("Company,Role,Status\nBolt,Fraud Analyst,Rejected\nBolt,Fraud Analyst,Interview\nWise,Data Analyst,\n", "t.csv");
  assert.deepEqual(rows, [{ company: "Bolt", role: "Fraud Analyst", outcome: "positive" }, { company: "Wise", role: "Data Analyst", outcome: "pending" }]);
});
