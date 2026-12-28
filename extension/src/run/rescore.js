// Recompute the personal points (past replies, watchlist, likeness to roles you picked) on every saved role, after the tracker or
// the watchlist changes. Listing-based points are left as they were.
import { getSettings } from "./orchestrator.js";
import { historyStats, applyPersonal } from "../core/personal.js";
import { loadIndexes } from "../sync/registers.js";
import { bestUrl } from "../core/direct.js";
import { elsewhere } from "../core/places.js";
import { titleMatch } from "../core/filters.js";
import { reread } from "../core/analyze.js";
import { scoreSaved } from "../core/score.js";
import { roleId } from "../core/dedupe.js";
import { seedsFrom } from "../core/likeness.js";

// Once per fix, after an update: correct what older rules misread in saved roles, join copies of the same role,
// and set aside untouched ones that don't fit. Anything you opened, saved or wrote on keeps its status and notes.
const FIX = 3, RANK = ["new", "archived", "skip", "clicked", "rejected", "shortlisted", "applied", "assessment", "interview", "offer"];
export async function repairSaved(db, now = new Date().toISOString()) {
  if (((await db.getMeta("mismatchFix")) || 0) >= FIX) return { merged: 0 };
  const { home } = await getSettings(db);
  await db.patchJobs((await db.allJobs()).filter((j) => j.analysis).map((j) => [j.key, { analysis: reread(j.analysis, j.location, home) }]));
  const merged = await mergeCopies(db);
  // sources that send whole ads are read again from further back, so those roles get the new rules
  for (const p of await db.getProfiles()) for (const src of ["boards", "workable", "arbeitnow", "himalayas", "remotive", "jobicy", "weworkremotely", "workingnomads", "remoteok"]) {
    const cp = await db.getCheckpoint(p.id, src), back = new Date(Date.parse(now) - Math.max(14, p.lookbackDays || 7) * 864e5).toISOString();
    if (cp && cp.at > back) await db.setCheckpoint(p.id, src, back, cp.hash);
  }
  await rescoreAll(db);
  await db.setMeta("mismatchFix", FIX);
  return { merged };
}

const touched = (j) => j.status !== "new" || !!j.notes;
async function mergeCopies(db) {
  const groups = new Map(), gone = { ...((await db.getMeta("merged")) || {}) };
  for (const j of await db.allJobs()) { const id = roleId(j.company, j.title, j.location); if (id) groups.set(id, [...(groups.get(id) || []), j]); }
  let n = 0;
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    g.sort((a, b) => touched(b) - touched(a) || RANK.indexOf(b.status) - RANK.indexOf(a.status) || String(a.firstSeen).localeCompare(String(b.firstSeen)));
    const [keep, ...rest] = g, copies = rest.filter((j) => !touched(j));
    if (!copies.length) continue;
    const all = [keep, ...copies], union = (k) => [...new Set(all.flatMap((j) => j[k] || []))], days = (k) => all.map((j) => j[k]).filter(Boolean).sort();
    await db.updateJob(keep.key, (j) => j && { ...j, listingIds: union("listingIds"), profileIds: union("profileIds"), firstSeen: days("firstSeen")[0] || j.firstSeen, lastSeen: days("lastSeen").at(-1) || j.lastSeen, closedAt: all.every((x) => x.closedAt) ? j.closedAt : null });
    for (const c of copies) { for (const l of await db.listingsFor(c.key)) await db.putListing({ ...l, jobKey: keep.key }); gone[c.key] = keep.key; }
    await db.deleteJobs(copies.map((c) => c.key));
    n += copies.length;
  }
  if (n) await db.setMeta("merged", gone);
  return n;
}

// After you change your search, scoring or location: score every saved role again under the search it fits best.
export async function rescoreAll(db) {
  const settings = await getSettings(db), profiles = await db.getProfiles();
  if (!profiles.length) return rescorePersonal(db);
  const out = [];
  for (const j of await db.allJobs()) {
    const fits = profiles.filter((p) => titleMatch(j.title, p) && !elsewhere(j.location, p.locations));
    if (!fits.length) { out.push([j.key, { offTarget: !touched(j) }]); continue; }
    if (!j.analysis) { out.push([j.key, { offTarget: false }]); continue; }
    const [p, s] = fits.map((p) => [p, scoreSaved(j, p, settings)]).sort((a, b) => b[1].total - a[1].total)[0];
    out.push([j.key, { offTarget: false, score: s.total, breakdown: s.breakdown, hardFail: s.hardFail, analysis: s.analysis, profileIds: [p.id, ...fits.filter((x) => x !== p).map((x) => x.id)] }]);
  }
  await db.patchJobs(out);
  return rescorePersonal(db);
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
    if (!profile) continue;
    if (!stats.has(profile.id)) stats.set(profile.id, historyStats(applied, profile));
    const next = applyPersonal(j, { stats: stats.get(profile.id), watchlist: settings.watchlist || [], profile, sponsors, home: settings.home, age: settings.visaAge, likes }, settings.weights);
    // only what this works out, on the role as it is by then, and only where something changed
    const patch = { url: bestUrl(j, urls), score: next.score, breakdown: next.breakdown, visaCountry: next.visaCountry };
    if (JSON.stringify(patch) !== JSON.stringify({ url: j.url, score: j.score, breakdown: j.breakdown, visaCountry: j.visaCountry })) out.push([j.key, patch]);
  }
  if (out.length) await db.patchJobs(out);
  return out.length;
}
