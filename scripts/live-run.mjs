// node scripts/live-run.mjs   Two real runs (every source but LinkedIn) into a throwaway database, to check the whole path on live data.
import "fake-indexeddb/auto";
import { openDb } from "../extension/src/store/db.js";
import { createHttp } from "../extension/src/sources/http.js";
import { SOURCES } from "../extension/src/sources/index.js";
import { SEED_BOARDS } from "../extension/src/core/seed_boards.js";
import { starterFor, STARTER_PROFILE } from "../extension/src/core/defaults.js";
import { validateProfile } from "../extension/src/core/profile.js";
import { startRun, tick } from "../extension/src/run/orchestrator.js";
import { rescoreAll } from "../extension/src/run/rescore.js";
import { roleId } from "../extension/src/core/dedupe.js";
const d = await openDb(), home = { country: "India" }, { linkedin, ...sources } = SOURCES, http = createHttp();
await d.setMeta("settings", { home }); await d.replaceBoards(SEED_BOARDS);
await d.putProfile(validateProfile({ ...starterFor(home), id: "a", keywords: [...STARTER_PROFILE.keywords, "data scientist"] }).profile);
await d.putProfile(validateProfile({ ...starterFor(home), id: "b", name: "Backend", keywords: ["backend engineer"] }).profile);
for (let i = 0; i < 2; i++) {
  const deps = { sources, http, now: () => Date.now(), clock: () => Date.now() }, t = Date.now(); await startRun(d, deps); let r; do r = await tick(d, deps, 6e4); while (!r.done);
  const jobs = await d.allJobs(), ids = jobs.map((j) => roleId(j.company, j.title, j.location)).filter(Boolean);
  console.log(`\nRUN ${i + 1}: ${Math.round((Date.now() - t) / 1000)}s, ${r.summary.newJobs} new, ${jobs.length} saved, ${ids.length - new Set(ids).size} copies of the same role, unread ${jobs.filter((j) => !j.analysis.read).length}`);
  for (const p of Object.values(r.run.perSource)) console.log(p.profileId, p.source, `${p.done}/${p.queued}`, "seen", p.listings, "new", p.newJobs, p.failures.slice(0, 2).join(" ; "));
}
await rescoreAll(d); const jobs = (await d.allJobs()).sort((a, b) => b.score - a.score); console.log("set aside after re-scoring:", jobs.filter((j) => j.offTarget).length, "(should be 0)");
for (const j of [...jobs.slice(0, 40), ...jobs.slice(-15)]) console.log(j.score, "|", j.title, "|", j.company, "|", j.location.slice(0, 50), "|", j.postedDate, "|", j.breakdown.map((b) => `${b.points > 0 ? "+" : ""}${b.points} ${b.signal}`).join("; ").slice(0, 200));
