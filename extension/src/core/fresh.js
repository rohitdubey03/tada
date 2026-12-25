// What counts as new. Everything here is about time: which run found a role, when you last looked, and when a job was posted.

// the run that found a role (runs newest first), or null when that run is no longer kept
export const runOf = (job, runs) => (runs || []).find((r) => job.firstSeen >= r.startedAt && (!r.finishedAt || job.firstSeen <= r.finishedAt)) || null;
export const inLatest = (job, runs) => !!runs?.[0] && runOf(job, runs) === runs[0];
// found by the latest run, and you haven't opened it or set a status
export const isFresh = (job, runs) => job.status === "new" && inLatest(job, runs);

// a list sorted by "recently found", cut into one group per run (per day for runs no longer kept)
export const foundAt = (job, runs) => runOf(job, runs)?.startedAt || dayStart(job.firstSeen);
const dayStart = (iso) => { const d = new Date(iso || 0); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString(); };
export function runGroups(list, runs) {
  const out = [];
  for (const j of list) {
    const run = runOf(j, runs), at = foundAt(j, runs), last = out.at(-1);
    if (last && last.at === at) last.jobs.push(j); else out.push({ at, run, latest: !!run && run === runs[0], jobs: [j] });
  }
  return out;
}

// A visit ends once you've been away for a while. Reloading the page isn't a new visit, and a tab left open overnight is.
const AWAY = 30 * 60000;
export function nextVisit(visit, now, older) {
  const seenAt = new Date(now).toISOString();
  if (!visit) return { since: older || "1970-01-01", seenAt };
  return now - Date.parse(visit.seenAt) > AWAY ? { since: visit.seenAt, seenAt } : { ...visit, seenAt };
}

// Job sites give a posting day without an hour, so tada counts days on your calendar.
export function postedDays(date, now = Date.now()) {
  const m = String(date || "").match(/^(\d{4})-(\d\d)-(\d\d)/);
  if (!m) return null;
  const n = new Date(now);
  return Math.max(0, Math.round((Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) - Date.UTC(+m[1], m[2] - 1, +m[3])) / 864e5));
}
export function postedAgo(date, now = Date.now()) {
  const d = postedDays(date, now);
  return d == null ? "" : d === 0 ? "posted today" : d === 1 ? "posted yesterday" : `posted ${d} days ago`;
}
