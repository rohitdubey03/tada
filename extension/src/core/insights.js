// What's working in the search: reply rates by kind of role, source, country and how fast you applied;
// how quickly companies reply; and which skills would open up the most of your matches.
import { outcomeOf } from "./personal.js";
import { normTitle } from "./filters.js";
import { countryIn } from "./places.js";

const LABEL = { linkedin: "LinkedIn", greenhouse: "Greenhouse", ashby: "Ashby", lever: "Lever", workable: "Workable", remoterocketship: "Remote Rocketship", remotive: "Remotive",
  himalayas: "Himalayas", remoteok: "Remote OK", jobicy: "Jobicy", arbeitnow: "Arbeitnow", weworkremotely: "We Work Remotely", workingnomads: "Working Nomads", hnhiring: "Hacker News", relocateme: "Relocate.me" };
const POS = new Set(["assessment", "interview", "offer"]);
const APPLIED_ON = new Set(["applied", "assessment", "interview", "offer", "rejected"]);
const MIN = 15;
const DAY = 86400000;

export function withHistory(job, status, at = new Date().toISOString()) {
  if (job.status === status) return job;
  return { ...job, status, statusAt: at, history: [...(job.history || []), { status, at }] };
}

function keywordOf(title, keywords) {
  const t = normTitle(title);
  let best = null;
  for (const k of keywords || []) {
    const n = normTitle(k);
    if (n && t.includes(n) && (!best || n.length > normTitle(best).length)) best = k;
  }
  return best;
}

function group(items, keyOf) {
  const m = new Map();
  for (const it of items) {
    const k = keyOf(it);
    if (!k) continue;
    const g = m.get(k) || { key: k, n: 0, pos: 0 };
    g.n++; if (it.pos) g.pos++;
    m.set(k, g);
  }
  return [...m.values()].map((g) => ({ ...g, rate: g.n ? g.pos / g.n : 0, enough: g.n >= MIN })).sort((a, b) => b.n - a.n);
}

const appliedAt = (j) => (j.history || []).find((h) => h.status === "applied")?.at || (APPLIED_ON.has(j.status) ? j.statusAt : null);

export function autopsy(applied, jobs, profile) {
  const fromTracker = (applied || []).map((a) => ({ title: a.role, company: a.company, pos: (a.outcome || outcomeOf(a.status)) === "positive", tracker: true }));
  const fromTada = (jobs || []).filter((j) => APPLIED_ON.has(j.status)).map((j) => ({
    title: j.title, company: j.company, pos: POS.has(j.status) || (j.history || []).some((h) => POS.has(h.status)),
    source: LABEL[(j.listingIds?.[0] || "").split(":")[0]] || null, country: countryIn(j.location || ""), job: j,
  }));
  const all = [...fromTracker, ...fromTada];
  const positives = all.filter((x) => x.pos).length;
  const rate = all.length ? positives / all.length : 0;
  const speed = (x) => {
    const at = x.job && appliedAt(x.job);
    if (!at || !x.job.postedDate) return null;
    const d = Math.floor((Date.parse(at) - Date.parse(`${x.job.postedDate}T00:00:00Z`)) / DAY);
    return d <= 0 ? "Same day" : d <= 3 ? "1–3 days" : d <= 7 ? "4–7 days" : "Over a week";
  };
  const res = {
    total: all.length, positives, rate,
    byTitle: group(all, (x) => keywordOf(x.title, profile?.keywords) || "other titles"),
    bySource: group(fromTada, (x) => x.source),
    byCountry: group(fromTada, (x) => x.country),
    bySpeed: group(fromTada, speed),
  };
  const advice = [];
  const best = [...res.byTitle, ...res.bySource, ...res.bySpeed].filter((g) => g.enough && g.pos >= 2 && g.rate >= 1.5 * rate).sort((a, b) => b.rate - a.rate);
  for (const g of best.slice(0, 2)) advice.push(`${g.key}: ${Math.round(g.rate * 100)}% got a reply or interview (${g.pos} of ${g.n}), against ${Math.round(rate * 100)}% overall. Put more applications here.`);
  const dead = res.byTitle.filter((g) => g.n >= 30 && g.pos === 0);
  for (const g of dead.slice(0, 1)) advice.push(`${g.key}: no replies in ${g.n} applications. Consider dropping it or changing how you apply.`);
  res.advice = advice;
  return res;
}

// Which route (country, remote, or home) gets you replies? Applications under two weeks old with no answer
// aren't counted yet, and a winner is only named when the gap is unlikely to be luck.
const WAIT_DAYS = 14, ROUTE_MIN = 10, ROUTE_TOTAL = 30;
export function bestRoute(applied, jobs, home, now = Date.now()) {
  const routeOf = (j) => (/^remote/.test(j.analysis?.workMode || "") || /\bremote\b/i.test(j.location || "") ? "Remote" : countryIn(j.location || "") || null);
  let waiting = 0, unplaced = 0;
  const items = [];
  const push = (key, pos) => { if (key) items.push({ key, pos }); else unplaced++; };
  for (const a of applied || []) push(routeOf(a), (a.outcome || outcomeOf(a.status)) === "positive");
  for (const j of jobs || []) {
    if (!APPLIED_ON.has(j.status)) continue;
    const pos = POS.has(j.status) || (j.history || []).some((h) => POS.has(h.status));
    const at = Date.parse(appliedAt(j));
    if (!pos && j.status === "applied" && now - at < WAIT_DAYS * DAY) { waiting++; continue; }
    push(routeOf(j), pos);
  }
  const open = new Map();
  for (const j of jobs || []) if (["new", "clicked", "shortlisted"].includes(j.status) && !j.closedAt && !j.hardFail?.length && j.score >= 5) { const k = routeOf(j); if (k) open.set(k, (open.get(k) || 0) + 1); }
  const routes = group(items, (x) => x.key).map((g) => ({ ...g, enough: g.n >= ROUTE_MIN, open: open.get(g.key) || 0 })).sort((a, b) => b.enough - a.enough || b.rate - a.rate || b.n - a.n);
  const label = (k) => (k === "Remote" ? "Remote roles" : k === home?.country ? `Roles in ${k}, at home,` : k);
  const base = { routes, waiting, unplaced, total: items.length };
  const p = (x) => `${Math.round(x * 100)}%`;
  if (items.length < ROUTE_TOTAL) { const need = ROUTE_TOTAL - items.length; return { ...base, state: "early", need, text: `${need} more application${need === 1 ? "" : "s"} with time for a reply, and tada can tell you where to focus.` }; }
  const ok = routes.filter((r) => r.enough);
  if (ok.length < 2) return { ...base, state: "one", text: ok.length ? `Nearly all your applications went to one place. Send at least ${ROUTE_MIN} somewhere else to compare.` : `Your applications are spread thin. Send at least ${ROUTE_MIN} to two places to compare them.` };
  if (!items.some((x) => x.pos)) return { ...base, state: "none", text: "No replies from anywhere yet, so the place isn't the problem. Look at the kind of title and your resume first." };
  const best = ok[0], restN = items.length - best.n, restPos = items.filter((x) => x.pos).length - best.pos, restRate = restN ? restPos / restN : 0;
  const pool = (best.pos + restPos) / items.length, z = (best.rate - restRate) / Math.sqrt(pool * (1 - pool) * (1 / best.n + 1 / restN) || 1);
  if (z < 1.64) return { ...base, state: "close", best, text: `Too close to call. ${label(best.key)} leads with ${p(best.rate)} (${best.pos} of ${best.n}), but the gap could be luck. Keep applying to more than one place.` };
  const x = best.rate / restRate;
  return { ...base, state: "winner", best, text: `${label(best.key)} ${best.key === "Remote" || best.key === home?.country ? "reply" : "replies"} ${restRate ? `${x >= 2 ? Math.round(x) : x.toFixed(1)} times as often as everywhere else` : `to you, and nowhere else has`}: ${p(best.rate)} (${best.pos} of ${best.n}) against ${p(restRate)}. Put more of your effort here.` };
}

export function companyReplyTimes(jobs, now = Date.now()) {
  const by = new Map(), silent = [];
  for (const j of jobs || []) {
    const h = j.history || [];
    const ap = h.find((x) => x.status === "applied");
    if (!ap) continue;
    const reply = h.find((x) => Date.parse(x.at) > Date.parse(ap.at) && (POS.has(x.status) || x.status === "rejected"));
    if (reply) {
      const d = Math.max(0, Math.round((Date.parse(reply.at) - Date.parse(ap.at)) / DAY));
      const e = by.get(j.company) || []; e.push(d); by.set(j.company, e);
    } else if (j.status === "applied") {
      const days = Math.floor((now - Date.parse(ap.at)) / DAY);
      if (days >= 30) silent.push({ company: j.company, title: j.title, days });
    }
  }
  const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
  return { replied: [...by].map(([company, d]) => ({ company, medianDays: median(d), n: d.length })).sort((a, b) => a.medianDays - b.medianDays), silent: silent.sort((a, b) => b.days - a.days) };
}

export function skillGaps(jobs, resumeSkills, { minScore = 3 } = {}) {
  const pool = (jobs || []).filter((j) => !["skip", "archived", "rejected"].includes(j.status) && j.score >= minScore && j.analysis?.skills?.length);
  const count = new Map();
  for (const j of pool) for (const s of new Set(j.analysis.skills)) count.set(s, (count.get(s) || 0) + 1);
  const mine = new Set(resumeSkills || []);
  const rows = [...count].map(([skill, c]) => ({ skill, count: c, pct: Math.round((c / pool.length) * 100) })).sort((a, b) => b.count - a.count || a.skill.localeCompare(b.skill));
  return { roles: pool.length, missing: rows.filter((r) => !mine.has(r.skill)), have: rows.filter((r) => mine.has(r.skill)) };
}
