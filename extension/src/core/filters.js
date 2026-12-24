const SUFFIX = /(?<![\p{L}\p{N}])(gmbh|ltd|limited|inc|llc|plc|ag|se|bv|b\.v\.|n\.v\.|oü|ou|s\.a\.|sa|srl|pte|pvt|private|technologies|technology|group|holdings|india|global|corporation|corp|company|co)(?![\p{L}\p{N}])\.?/giu;

export const normCompany = (s) => String(s || "").toLowerCase().replace(SUFFIX, "").replace(/[^a-z0-9]/g, "");
export const normTitle = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// a keyword's word in a title: the word itself or a common ending (engineers, engineering), so "data" isn't "database" and "BI" isn't "mobile"
const wordRe = (w) => new RegExp(`\\b${esc(w)}${w.length < 3 ? "" : "(?:s|es|ing|er|ers|in|innen)?"}\\b`);
export function titleMatch(title, profile) {
  const t = normTitle(title);
  for (const w of profile.excludeTitle || []) {
    const n = normTitle(w);
    if (n && new RegExp(`\\b${esc(n)}\\b`).test(t)) return null;
  }
  for (const k of profile.keywords) {
    const n = normTitle(k);
    if (n && wordRe(n).test(t)) return "exact";
  }
  for (const k of profile.keywords) {
    const words = normTitle(k).split(" ").filter(Boolean);
    if (words.length && words.every((w) => wordRe(w).test(t))) return "partial";
  }
  return null;
}

// The looser rule used before: words of one or two letters were ignored and "data" matched "database".
export function letInByOldRule(title, profile) {
  if (titleMatch(title, profile)) return false;
  const t = normTitle(title);
  return profile.keywords.some((k) => { const n = normTitle(k), w = n.split(" ").filter((x) => x.length > 2); return (n && t.includes(n)) || (w.length && w.every((x) => new RegExp(`\\b${esc(x)}`).test(t))); });
}

function dice(a, b) {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const grams = (s) => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); } return m; };
  const A = grams(a), B = grams(b);
  let hit = 0;
  for (const [g, n] of A) hit += Math.min(n, B.get(g) || 0);
  return (2 * hit) / (a.length - 1 + b.length - 1);
}

export function alreadyApplied(company, title, applied) {
  const c = normCompany(company), t = normTitle(title);
  return (applied || []).some((a) => normCompany(a.company) === c && dice(normTitle(a.role), t) >= 0.85);
}
