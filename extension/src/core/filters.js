import { countriesIn } from "./places.js";
const SUFFIX = /(?<![\p{L}\p{N}])(gmbh|ltd|limited|inc|llc|plc|ag|se|bv|b\.v\.|n\.v\.|oü|ou|s\.a\.|sa|srl|pte|pvt|private|technologies|technology|group|holdings|india|global|corporation|corp|company|co)(?![\p{L}\p{N}])\.?/giu;

const FOLD = { ø: "o", ł: "l", ß: "ss", đ: "d", æ: "ae", œ: "oe" };
// lower case, no accents: "Nestlé" and "Nestle" are one company. Other alphabets are kept as they are.
const fold = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").toLowerCase().replace(/[øłßđæœ]/g, (c) => FOLD[c]);
const solid = (s) => s.replace(/[^\p{L}\p{N}]/gu, "");
export const normCompany = (s) => { const f = fold(s); return solid(f.replace(SUFFIX, "")) || solid(f); };
export const normTitle = (s) => fold(s).replace(/\bc\+\+/g, "cpp").replace(/\bc#/g, "csharp").replace(/(^|\W)\.net\b/g, "$1dotnet").replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// adverts job-board vendors post to try out their own software
export const notReal = (company) => /\b(training|test|testing|demo|sandbox|implementation) (environment|account|company|org(anization)?|board)\b/i.test(company || "");

// one wording for titles that mean the same, for matching only
const SAME = [["sr", "senior"], ["jr", "junior"], ["back end", "backend"], ["front end", "frontend"], ["full stack", "fullstack"], ["business intelligence", "bi"], ["machine learning", "ml"], ["artificial intelligence", "ai"],
  ["user experience", "ux"], ["user interface", "ui"], ["quality assurance", "qa"], ["dev ops", "devops"], ["vice president", "vp"], ["human resources", "hr"]].map(([x, y]) => [new RegExp(`\\b${x}\\b`, "g"), y]);
export const matchText = (s) => SAME.reduce((t, [re, to]) => t.replace(re, to), normTitle(s));

// a keyword's word in a title: the word itself or a common ending (engineers, engineering), so "data" isn't "database" and "BI" isn't "mobile"
const wordRe = (w, ends = "(?:s|es|ing|er|ers|in|innen)?") => new RegExp(`(?<![\\p{L}\\p{N}])${esc(w)}${w.length < 3 ? "" : ends}(?![\\p{L}\\p{N}])`, "u");
export function keywordHit(title, keyword) {
  const t = matchText(title), n = matchText(keyword);
  if (!n) return null;
  return wordRe(n).test(t) ? "exact" : n.split(" ").every((w) => wordRe(w).test(t)) ? "partial" : null;
}
export function titleMatch(title, profile) {
  const t = matchText(title);
  for (const w of profile.excludeTitle || []) { const n = matchText(w); if (n && wordRe(n, "s?").test(t)) return null; }
  const hits = profile.keywords.map((k) => keywordHit(title, k));
  return hits.includes("exact") ? "exact" : hits.includes("partial") ? "partial" : null;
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

const LEVEL = /\b(i|ii|iii|iv|v|1|2|3|4|junior|senior|lead|staff|principal|head|director|manager|intern)\b/g;
const level = (t) => (t.match(LEVEL) || []).sort().join(" ");
const AGAIN = 180;   // days after which applying again is reasonable
export function alreadyApplied(company, title, applied, { location, now } = {}) {
  const c = normCompany(company), t = matchText(title), here = countriesIn(location);
  return !!c && (applied || []).some((a) => {
    if (normCompany(a.company) !== c) return false;
    const r = matchText(a.role);
    if (dice(r, t) < 0.85 || level(r) !== level(t)) return false;
    if (a.date && now && now - Date.parse(a.date) > AGAIN * 864e5) return false;
    const there = countriesIn(a.location);
    return !here.length || !there.length || there.some((x) => here.includes(x));
  });
}
