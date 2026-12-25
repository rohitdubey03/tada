import { logoUrl } from "../core/logos.js";
import { stripHtml, safeRun } from "./http.js";

const SEARCH = "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?";
const POSTING = "https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/";
const REGIONS = { worldwide: { geoId: "92000000" }, europe: { location: "European Union" } };
const MAX_PAGE = 4;

export function linkedinParams(location) {
  const l = location.trim();
  if (l.toLowerCase().startsWith("remote")) {
    const rest = l.slice(6).replace(/^[\s,-]+/, "").trim();
    const base = rest ? (REGIONS[rest.toLowerCase()] || { location: rest }) : REGIONS.worldwide;
    return { ...base, f_WT: "2" };
  }
  return { location: l };
}

const g = (s, re) => { const m = s.match(re); return m ? stripHtml(m[1]).replace(/\s+/g, " ").trim() : ""; };

// how far back to search, in seconds: since the last run, plus 3 hours for roles that show up late
export const linkedinWindow = (since, now) => Math.round(Math.max(4 * 3600, (now - since) / 1000 + 3 * 3600));

export function parseCards(html) {
  return html.split("<li>").slice(1).map((part) => {
    const id = g(part, /jobPosting:(\d+)/);
    if (!id) return null;
    const d = g(part, /datetime="([^"]+)"/);
    return { source: "linkedin", sourceId: id, title: g(part, /base-search-card__title[^>]*>([\s\S]*?)<\/h3>/),
      company: g(part, /base-search-card__subtitle[^>]*>([\s\S]*?)<\/h4>/),
      logo: logoUrl(g(part, /data-delayed-url="([^"]+)"/)),
      location: g(part, /job-search-card__location[^>]*>([\s\S]*?)<\/span>/),
      url: `https://www.linkedin.com/jobs/view/${id}`, postedDate: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : "", description: "" };
  }).filter(Boolean);
}

const item = (profile, kw, loc, page) => ({ id: `linkedin|${profile.id}|${kw}|${loc}|${page}`, profileId: profile.id,
  source: "linkedin", kind: "search", params: { kw, loc, page } });

// "easy" = applied for on LinkedIn, "site" = LinkedIn sends you to the employer's page
export function applyType(html) {
  return /apply-link-onsite/.test(html) ? "easy" : /apply-link-offsite/.test(html) ? "site" : null;
}

// LinkedIn's answer when there is nothing to show: a doctype and an empty comment, no text and no other tags
const blank = (html) => !html.replace(/<!--[\s\S]*?-->|<!doctype[^>]*>|<\/?(html|head|body)\b[^>]*>/gi, "").trim();

// is this posting still up? null = couldn't tell (blocked, blank, offline)
async function checkPosting(sourceId, http) {
  const id = `linkedin:${sourceId}`;
  try {
    const r = await http.get(POSTING + sourceId);
    if (r.status === 404 || r.status === 410) return { id, gone: true };
    if (r.status !== 200 || blank(r.text)) return null;
    return { id, gone: /class="[^"]*closed-job/.test(r.text), ...(applyType(r.text) ? { apply: applyType(r.text) } : {}) };
  } catch { return null; }
}

export const linkedin = {
  id: "linkedin",
  label: "LinkedIn (public search)",
  plan(profile) {
    return profile.keywords.flatMap((kw) => profile.locations.map((loc) => item(profile, kw, loc, 0)));
  },
  async run(it, http, ctx) {
    if (it.kind === "check") return { listings: [], next: [], check: await checkPosting(it.params.sourceId, http) };
    const res = await safeRun("linkedin", async () => {
      const seconds = linkedinWindow(ctx.since, ctx.now);
      const q = new URLSearchParams({ keywords: it.params.kw, ...linkedinParams(it.params.loc), f_TPR: `r${seconds}`, start: String(it.params.page * 10) });
      const r = await http.get(SEARCH + q);
      const where = `'${it.params.kw} @ ${it.params.loc}'`;
      if (r.status !== 200) return { listings: [], next: [], failure: `linkedin: HTTP ${r.status} on ${where}` };
      const body = r.text.trim();
      if (blank(body)) return { listings: [], next: [] };
      const listings = parseCards(body);
      if (!listings.length) return { listings: [], next: [], failure: `linkedin: unreadable page on ${where}` };
      const next = listings.length >= 10 && it.params.page < MAX_PAGE ? [item({ id: it.profileId }, it.params.kw, it.params.loc, it.params.page + 1)] : [];
      return { listings, next };
    });
    if (res.failure && !res.failure.includes(" on '")) res.failure += ` on '${it.params.kw} @ ${it.params.loc}'`;
    return res;
  },
  async describe(listing, http) {
    try {
      const r = await http.get(POSTING + listing.sourceId);
      if (r.status !== 200) return "";
      const how = applyType(r.text); if (how) listing.apply = how;
      const m = r.text.match(/show-more-less-html__markup[^>]*>([\s\S]*?)<\/div>/);
      return m ? stripHtml(m[1]) : "";
    } catch { return ""; }
  },
};
