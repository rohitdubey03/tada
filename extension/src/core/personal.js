// Signals that come from the user rather than the listing: past applications (which companies and
// kinds of titles got replies), the company watchlist, and follow-up reminders.
import { normCompany, normTitle, keywordHit } from "./filters.js";
import { visaSignal } from "./visa.js";
import { mainCountry } from "./places.js";
import { likeSignal } from "./likeness.js";

const NONE = /\b(no|not|never|without|awaiting|waiting|pending)\b.{0,20}\b(repl(y|ied)|response|responded|answer|update|news|call|heard|feedback)\b|\bnever heard\b|\bunanswered\b/i;
const POS = /interview|assessment|assignment|case study|take[- ]?home|\btests?\b|offer|hired|recruiter|repl(y|ied)|\bcall\b|screen|shortlist|next round|hr round|onsite|final|progress/i;
const NEG = /reject|declin|not selected|unsuccessful|not moving|no longer|closed|ghost/i;
export function outcomeOf(s) {
  const t = String(s ?? "");
  if (NEG.test(t)) return "negative";
  if (POS.test(t.replace(new RegExp(NONE, "gi"), " "))) return "positive";
  return "pending";
}

// the most specific profile keyword a title belongs to
function keywordOf(title, keywords) {
  let best = null;
  for (const k of keywords || []) if (keywordHit(title, k) && (!best || normTitle(k).length > normTitle(best).length)) best = k;
  return best;
}

export function historyStats(applied, profile) {
  const companies = new Map(), kw = new Map();
  let positives = 0;
  for (const a of applied || []) {
    const pos = (a.outcome || outcomeOf(a.status)) === "positive";
    if (pos) positives++;
    const c = normCompany(a.company);
    if (c) { const e = companies.get(c) || { apps: 0, pos: 0 }; e.apps++; if (pos) e.pos++; companies.set(c, e); }
    const k = keywordOf(a.role, profile?.keywords);
    if (k) { const e = kw.get(k) || { apps: 0, pos: 0 }; e.apps++; if (pos) e.pos++; kw.set(k, e); }
  }
  const total = (applied || []).length;
  return { total, positives, rate: total ? positives / total : 0, companies,
    keywords: [...kw].map(([k, e]) => ({ kw: k, ...e, rate: e.apps ? e.pos / e.apps : 0 })).sort((a, b) => b.rate - a.rate || b.apps - a.apps) };
}

const pct = (x) => `${Math.round(x * 100)}%`;
export function isWatched(job, watchlist) {
  const c = normCompany(job.company);
  return !!c && (watchlist || []).some((w) => normCompany(w) === c);
}

export function personalSignals(job, { stats, watchlist, profile, sponsors, home, likes, age, now }, W) {
  const out = [];
  const like = likes?.length ? likeSignal(job, likes, W) : null;
  if (like) out.push(like);
  const reg = home ? visaSignal(job, { sponsors, home, age, now }, W) : null;
  if (reg) out.push(reg);
  const add = (signal, points, evidence = "") => { if (points) out.push({ signal, points, evidence, personal: true }); };
  if (isWatched(job, watchlist)) add("on your watchlist", W.watchlist);
  if (stats?.total) {
    const c = stats.companies.get(normCompany(job.company));
    if (c?.pos) add(`replied or interviewed you before (${c.pos} of ${c.apps} applications)`, W.repliedBefore);
    else if (c && c.apps >= 3) add(`applied ${c.apps} times before with no reply`, W.coldCompany);
    const k = keywordOf(job.title, profile?.keywords);
    const ks = k && stats.keywords.find((x) => x.kw === k);
    if (ks && ks.apps >= 15 && ks.pos >= 2 && ks.rate >= 1.5 * stats.rate) add(`titles like this got a reply ${pct(ks.rate)} of the time (${pct(stats.rate)} overall)`, W.strongTitle, `${ks.pos} of ${ks.apps} “${k}” applications`);
    else if (ks && ks.apps >= 30 && ks.pos === 0) add(`titles like this got no reply in ${ks.apps} applications`, W.deadTitle, `“${k}”`);
  }
  return out;
}

export function applyPersonal(job, ctx, W) {
  const kept = (job.breakdown || []).filter((b) => !b.personal);
  const removed = (job.breakdown || []).filter((b) => b.personal).reduce((s, b) => s + b.points, 0);
  const added = personalSignals({ ...job, visaCountry: mainCountry(job.location, ctx.profile?.locations) }, ctx, W);
  return { ...job, visaCountry: mainCountry(job.location, ctx.profile?.locations), breakdown: [...kept, ...added], score: (job.score || 0) - removed + added.reduce((s, b) => s + b.points, 0) };
}

// days since the role was marked applied (or last followed up), once that passes `days`
export function followUpDue(job, nowMs, days) {
  if (!days || job.status !== "applied") return null;
  const since = Math.max(Date.parse(job.statusAt) || 0, Date.parse(job.followedUpAt) || 0);
  if (!since) return null;   // no date to count from
  const d = Math.floor((nowMs - since) / 86400000);
  return d >= days ? d : null;
}
