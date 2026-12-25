import { HEADERS, toRow } from "../sync/sheets.js";
import { countriesIn } from "../core/places.js";
import { hideClosed, hideOff } from "../core/closed.js";
import { foundAt, inLatest, postedDays } from "../core/fresh.js";
import { followUpDue, isWatched } from "../core/personal.js";

const HIDDEN = new Set(["archived", "skip"]);
const IN_PROGRESS = new Set(["applied", "assessment", "interview", "offer"]);

export const SAVED_VIEWS = [
  { name: "Best matches", filters: { minScore: 5 } },
  { name: "Latest run", filters: { latestRun: true } },
  { name: "New since last visit", filters: { sinceLastVisit: true } },
  { name: "Posted since yesterday", filters: { fresh: true } },
  { name: "Remote eligible", filters: { workMode: "remote_eligible" } },
  { name: "Visa or relocation help", filters: { sponsorship: "confirmed" } },
  { name: "Shortlisted", filters: { status: "shortlisted" } },
  { name: "In progress", filters: { inProgress: true } },
  { name: "Follow up", filters: { followUp: true, status: "applied" } },
  { name: "Watchlist", filters: { watched: true, showFlagged: true } },
  { name: "Like your picks", filters: { liked: true } },
  { name: "Everything", filters: { showFlagged: true, showHidden: true } },
];
const placesOf = (j) => { const c = countriesIn(j.location); return c.length ? c : ["none"]; };
// countries among the saved roles, most roles first
export function countriesOf(jobs) {
  const n = {};
  for (const j of jobs) for (const c of placesOf(j)) n[c] = (n[c] || 0) + 1;
  return Object.entries(n).sort((a, b) => (a[0] === "none") - (b[0] === "none") || b[1] - a[1] || a[0].localeCompare(b[0]));
}
export const savedView = (name) => ({ ...(SAVED_VIEWS.find((v) => v.name === name)?.filters || {}) });

export function filterJobs(jobs, f = {}) {
  const text = (f.text || "").trim().toLowerCase();
  return jobs.filter((j) => {
    if (f.status) { if (j.status !== f.status) return false; }
    else if (!f.showHidden && HIDDEN.has(j.status)) return false;
    if (f.closed ? !j.closedAt : !f.showHidden && hideClosed(j)) return false;
    if (f.offTarget ? !hideOff(j) : !f.showHidden && hideOff(j)) return false;
    if (f.inProgress && !IN_PROGRESS.has(j.status)) return false;
    if (f.fresh) {
      const t = f.now ?? Date.now();
      if (!(postedDays(j.postedDate || j.firstSeen, t) <= 1)) return false;
    }
    if (f.followUp && followUpDue(j, f.now ?? Date.now(), f.followUpDays ?? 7) == null) return false;
    if (f.watched && !isWatched(j, f.watchlist)) return false;
    if (f.open && !["new", "clicked", "shortlisted"].includes(j.status)) return false;
    if (f.remote && !/^remote/.test(j.analysis?.workMode || "") && !/\bremote\b/i.test(j.location || "")) return false;
    if (f.country && !placesOf(j).includes(f.country)) return false;
    if (f.liked && !j.breakdown?.some((b) => b.like)) return false;
    if (!f.showFlagged && j.hardFail?.length) return false;
    if (f.profile && !j.profileIds?.includes(f.profile)) return false;
    if (f.workMode && j.analysis?.workMode !== f.workMode) return false;
    if (f.sponsorship && j.analysis?.sponsorship !== f.sponsorship) return false;
    if (f.minScore != null && f.minScore !== "" && j.score < Number(f.minScore)) return false;
    if (f.latestRun && !inLatest(j, f.runs)) return false;
    if (f.sinceLastVisit && f.lastVisit && !(j.firstSeen > f.lastVisit)) return false;
    if (f.minFit && (fitFor(j, f.resumeSkills)?.pct ?? -1) < Number(f.minFit)) return false;
    if (text && !`${j.title} ${j.company} ${j.location} ${j.notes || ""}`.toLowerCase().includes(text)) return false;
    return true;
  }).sort((a, b) => b.score - a.score || (b.firstSeen || "").localeCompare(a.firstSeen || ""));
}

const VISIBLE = HEADERS.filter((h) => !h.startsWith("_"));
export const exportRows = (jobs) => [VISIBLE, ...jobs.map((j) => toRow(j).slice(0, VISIBLE.length))];

export function toCsv(jobs) {
  const cell = (v) => { const s = String(v ?? ""); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return exportRows(jobs).map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

// Share of the skills named in a role's description that also appear on the resume.
export function fitFor(job, resumeSkills) {
  const want = job.analysis?.skills;
  if (!want || want.length < 3 || !resumeSkills?.length) return null;
  const mine = new Set(resumeSkills);
  const have = want.filter((s) => mine.has(s)), missing = want.filter((s) => !mine.has(s));
  return { pct: Math.round((have.length / want.length) * 100), have, missing };
}

export const SORTS = [["score", "Best match"], ["fit", "Resume fit"], ["posted", "Newest posted"], ["found", "Recently found"], ["company", "Company A–Z"]];

export function sortJobs(list, key = "score", resumeSkills = [], runs = []) {
  const at = key === "found" ? new Map(list.map((j) => [j, foundAt(j, runs)])) : null;
  const by = {
    score: (a, b) => b.score - a.score,
    fit: (a, b) => (fitFor(b, resumeSkills)?.pct ?? -1) - (fitFor(a, resumeSkills)?.pct ?? -1) || b.score - a.score,
    posted: (a, b) => (b.postedDate || "").localeCompare(a.postedDate || "") || b.score - a.score,
    found: (a, b) => at.get(b).localeCompare(at.get(a)) || b.score - a.score || (b.firstSeen || "").localeCompare(a.firstSeen || ""),
    company: (a, b) => (a.company || "").localeCompare(b.company || "", undefined, { sensitivity: "base" }) || b.score - a.score,
  }[key] || ((a, b) => b.score - a.score);
  return [...list].sort(by);
}

// What a run actually did: how many searches each source made, why a source made none,
// how far back it looked, and whether it was a quiet run (nothing new in a short window).
const REMOTE_ONLY = new Set(["remotive", "himalayas", "remoteok", "jobicy", "weworkremotely", "workingnomads"]);
const SITE = { linkedin: "LinkedIn", workable: "Workable", remoterocketship: "Remote Rocketship" };
// a run's problem in plain words
export function plainFailure(f) {
  const where = f.match(/ on '(.+) @ (.+)'$/), what = where ? `the search for “${where[1]}” in ${where[2]}` : "one search";
  if (/^linkedin: 429/.test(f)) return `LinkedIn was too busy to answer ${what}. The next run covers it.`;
  if (/^linkedin: (unreadable page|page format)/.test(f)) return `LinkedIn sent an unreadable page for ${what}. The next run covers it.`;
  const stop = f.match(/^(\w+): stopped after 3 errors in a row for (.+); will retry next run$/);
  if (stop) return `${SITE[stop[1]] || stop[1]} failed 3 times in a row, so its remaining searches for “${stop[2]}” were skipped. The next run covers them.`;
  return f;
}

// Before 0.16.2 a LinkedIn search with no results was saved as "page format not recognised": counted apart, it was never a problem.
// problems as short lines; dead career pages (listed one by one in older runs) become a single line
export function runProblems(run) {
  const every = run.summary?.failures || [], all = every.filter((f) => !/^linkedin: page format not recognised/.test(f)), dead = all.filter((f) => /^boards: .*HTTP (404|410)$/.test(f)), other = all.filter((f) => !dead.includes(f));
  const names = [...dead.map((f) => f.match(/^boards: (.+?) \(/)?.[1] || f), ...Object.values(run.goneBoards || {})];
  return { problems: other.map((f) => ({ text: plainFailure(f), raw: f })), gone: [...new Set(names)], empty: every.length - all.length };
}

export function explainRun(run) {
  const rows = Object.values(run.perSource || {}).map((p) => {
    const prof = run.profiles?.[p.profileId];
    const remote = (prof?.locations || []).some((l) => /^remote/i.test(String(l).trim()));
    const n = Math.max(p.queued || 0, p.done || 0);
    const note = n ? `${n} search${n === 1 ? "" : "es"}`
      : REMOTE_ONLY.has(p.source) && !remote ? "skipped: this profile has no Remote location"
      : p.source === "boards" ? "skipped: no company boards turned on"
      : "skipped: nothing to search for this profile";
    return { ...p, note };
  });
  const sinces = rows.map((r) => r.since).filter((x) => Number.isFinite(x));
  const since = sinces.length ? Math.min(...sinces) : null;
  const searches = rows.reduce((s, r) => s + Math.max(r.queued || 0, r.done || 0), 0);
  const started = Date.parse(run.startedAt);
  const quiet = run.status === "done" && !(run.summary?.newJobs) && !(run.summary?.failures?.length) && since != null && started - since < 2 * 86400e3;
  return { rows, since, searches, quiet };
}
