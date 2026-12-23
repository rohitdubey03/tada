import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../extension/src/store/db.js";
import { startRun, tick } from "../extension/src/run/orchestrator.js";
import { boards } from "../extension/src/sources/boards.js";
import { runProblems } from "../extension/src/ui/viewmodel.js";
import { fakeHttp, P } from "./helpers.js";

test("a career page that's gone isn't a problem, and is switched off after three runs in a row", async () => {
  const db = await openDb("gb1"), p = P({ active: true }); p.id ||= "p1"; await db.putProfile(p);
  await db.replaceBoards([{ name: "Dead", kind: "greenhouse", slug: "dead" }, { name: "N26", kind: "greenhouse", slug: "n26" }]);
  let t = Date.parse("2026-12-24T00:00:00Z"), dead = 404;
  const go = async () => { t += 36e5; const { http } = fakeHttp([["boards/dead", [[dead, '{"jobs":[]}']]], ["boards/n26", [[200, '{"jobs":[]}']]]]); const deps = { sources: { boards }, http, now: () => t, clock: () => 0 }; await startRun(db, deps); return (await tick(db, deps, 1e9)).run; };
  const get = async () => (await db.getBoards()).find((b) => b.slug === "dead");
  let r = await go(); assert.deepEqual(r.summary.failures, []); assert.deepEqual(runProblems(r).gone, ["Dead"]); assert.ok(await db.getCheckpoint(p.id, "boards"));
  await go(); assert.equal((await get()).misses, 2); assert.notEqual((await get()).enabled, false);
  dead = 200; await go(); assert.equal((await get()).misses, undefined, "it came back: start counting again");
  dead = 404; await go(); await go(); await go(); assert.equal((await get()).enabled, false);
  r = await go(); assert.deepEqual(runProblems(r).gone, [], "no longer checked"); assert.notEqual((await db.getBoards()).find((b) => b.slug === "n26").enabled, false);
});
test("older runs: the wall of 404s becomes one line, other errors stay", () => {
  const x = runProblems({ summary: { failures: ["boards: Maze (ashby/maze): Error: HTTP 404", "boards: Tink (ashby/tink): Error: HTTP 404", "boards: N26 (greenhouse/n26): Error: HTTP 500"] } });
  assert.deepEqual(x.gone, ["Maze", "Tink"]); assert.equal(x.problems.length, 1);
});
