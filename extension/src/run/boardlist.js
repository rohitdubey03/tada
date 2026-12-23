import { SEED_BOARDS, BOARDS_VERSION, ADDED, RETIRED } from "../core/seed_boards.js";

// Bring a saved list up to date once per list version: drop addresses that died, add new ones.
// Boards you added or switched off stay as they are.
export async function updateBoards(db) {
  const saved = await db.getBoards();
  if (!saved.length) { await db.replaceBoards(SEED_BOARDS); await db.setMeta("boardsVersion", BOARDS_VERSION); return; }
  if (((await db.getMeta("boardsVersion")) || 1) >= BOARDS_VERSION) return;
  const id = (b) => `${b.kind}|${b.slug}`, retired = new Set(RETIRED), added = new Set(ADDED);
  const kept = saved.filter((b) => !retired.has(id(b))), have = new Set(kept.map(id));
  await db.replaceBoards([...kept, ...SEED_BOARDS.filter((b) => added.has(id(b)) && !have.has(id(b)))]);
  await db.setMeta("boardsVersion", BOARDS_VERSION);
}
