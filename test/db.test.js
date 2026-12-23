import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../extension/src/store/db.js";

let n = 0;
const fresh = () => openDb(`t${n++}`);

test("enqueue is idempotent and batches oldest first", async () => {
  const db = await fresh();
  const it = (id) => ({ id, runId: "r1", profileId: "p", source: "linkedin", kind: "search", params: {} });
  await db.enqueue("r1", [it("a"), it("b")]);
  await db.enqueue("r1", [it("a")]);
  assert.equal(await db.queueCount("r1"), 2);
  const batch = await db.takeBatch("r1", 10);
  assert.deepEqual(batch.map((x) => x.id), ["a", "b"]);
  await db.complete("a");
  assert.equal(await db.queueCount("r1"), 1);
  assert.equal(await db.queueCount("r1", "p", "linkedin"), 1);
});

test("jobs, listings, checkpoints round trip", async () => {
  const db = await fresh();
  await db.putJob({ key: "k1", title: "A", profileIds: ["p"], score: 3 });
  await db.putListing({ id: "linkedin:1", jobKey: "k1" });
  assert.equal((await db.getJob("k1")).title, "A");
  assert.equal((await db.listingsFor("k1")).length, 1);
  await db.setCheckpoint("p", "linkedin", "2026-12-20T00:00:00Z", "h1");
  assert.deepEqual(await db.getCheckpoint("p", "linkedin"), { id: "p|linkedin", at: "2026-12-20T00:00:00Z", hash: "h1" });
  assert.equal(await db.getCheckpoint("p", "boards"), null);
});

test("settings, profiles, boards, applied, runs", async () => {
  const db = await fresh();
  await db.setMeta("settings", { a: 1 });
  assert.deepEqual(await db.getMeta("settings"), { a: 1 });
  await db.putProfile({ id: "p1", name: "X" });
  assert.equal((await db.getProfiles()).length, 1);
  await db.replaceBoards([{ kind: "greenhouse", slug: "n26", name: "N26" }]);
  assert.equal((await db.getBoards())[0].id, "greenhouse|n26");
  await db.replaceApplied([{ company: "Bolt", role: "Analyst" }]);
  assert.equal((await db.getApplied()).length, 1);
  await db.putRun({ id: "r1", startedAt: "2026-12-22T06:30:00Z" });
  await db.putRun({ id: "r2", startedAt: "2026-12-22T14:30:00Z" });
  assert.deepEqual((await db.getRuns(5)).map((r) => r.id), ["r2", "r1"]);
});

test("export then import into a new db is identical", async () => {
  const a = await fresh();
  await a.putJob({ key: "k1", title: "A" }); await a.setMeta("settings", { x: 1 }); await a.putProfile({ id: "p1", name: "P" });
  const dump = await a.exportAll();
  const b = await fresh();
  await b.importAll(dump);
  assert.deepEqual(await b.exportAll(), dump);
});
