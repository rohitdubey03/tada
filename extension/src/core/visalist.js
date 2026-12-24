// The shared list of roles that can come with a visa: rebuilt twice a day on GitHub from company career boards
// and official sponsor registers (site/ in the repo). tada downloads the same file for everyone and sends nothing.
import { analyze } from "./analyze.js";
import { scoreJob } from "./score.js";
import { titleMatch } from "./filters.js";
import { jobKey, upsert } from "./dedupe.js";
import { needsVisa } from "./visa.js";

export const LIST_URL = "https://rohitdubey03.github.io/tada/jobs.json";
export const COUNTRIES = {
  "united-kingdom": { name: "United Kingdom", the: "the UK", register: "uk", visa: "Skilled Worker visa", limits: "https://www.gov.uk/skilled-worker-visa/your-job" },
  netherlands: { name: "Netherlands", the: "the Netherlands", register: "nl", visa: "highly skilled migrant permit", limits: "https://ind.nl/en/required-amounts-income-requirements" },
  germany: { name: "Germany", the: "Germany", register: null, visa: "EU Blue Card", limits: "https://www.make-it-in-germany.com/en/visa-residence/types/eu-blue-card" },
};
export const FAMILIES = [
  ["data-analyst", "Data analyst", /\b(data|bi|business intelligence|insights?|analytics) analyst\b|\banalytics engineer\b/i],
  ["product-analyst", "Product analyst", /\bproduct (data )?analyst\b|\bgrowth analyst\b/i],
  ["risk-fraud-analyst", "Risk and fraud", /\b(fraud|risk|credit|aml|compliance)\b/i],
  ["data-scientist", "Data scientist", /\bdata scientist\b|\bdata science\b/i],
  ["data-engineer", "Data engineer", /\bdata (platform )?engineer\b/i],
  ["machine-learning", "Machine learning", /\b(machine learning|ml|ai) (engineer|scientist|researcher)\b|\bresearch scientist\b/i],
  ["software-engineer", "Software engineer", /\b(software|backend|back-end|frontend|front-end|full[- ]?stack|ios|android|mobile|web|platform|devops|site reliability) (engineer|developer)\b/i],
  ["product-manager", "Product manager", /\bproduct (manager|owner)\b/i],
  ["designer", "Designer", /\b(product|ux|ui|brand|visual) designer\b/i],
  ["finance", "Finance", /\b(finance|financial|treasury|accounting|accountant|fp&a)\b/i],
];
export const sponsorOf = (r) => (r.group === "check" ? "check" : r.registered ? "yes" : "none");
const HOUR = 36e5, str = (v) => (typeof v === "string" ? v.slice(0, 300) : "");

const clean = (r) => ({ source: str(r.source), sourceId: str(r.sourceId), title: str(r.title), company: str(r.company), location: str(r.location), url: str(r.url), posted: str(r.posted), country: str(r.country), family: str(r.family),
  pay: str(r.pay), group: str(r.group), registered: str(r.registered) });

// the saved copy, refreshed when it's over an hour old; a failed download keeps the old copy
export async function loadVisaList(db, fetchImpl, now = Date.now()) {
  const saved = await db.getMeta("visaList");
  if (saved && now - Date.parse(saved.at) < HOUR) return saved;
  try {
    const r = await fetchImpl(LIST_URL, { cache: "no-cache", credentials: "omit" });
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    if (j.sample || !Array.isArray(j.roles)) throw new Error("unexpected file");
    const next = { at: new Date(now).toISOString(), updated: str(j.updated), roles: j.roles.map(clean).filter((x) => x.title && x.company && /^https:\/\//.test(x.url) && COUNTRIES[x.country]) };
    await db.setMeta("visaList", next);
    return next;
  } catch (e) { return saved ? { ...saved, failed: true } : { roles: [], failed: true }; }
}

// The kind of job in your keywords, from the word that names it: "risk analytics" and "BI analyst" are both analyst work.
// Words like engineer or manager say too little on their own, so they don't count.
const KIND = [[/^analy/, /\banaly(st|sts|tics|sis)\b/i], [/^scientist/, /\bscientist\b|\bdata science\b/i], [/^design/, /\bdesigner\b/i], [/^accountant/, /\baccount(ant|ing)\b/i]];
export function closeTo(title, profile) {
  if ((profile.excludeTitle || []).some((w) => w && new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(title))) return false;
  const words = profile.keywords.flatMap((k) => k.toLowerCase().split(/[^a-z]+/));
  return KIND.some(([mine, theirs]) => words.some((w) => mine.test(w)) && theirs.test(title));
}
// which view to open on: your matches, else close ones; never the whole list unasked
export const visaScope = (roles) => (roles.some((r) => r.match) || !roles.some((r) => r.close) ? "mine" : "close");

// roles in countries where you'd need a visa, the ones matching your search first
export function visaRolesFor(list, { home, profiles = [], jobs = [] }) {
  const mine = new Map(jobs.map((j) => [j.key, j])), active = profiles.filter((p) => p.active);
  return list.roles.filter((r) => !home?.country || needsVisa(home.country, COUNTRIES[r.country].name))
    .map((r) => ({ ...r, key: jobKey(r.company, r.title, r.location), match: active.some((p) => titleMatch(r.title, p)), close: active.some((p) => closeTo(r.title, p)) }))
    .map((r) => ({ ...r, job: mine.get(r.key) || null }))
    .sort((a, b) => b.match - a.match || b.close - a.close || b.posted.localeCompare(a.posted));
}

export function filterVisa(roles, f = {}, now = Date.now(), skip) {
  const on = (k) => k !== skip && f[k], words = String(f.q || "").toLowerCase().split(/\s+/).filter(Boolean);
  return roles.filter((r) => (f.scope === "mine" ? r.match : f.scope === "close" ? r.match || r.close : true) && (!on("country") || r.country === f.country) && (!on("family") || r.family === f.family) && (!on("sponsor") || sponsorOf(r) === f.sponsor) && (!on("pay") || r.pay)
    && (!on("days") || (r.posted && now - Date.parse(r.posted) <= (Number(f.days) + 1) * 864e5)) && words.every((w) => `${r.title} ${r.company} ${r.location}`.toLowerCase().includes(w)));
}

// Put one in your own roles, shortlisted. It keeps its board id, so later runs score it fully and notice when it closes.
export async function saveVisaRole(db, r, { settings, profiles }, now = new Date().toISOString()) {
  const key = jobKey(r.company, r.title, r.location), old = await db.getJob(key);
  if (old) return old;
  const profile = profiles.find((p) => p.active && titleMatch(r.title, p)) || profiles.find((p) => p.active) || profiles[0];
  const listing = { source: r.source || "visa", sourceId: r.sourceId || r.url, title: r.title, company: r.company, location: r.location, url: r.url, postedDate: r.posted };
  const analysis = analyze(`${r.title}\n${r.pay || ""}`, r.location, profile.boostWords, settings.home);
  const s = scoreJob({ title: r.title, description: "" }, analysis, profile, titleMatch(r.title, profile), settings.weights);
  const { job } = upsert(null, listing, { ...s, analysis }, profile.id, now);
  Object.assign(job, { status: "shortlisted", history: [{ status: "shortlisted", at: now }] });
  await db.putJob(job);
  await db.putListing({ ...listing, id: job.listingIds[0], jobKey: key, firstSeen: now, lastSeen: now, thin: true });
  return job;
}
