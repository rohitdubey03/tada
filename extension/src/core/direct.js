// Link straight to the employer's posting instead of the LinkedIn page in between. LinkedIn only shows
// that link when you're signed in: tada reads it when you open the role, and before that looks for the same role on the employer's own job board.
import { normCompany, normTitle } from "./filters.js";
import { countryIn } from "./places.js";

const ATS = new Set(["greenhouse", "ashby", "lever", "workable"]);
const src = (id) => id.slice(0, id.indexOf(":"));

// the employer's address read from LinkedIn's own Apply button; null when nothing changes
export function withApplyLink(job, url, urls) {
  if (!/^https?:\/\//.test(url) || (job.applyUrl === url && job.apply === "site")) return null;
  const next = { ...job, apply: "site", applyUrl: url };
  return { ...next, url: bestUrl(next, urls) };
}

export function bestUrl(job, urls) {
  const ids = job.listingIds || [], get = (id) => id && urls.get(id);
  if (job.apply === "easy" && ids[0] && src(ids[0]) === "linkedin") return get(ids[0]) || job.url;   // Easy Apply happens on LinkedIn
  return get(ids.find((id) => ATS.has(src(id)) && urls.get(id))) || job.applyUrl || get(ids.find((id) => src(id) !== "linkedin" && urls.get(id))) || get(ids[0]) || job.url;
}

const LEGAL = /(?<![\p{L}\p{N}])(gmbh|ltd|limited|inc|llc|plc|ag|se|bv|nv|oü|sa|srl|pte|pvt|private|corp|corporation)(?![\p{L}\p{N}])\.?/giu;
export function slugs(company) {
  const w = String(company || "").toLowerCase().replace(LEGAL, " ").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  return [...new Set([w.join(""), w.join("-")])].filter((s) => s.length >= 3);
}

const GENDER = /\((?:[mfwdxh]\s*\/\s*){1,3}[mfwdxh]\)|\b[mfwdx]\/[mfwdx]\/[mfwdx]\b/gi;
const clean = (t) => normTitle(String(t || "").replace(GENDER, " "));
export function sameRole(a, b) {
  if (clean(a.title) !== clean(b.title)) return false;
  const x = countryIn(a.location || ""), y = countryIn(b.location || "");
  return !x || !y || x === y;
}

// LinkedIn-only, not Easy Apply, worth applying to, and not looked up in the last two weeks
export function wantsDirect(job, boards, misses, now) {
  if (job.apply === "easy" || job.applyUrl || job.closedAt || job.hardFail?.length || !["new", "clicked", "shortlisted"].includes(job.status)) return false;
  if (!(job.score >= 3 || job.status === "shortlisted") || !(job.listingIds || []).length || !job.listingIds.every((id) => src(id) === "linkedin")) return false;
  const c = normCompany(job.company);
  if (!c || (!slugs(job.company).length && !knownBoards(job, boards).length)) return false;
  const k = missKey(job, boards);
  return !(misses?.[k] && now - Date.parse(misses[k]) < 14 * 864e5);
}
export const knownBoards = (job, boards) => boards.filter((b) => normCompany(b.name) === normCompany(job.company));
// no board found: skip the company for a while. Known board without this role: skip only this role.
export const missKey = (job, boards) => normCompany(job.company) + (knownBoards(job, boards).length ? `|${normTitle(job.title)}` : "");
