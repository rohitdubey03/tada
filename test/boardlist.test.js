import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../extension/src/store/db.js";
import { updateBoards } from "../extension/src/run/boardlist.js";
import { SEED_BOARDS, RETIRED, ADDED } from "../extension/src/core/seed_boards.js";

test("the built-in list has no duplicates or retired addresses", () => {
  const ids = SEED_BOARDS.map((b) => `${b.kind}|${b.slug}`);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(!ids.some((i) => RETIRED.includes(i)));
  assert.ok(ADDED.every((i) => ids.includes(i)));
});

test("an old list is updated once and keeps your own choices", async () => {
  const db = await openDb("bl1"), [kind, slug] = RETIRED[0].split("|");
  await db.replaceBoards([{ name: "Dead", kind, slug }, { name: "N26", kind: "greenhouse", slug: "n26", enabled: false }, { name: "Mine", kind: "lever", slug: "mine" }]);
  await updateBoards(db);
  let b = await db.getBoards();
  assert.ok(!b.some((x) => x.name === "Dead")); assert.ok(b.some((x) => x.name === "Mine")); assert.equal(b.find((x) => x.slug === "n26").enabled, false);
  assert.equal(b.length, 2 + ADDED.length);
  await db.replaceBoards(b.slice(0, 3)); await updateBoards(db);
  assert.equal((await db.getBoards()).length, 3, "boards you remove don't come back");
});
