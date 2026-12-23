// Recompute the personal points (past replies, watchlist, likeness to roles you picked) on every saved role, after the tracker or
// the watchlist changes. Listing-based points are left as they were.
import { getSettings } from "./orchestrator.js";
import { historyStats, applyPersonal } from "../core/personal.js";
import { loadIndexes } from "../sync/registers.js";
import { bestUrl } from "../core/direct.js";
import { seedsFrom } from "../core/likeness.js";

export async function rescorePersonal(db) {
  const settings = await getSettings(db);
  const profiles = new Map((await db.getProfiles()).map((p) => [p.id, p]));
  const applied = await db.getApplied();
  const stats = new Map();
  const sponsors = await loadIndexes(db);
  const jobs = await db.allJobs();
  const likes = seedsFrom(settings, jobs);
  const urls = new Map((await db.allListings()).map((l) => [l.id, l.url]));
  const out = [];
  for (const j of jobs) {
    const profile = profiles.get(j.profileIds?.[0]) || [...profiles.values()][0];
    if (!profile) { out.push(j); continue; }
    if (!stats.has(profile.id)) stats.set(profile.id, historyStats(applied, profile));
    out.push(applyPersonal({ ...j, url: bestUrl(j, urls) }, { stats: stats.get(profile.id), watchlist: settings.watchlist || [], profile, sponsors, home: settings.home, age: settings.visaAge, likes }, settings.weights));
  }
  await db.putJobs(out);
  return out.length;
}
