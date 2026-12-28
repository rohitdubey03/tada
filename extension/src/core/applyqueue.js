// The apply queue: shortlisted roles opened one after another with the form filled. You press Submit on each; tada never does.
import { ATS_HOST } from "./fillhosts.js";
import { normCompany } from "./filters.js";

// the address of the form itself, on sites where the job page and the form are separate
export function formUrl(url) {
  let u;
  try { u = new URL(url); } catch { return url; }
  const p = u.pathname.replace(/\/$/, "");
  if (/(^|\.)lever\.co$/.test(u.hostname) && /^\/[^/]+\/[^/]+$/.test(p)) u.pathname = `${p}/apply`;
  else if (u.hostname === "jobs.ashbyhq.com" && /^\/[^/]+\/[^/]+$/.test(p)) u.pathname = `${p}/application`;
  else if (u.hostname === "apply.workable.com" && /^\/[^/]+\/j\/[^/]+$/.test(p)) u.pathname = `${p}/apply/`;
  return u.href;
}

// fill: tada fills it by itself. site: another site, filled from the popup. linkedin: by way of LinkedIn's page. easy: only on LinkedIn, by hand.
export function applyVia(job) {
  let host;
  try { host = new URL(job.url).hostname; } catch { return "none"; }
  if (/(^|\.)linkedin\.com$/.test(host)) return job.apply === "easy" ? "easy" : "linkedin";
  return ATS_HOST.test(host) ? "fill" : "site";
}

const DAY = 864e5, RECENT = 180;
const appliedAt = (j) => (j.history || []).filter((h) => h.status === "applied").map((h) => h.at).sort().at(-1) || (["applied", "assessment", "interview", "offer", "rejected"].includes(j.status) ? j.statusAt || "" : null);
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
export const appliedToday = (jobs, now) => jobs.filter((j) => { const at = appliedAt(j); return at && sameDay(at, now); }).length;

// everything you applied to, by company
function applications(jobs, applied) {
  const by = new Map(), add = (company, hit) => { const c = normCompany(company); if (c) by.set(c, [...(by.get(c) || []), hit]); };
  for (const j of jobs) { const at = appliedAt(j); if (at != null) add(j.company, { key: j.key, title: j.title, at }); }
  for (const a of applied || []) add(a.company, { title: a.role, at: a.date || "" });
  return by;
}
// your latest application to the same company, if it's recent enough to matter
function before(job, by, now) {
  return (by.get(normCompany(job.company)) || []).filter((h) => h.key !== job.key || !h.key).filter((h) => !h.at || now - Date.parse(h.at) < RECENT * DAY).sort((a, b) => b.at.localeCompare(a.at))[0] || null;
}
const days = (n) => (n < 1 ? "today" : n === 1 ? "yesterday" : `${n} days ago`);

// shortlisted, still open, and with a page to apply on
export const isReady = (j) => j.status === "shortlisted" && !j.closedAt && applyVia(j) !== "none";

export function prepare(jobs, applied, { now, limit = 15 } = {}) {
  const today = appliedToday(jobs, now), by = applications(jobs, applied), left = limit > 0 ? Math.max(0, limit - today) : Infinity;
  const rows = jobs.filter(isReady)
    .map((job) => {
      const via = applyVia(job), past = before(job, by, now);
      const note = via === "easy" ? "Easy Apply: apply on LinkedIn yourself, it doesn't allow tools to do it" : past ? `You applied to ${past.title} here${past.at ? ` ${days(Math.floor((now - Date.parse(past.at)) / DAY))}` : " before"}` : via === "site" ? "Other site: use “Fill this page” in the popup" : "";
      return { job, via, note, on: via !== "easy" && !past };
    })
    .sort((a, b) => (a.via === "easy") - (b.via === "easy") || b.job.score - a.job.score || String(b.job.postedDate || "").localeCompare(String(a.job.postedDate || "")));
  let n = 0;
  for (const r of rows) if (r.on && ++n > left) r.on = false;
  return { rows, today, left };
}

export const currentItem = (q) => (q?.status === "active" ? q.items[q.pos] || null : null);
const OPEN = new Set(["new", "clicked", "shortlisted"]);

export async function startQueue(db, keys, now) {
  const jobs = (await Promise.all(keys.map((k) => db.getJob(k)))).filter((j) => j && OPEN.has(j.status));
  if (!jobs.length) return null;
  const q = { startedAt: new Date(now).toISOString(), status: "active", pos: 0, items: jobs.map((j) => ({ key: j.key, title: j.title, company: j.company, state: "waiting" })) };
  await db.setMeta("applyQueue", q);
  return q;
}

// done with a role: move on. A message about any other role than the current one is ignored.
export async function finishItem(db, key, state) {
  const q = await db.getMeta("applyQueue");
  if (currentItem(q)?.key !== key) return q;
  q.items[q.pos].state = state; q.pos++;
  for (; q.pos < q.items.length; q.pos++) {
    const j = await db.getJob(q.items[q.pos].key);
    if (j && OPEN.has(j.status) && !j.closedAt) break;
    q.items[q.pos].state = "gone";       // closed, or applied to some other way since
  }
  if (q.pos >= q.items.length) q.status = "done";
  await db.setMeta("applyQueue", q);
  return q;
}
export async function stopQueue(db) {
  const q = await db.getMeta("applyQueue");
  if (q?.status === "active") await db.setMeta("applyQueue", { ...q, status: "stopped" });
}
