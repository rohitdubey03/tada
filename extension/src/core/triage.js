// Quick decisions on roles: shortlist or not for me, from the list, the review, the job's own page or a shortcut.
import { withHistory } from "./insights.js";

const WAITING = new Set(["new", "clicked"]), OPEN = new Set(["new", "clicked", "shortlisted", "skip", "archived"]);
export const undecided = (j) => WAITING.has(j?.status);
export const canDecide = (j) => OPEN.has(j?.status);
// the role with its new status, or null when there's nothing to change. Applied and later are never overwritten this way.
export const decide = (j, status, at = new Date().toISOString()) => (canDecide(j) && j.status !== status ? { ...withHistory(j, status, at), appliedAuto: false } : null);

export const snapshot = (j) => ({ status: j.status, statusAt: j.statusAt, history: j.history || [], appliedAuto: !!j.appliedAuto });
// put a status back, unless the role has moved on since
export const restore = (cur, was, set) => (cur && cur.status === set ? { ...cur, ...was } : null);

// while you're deciding, rows keep their places even though your picks change the scores; roles found meanwhile wait at the end
export function steady(list, order) {
  if (!order) return list;
  const at = new Map(order.map((k, i) => [k, i]));
  return [...list.filter((j) => at.has(j.key)).sort((a, b) => at.get(a.key) - at.get(b.key)), ...list.filter((j) => !at.has(j.key))];
}

const TRACKING = /^(utm_|trk|src$|source$|ref$|refid$|gh_src|lever-source|trackingid|position$|pagenum$|ebp$)/i;
const clean = (url) => {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return null;
    const q = [...u.searchParams].filter(([k]) => !TRACKING.test(k)).sort().map((x) => x.join("=")).join("&");
    return u.hostname.replace(/^www\./, "") + u.pathname.replace(/\/(apply|application)\/?$/, "").replace(/\/$/, "") + (q ? `?${q}` : "");
  } catch { return null; }
};
export const samePage = (a, b) => { const x = clean(a); return !!x && x === clean(b); };
