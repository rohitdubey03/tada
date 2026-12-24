// Remote job boards with public feeds: one or a few requests per run each, no sign-in.
// Every adapter returns all recent listings; the orchestrator filters titles and scores them.
import { stripHtml, locationOk, isoDate, safeRun } from "./http.js";
import { titleMatch } from "../core/filters.js";
import { logoUrl } from "../core/logos.js";

const remoteWanted = (p) => p.locations.some((l) => /^remote/i.test(l.trim()));
const remoteLoc = (r) => `Remote (${String(r || "").trim() || "Worldwide"})`;
const sinceDay = (ctx) => new Date(ctx.since).toISOString().slice(0, 10);
const recent = (ctx) => (l) => !l.postedDate || l.postedDate >= sinceDay(ctx);
const money = (min, max, cur, per) => (min || max ? `${cur || ""} ${[min, max].filter(Boolean).map((n) => Number(n).toLocaleString("en")).join("–")}${per && per !== "yearly" ? ` ${per}` : ""}`.trim() : "");
const lastWords = (p) => [...new Set(p.keywords.map((k) => k.trim().toLowerCase().split(/\s+/).at(-1)).filter((w) => w && w.length > 2))].slice(0, 4);
// which of a board's categories hold your kind of job: [your keywords, Remotive, We Work Remotely]
const REST = ["all-others", "all-other-remote-jobs"];
const KINDS = [[/data|analy|scien|statist|\bbi\b|insight/, ["data", "product"], ["remote-product-jobs", "remote-management-and-finance-jobs"]], [/back.?end/, ["software-development"], ["remote-back-end-programming-jobs", "remote-programming-jobs"]], [/front.?end/, ["software-development"], ["remote-front-end-programming-jobs", "remote-programming-jobs"]],
  [/software|engineer|developer|programm|full.?stack|mobile|ios|android/, ["software-development"], ["remote-programming-jobs", "remote-full-stack-programming-jobs"]], [/devops|sre|reliability|cloud|infrastructure|sysadmin/, ["devops"], ["remote-devops-sysadmin-jobs"]], [/machine learning|\bml\b|\bai\b/, ["artificial-intelligence"], ["remote-programming-jobs"]],
  [/design|\bux\b|\bui\b/, ["design"], ["remote-design-jobs"]], [/product (manag|own|lead)/, ["product"], ["remote-product-jobs"]], [/market|seo|content|brand|growth/, ["marketing"], ["remote-sales-and-marketing-jobs"]], [/sales|account (exec|manag)|business develop/, ["sales"], ["remote-sales-and-marketing-jobs"]],
  [/support|customer/, ["customer-service"], ["remote-customer-support-jobs"]], [/financ|account(ant|ing)|treasury|payroll|tax/, ["finance"], ["remote-management-and-finance-jobs"]], [/recruit|talent|people|\bhr\b|human resources/, ["human-resources"], []], [/project|program/, ["project-management"], ["remote-management-and-finance-jobs"]],
  [/operations/, ["operations"], ["remote-management-and-finance-jobs"]], [/writ|editor|copy/, ["writing"], []], [/legal|counsel|lawyer|compliance/, ["legal", "compliance"], []], [/\bqa\b|test|quality/, ["qa"], ["remote-programming-jobs"]], [/teach|tutor|education/, ["education"], []], [/nurse|medical|clinic|health/, ["medical"], []]];
function categories(p, i) {
  const hits = p.keywords.flatMap((k) => KINDS.filter(([re]) => re.test(k.toLowerCase())).map((x) => x[i + 1])), out = [];
  for (let n = 0; n < 2; n++) for (const h of hits) if (h[n]) out.push(h[n]);     // each keyword's main category first
  return [...new Set(i ? [REST[1], ...out] : out.length ? out : [REST[0]])];
}
const item = (id, profile, params) => ({ id: `${id}|${profile.id}|${JSON.stringify(params)}`, profileId: profile.id, source: id, kind: "search", params });

async function getJson(http, url, name) {
  const r = await http.get(url);
  if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
  try { return r.json(); } catch { throw new Error(`${name} page format changed`); }
}
function feed(id, label, { remoteOnly = true, plan, run }) {
  return {
    id, label,
    plan(profile, ctx) { return remoteOnly && !remoteWanted(profile) ? [] : plan(profile, ctx).map((p) => item(id, profile, p)); },
    async run(it, http, ctx) { return safeRun(id, () => run(it.params, http, ctx, (p) => item(id, ctx.profile, p))); },
    async describe(l) { return l.description || ""; },
  };
}

export const remotive = feed("remotive", "Remotive", {
  // Remotive asks API users to keep requests low: three category requests per run at most
  plan: (p) => categories(p, 0).slice(0, 3).map((category) => ({ category })),
  async run({ category }, http, ctx) {
    const j = await getJson(http, `https://remotive.com/api/remote-jobs?category=${category}`, "remotive");
    if (!Array.isArray(j.jobs)) throw new Error("remotive page format changed");
    const listings = j.jobs.map((x) => ({ source: "remotive", sourceId: String(x.id), title: x.title, company: x.company_name, logo: logoUrl(x.company_logo, x.company_logo_url), location: remoteLoc(x.candidate_required_location),
      url: x.url, postedDate: isoDate(/Z|[+-]\d\d:?\d\d$/.test(x.publication_date || "") ? x.publication_date : `${x.publication_date}Z`), description: `${stripHtml(x.description)}\n${x.salary || ""}`.trim() })).filter(recent(ctx));
    return { listings, next: [] };
  },
});

export const himalayas = feed("himalayas", "Himalayas", {
  plan: (p) => p.keywords.map((kw) => ({ kw, page: 1 })),
  async run({ kw, page }, http, ctx, mk) {
    const j = await getJson(http, `https://himalayas.app/jobs/api/search?${new URLSearchParams({ q: kw, page: String(page) })}`, "himalayas");
    if (!Array.isArray(j.jobs)) throw new Error("himalayas page format changed");
    const listings = j.jobs.map((x) => ({ source: "himalayas", sourceId: x.guid || `${x.companySlug}/${x.title}`, title: x.title, company: x.companyName, logo: logoUrl(x.companyLogo),
      location: remoteLoc((x.locationRestrictions || []).join(", ")), url: x.guid || x.applicationLink, postedDate: isoDate(x.pubDate ? x.pubDate * 1000 : ""),
      description: `${stripHtml(x.description || x.excerpt)}\n${money(x.minSalary, x.maxSalary, x.currency, x.salaryPeriod)}`.trim() })).filter(recent(ctx));
    return { listings, next: j.jobs.length >= 20 && page < 2 ? [mk({ kw, page: page + 1 })] : [] };
  },
});

export const remoteok = feed("remoteok", "Remote OK", {
  plan: (p) => lastWords(p).map((tag) => ({ tag })),
  async run({ tag }, http, ctx) {
    const j = await getJson(http, `https://remoteok.com/api?tag=${encodeURIComponent(tag)}`, "remoteok");
    if (!Array.isArray(j)) throw new Error("remoteok page format changed");
    const listings = j.filter((x) => x && x.id && x.position).map((x) => ({ source: "remoteok", sourceId: String(x.id), title: x.position, company: x.company, logo: logoUrl(x.company_logo, x.logo), location: remoteLoc(x.location),
      url: x.url, postedDate: isoDate(x.date || (x.epoch ? x.epoch * 1000 : "")), description: `${stripHtml(x.description)}\n${money(x.salary_min, x.salary_max, "USD")}`.trim() })).filter(recent(ctx));
    return { listings, next: [] };
  },
});

export const jobicy = feed("jobicy", "Jobicy", {
  plan: (p) => p.keywords.map((kw) => ({ kw })),
  async run({ kw }, http, ctx) {
    const j = await getJson(http, `https://jobicy.com/api/v2/remote-jobs?${new URLSearchParams({ count: "50", tag: kw })}`, "jobicy");
    if (!Array.isArray(j.jobs)) throw new Error("jobicy page format changed");
    const listings = j.jobs.map((x) => ({ source: "jobicy", sourceId: String(x.id), title: stripHtml(x.jobTitle), company: x.companyName, logo: logoUrl(x.companyLogo), location: remoteLoc(x.jobGeo),
      url: x.url, postedDate: isoDate(x.pubDate), description: `${stripHtml(x.jobDescription || x.jobExcerpt)}\n${money(x.salaryMin || x.annualSalaryMin, x.salaryMax || x.annualSalaryMax, x.salaryCurrency, x.salaryPeriod)}`.trim() })).filter(recent(ctx));
    return { listings, next: [] };
  },
});

export const arbeitnow = feed("arbeitnow", "Arbeitnow (Europe)", {
  remoteOnly: false,
  plan: () => [{ visa: true, page: 1 }, { visa: false, page: 1 }],
  async run({ visa, page }, http, ctx, mk) {
    const q = new URLSearchParams({ page: String(page) });
    if (visa) q.set("visa_sponsorship", "true");
    const j = await getJson(http, `https://www.arbeitnow.com/api/job-board-api?${q}`, "arbeitnow");
    if (!Array.isArray(j.data)) throw new Error("arbeitnow page format changed");
    const all = j.data.map((x) => ({ source: "arbeitnow", sourceId: x.slug, title: x.title, company: x.company_name, location: x.remote ? remoteLoc(x.location) : x.location,
      url: x.url, postedDate: isoDate(x.created_at ? x.created_at * 1000 : ""), remote: !!x.remote,
      description: `${stripHtml(x.description)}${visa ? "\n\nVisa sponsorship is available (listed by Arbeitnow)." : ""}` }));
    const fresh = all.filter(recent(ctx));
    const listings = fresh.filter((l) => locationOk(l.location, l.remote, ctx.profile)).map(({ remote, ...l }) => l);
    return { listings, next: fresh.length === all.length && all.length && j.links?.next && page < 3 ? [mk({ visa, page: page + 1 })] : [] };
  },
});

const ent = (s) => String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
const tag = (xml, t) => { const m = xml.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`)); return m ? m[1].trim() : ""; };
export const weworkremotely = feed("weworkremotely", "We Work Remotely", {
  plan: (p) => categories(p, 1).slice(0, 5).map((cat) => ({ cat })),
  async run({ cat }, http, ctx) {
    const r = await http.get(`https://weworkremotely.com/categories/${cat}.rss`);
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    if (!/<rss|<channel/i.test(r.text)) throw new Error("weworkremotely feed format changed");
    const listings = [...r.text.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, x]) => {
      const full = ent(tag(x, "title"));
      const i = full.indexOf(": ");
      const guid = ent(tag(x, "guid")) || ent(tag(x, "link"));
      return { source: "weworkremotely", sourceId: guid.split("/").pop(), title: i > 0 ? full.slice(i + 2) : full, company: i > 0 ? full.slice(0, i) : "",
        location: remoteLoc(ent(tag(x, "region"))), url: guid, postedDate: isoDate(ent(tag(x, "pubDate"))), description: stripHtml(ent(tag(x, "description"))) };
    }).filter(recent(ctx));
    return { listings, next: [] };
  },
});

export const workingnomads = feed("workingnomads", "Working Nomads", {
  plan: () => [{ all: true }],
  async run(_p, http, ctx) {
    const j = await getJson(http, "https://www.workingnomads.com/api/exposed_jobs/", "workingnomads");
    if (!Array.isArray(j)) throw new Error("workingnomads page format changed");
    const listings = j.map((x) => ({ source: "workingnomads", sourceId: (x.url || "").replace(/\/$/, "").split("/").pop(), title: x.title, company: x.company_name,
      location: remoteLoc(x.location), url: x.url, postedDate: isoDate(x.pub_date), description: stripHtml(x.description) })).filter(recent(ctx));
    return { listings, next: [] };
  },
});

// Hacker News "Ask HN: Who is hiring?" — a monthly thread; each top-level comment is one company's post,
// usually starting "Company | Role(s) | Location | VISA | Salary". One post can yield several roles.
const HN = "https://hn.algolia.com/api/v1/search_by_date";
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const NO_VISA = /no visa|not (able to )?sponsor|unable to sponsor|without (visa )?sponsorship|cannot sponsor|can't sponsor/i;
export const hnhiring = feed("hnhiring", "Hacker News: Who is hiring", {
  remoteOnly: false,
  plan: () => [{ step: "threads" }],
  async run(p, http, ctx, mk) {
    if (p.step === "threads") {
      const j = await getJson(http, `${HN}?${new URLSearchParams({ tags: "story,author_whoishiring", hitsPerPage: "6" })}`, "hnhiring");
      const threads = (j.hits || []).filter((h) => /who is hiring/i.test(h.title)).sort((a, b) => b.created_at_i - a.created_at_i);
      if (!threads.length) throw new Error("hnhiring: no Who is hiring thread found");
      const use = threads[0].created_at_i * 1000 > ctx.since && threads[1] ? threads.slice(0, 2) : threads.slice(0, 1);
      return { listings: [], next: use.map((t) => mk({ step: "comments", story: t.objectID, page: 0 })) };
    }
    const q = new URLSearchParams({ tags: `comment,story_${p.story}`, numericFilters: `created_at_i>${Math.floor(ctx.since / 1000)}`, hitsPerPage: "1000", page: String(p.page) });
    const j = await getJson(http, `${HN}?${q}`, "hnhiring");
    if (!Array.isArray(j.hits)) throw new Error("hnhiring page format changed");
    const listings = [];
    for (const c of j.hits) {
      if (String(c.parent_id) !== String(p.story) || !c.comment_text) continue;
      const html = ent(c.comment_text);
      const header = stripHtml(html.split(/<p>/i)[0]);
      const segs = header.split("|").map((x) => x.trim()).filter(Boolean);
      if (segs.length < 2) continue;
      const company = segs[0].replace(/\s*\(.*?\)\s*$/, "");
      const roles = [], rest = [];
      for (const seg of segs.slice(1)) {
        const parts = seg.split(/,|\s\/\s|;|\band\b/).map((x) => x.trim()).filter(Boolean);
        const hits = parts.filter((x) => x.length < 80 && titleMatch(x, ctx.profile));
        if (hits.length) roles.push(...hits);
        else if (!/https?:|www\.|[$£€]\s?\d|\d+\s?k\b|visa|equity/i.test(seg)) rest.push(seg);
      }
      if (!roles.length) continue;
      const text = stripHtml(html);
      const visa = /\bvisa\b/i.test(header) && !NO_VISA.test(text);   // the thread's convention: VISA in the first line
      const where = rest.join(", ");
      for (const title of [...new Set(roles)]) {
        listings.push({ source: "hnhiring", sourceId: `${c.objectID}-${slug(title)}`, title, company, location: /remote/i.test(where) ? remoteLoc(where.replace(/\bremote\b[,:]?/i, "").trim()) : where,
          url: `https://news.ycombinator.com/item?id=${c.objectID}`, postedDate: isoDate(c.created_at_i * 1000),
          description: `${text}${visa ? "\n\nVisa sponsorship is available (the post is marked VISA)." : ""}` });
      }
    }
    return { listings, next: j.nbPages > p.page + 1 && p.page < 2 ? [mk({ ...p, page: p.page + 1 })] : [] };
  },
});

// Relocate.me lists only roles that come with relocation help. No feed, so tada reads the listing
// pages (job links look like /country/city/company/title-123) and fetches a role's page for its text.
const titleCase = (s) => s.split("-").map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");
export const relocateme = {
  ...feed("relocateme", "Relocate.me", {
    remoteOnly: false,
    plan: () => [{ page: 1 }],
    async run({ page }, http, ctx, mk) {
      const r = await http.get(`https://relocate.me/international-jobs${page > 1 ? `?page=${page}` : ""}`);
      if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
      const seen = new Set();
      const all = [...r.text.matchAll(/<a[^>]+href="\/([a-z-]+)\/([a-z-]+)\/([a-z0-9-]+)\/([a-z0-9-]+-(\d+))"[^>]*>([\s\S]*?)<\/a>/g)]
        .filter((m) => !seen.has(m[5]) && seen.add(m[5]))
        .map(([, country, city, company, path, id, text]) => ({ source: "relocateme", sourceId: id, title: stripHtml(ent(text)).replace(new RegExp(`\\s+in\\s+${titleCase(city)}$`, "i"), "").trim(),
          company: titleCase(company), location: `${titleCase(city)}, ${titleCase(country)}`, url: `https://relocate.me/${country}/${city}/${company}/${path}`, postedDate: "", description: "" }));
      if (page === 1 && !all.length && !/relocate/i.test(r.text)) throw new Error("relocateme page format changed");
      const listings = all.filter((l) => locationOk(l.location, false, ctx.profile));
      return { listings, next: all.length && page < 6 ? [mk({ page: page + 1 })] : [] };
    },
  }),
  async describe(l, http) {
    try {
      const r = await http.get(l.url);
      if (r.status !== 200) return "";
      const main = (r.text.match(/<main[\s\S]*?<\/main>/i) || [r.text])[0];
      return `${stripHtml(main).slice(0, 20000)}\n\nRelocation support is offered (listed on Relocate.me).`;
    } catch { return ""; }
  },
};

export const FEEDS = { remotive, himalayas, remoteok, jobicy, arbeitnow, weworkremotely, workingnomads, hnhiring, relocateme };
