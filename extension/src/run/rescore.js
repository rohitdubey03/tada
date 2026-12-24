// Recompute the personal points (past replies, watchlist, likeness to roles you picked) on every saved role, after the tracker or
// the watchlist changes. Listing-based points are left as they were.
import { getSettings } from "./orchestrator.js";
import { historyStats, applyPersonal } from "../core/personal.js";
import { loadIndexes } from "../sync/registers.js";
import { bestUrl } from "../core/direct.js";
import { elsewhere } from "../core/places.js";
import { titleMatch, letInByOldRule } from "../core/filters.js";
import { seedsFrom } from "../core/likeness.js";

// Once per fix: archive untouched roles that only got in through a matching bug (short keywords, "Remote, US").
// Anything you opened, saved or wrote on stays.
const FIX = 2;
export async function archiveOldMismatches(db, now = new Date().toISOString()) {
  if (((await db.getMeta("mismatchFix")) || 0) >= FIX) return 0;
  const profiles = await db.getProfiles(), by = new Map(profiles.map((p) => [p.id, p]));
  const fits = (j, p) => titleMatch(j.title, p) && !elsewhere(j.location, p.locations);
  const bad = (await db.allJobs()).filter((j) => {
    if (j.status !== "new" || j.notes) return false;
    const own = (j.profileIds || []).map((id) => by.get(id)).filter(Boolean);
    return own.length && !profiles.some((p) => fits(j, p)) && own.some((p) => letInByOldRule(j.title, p) || elsewhere(j.location, p.locations));
  });
  if (bad.length) await db.putJobs(bad.map((j) => ({ ...j, status: "archived", statusAt: now, history: [...(j.history || []), { status: "archived", at: now }] })));
  // these sources also hid places written as a city only ("London"): look back again once, so those roles show up
  for (const p of profiles) for (const src of ["boards", "workable", "arbeitnow", "relocateme"]) {
    const cp = await db.getCheckpoint(p.id, src), back = new Date(Date.parse(now) - (p.lookbackDays || 7) * 864e5).toISOString();
    if (cp && cp.at > back) await db.setCheckpoint(p.id, src, back, cp.hash);
  }
  await db.setMeta("mismatchFix", FIX);
  return bad.length;
}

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
