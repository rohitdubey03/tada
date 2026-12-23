// Turns open roles + official sponsor registers into plain static pages. Pure: no network, no clock of its own.
import { countryIn } from "../extension/src/core/places.js";
import { matchCompany, REGISTERS } from "../extension/src/core/sponsors.js";
import { payCheck, CHECKED } from "../extension/src/core/visa.js";
import { analyze } from "../extension/src/core/analyze.js";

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
const OTHER = /\b(account (executive|manager|director)|sales|counsel|lawyer|legal|solutions? architect|business development|recruiter|talent|marketing|customer success|sdr|bdr)\b/i;
const NOT_A_JOB = /\b(talent (pool|community)|expression of interest|interest form|future opening|future opportunit|speculative|evergreen|join our)/i;
export const familyOf = (title) => OTHER.test(title) || NOT_A_JOB.test(title) ? null : FAMILIES.find(([, , re]) => re.test(title))?.[0] || null;
const ABROAD = { country: "India" };   // stands for anyone who needs a visa; the limits don't depend on which country

// listings: [{title, company, location, url, postedDate, description}], indexes: {uk, nl}
export function visaRoles(listings, indexes, now) {
  const out = [], seen = new Set();
  for (const l of listings) {
    const country = countryIn(l.location || ""), slug = Object.keys(COUNTRIES).find((k) => COUNTRIES[k].name === country), family = familyOf(l.title || "");
    if (!slug || !family || seen.has(l.url) || !/^https:\/\//.test(l.url || "")) continue;
    if (l.postedDate && now - Date.parse(l.postedDate) > 60 * 864e5) continue;
    const analysis = analyze(`${l.title}\n${l.description || ""}`, l.location), pay = payCheck({ ...l, analysis }, { home: ABROAD, now });
    if (!pay || pay.stale || analysis.sponsorship === "refused" || pay.verdict === "below" || pay.verdict === "reduced") continue;
    const reg = COUNTRIES[slug].register, m = reg ? matchCompany(l.company, indexes[reg]) : null;
    if (reg && (!m || m.others > 0)) continue;                         // not on the register, or could be several firms
    if (!reg && pay.verdict === "unstated") continue;                  // Germany has no register, so pay is the only evidence
    seen.add(l.url);
    out.push({ title: l.title, company: l.company, location: l.location, url: l.url, posted: l.postedDate || null, country: slug, family, need: pay.need, year: pay.year,
      pay: analysis.salary?.text || null, group: m?.how === "starts" ? "check" : pay.verdict === "unstated" ? "unstated" : pay.verdict, registered: m?.name || null });
  }
  return out.sort((a, b) => (b.posted || "").localeCompare(a.posted || ""));
}

const sponsorOf = (r) => (r.group === "check" ? "check" : r.registered ? "yes" : "none");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const day = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const MIN = 3;   // fewer roles than this and search engines are asked not to list the page

const groups = (c) => [
  ["clears", c.register ? "Registered sponsor, and the pay clears the limit" : "The pay clears the limit"],
  ["partly", c.register ? "Registered sponsor, and the top of the pay range clears the limit" : "The top of the pay range clears the limit"],
  ["unstated", "Registered sponsor, pay not stated in the ad"],
  ["check", "The employer's name looks like one on the register. Check it's the same company"],
];
const NOTE = { clears: "Pay clears the visa limit", partly: "Top of the pay range clears the visa limit" };
const row = (r, all) => `<li${all ? ` data-country="${r.country}" data-type="${r.family}" data-sponsor="${sponsorOf(r)}" data-pay="${r.pay ? "yes" : "no"}" data-posted="${esc(r.posted || "")}"` : ""}><a href="${esc(r.url)}" rel="noopener nofollow"><b>${esc(r.title)}</b><span>${esc(r.company)} · ${esc(r.location)}${r.posted ? ` · updated ${esc(day(r.posted))}` : ""}</span>${r.registered ? `<small>${all && r.group === "check" ? "Name looks like" : "On the register as"} “${esc(r.registered)}”${all && r.group === "check" ? " on the register, check it's the same company" : ""}</small>` : ""}${all && NOTE[r.group] ? `<small>${NOTE[r.group]}</small>` : ""}</a><em>${esc(r.pay || "Pay not stated")}</em></li>`;

function shell({ title, desc, path, body, index, base, root, sample }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="description" content="${esc(desc)}">${index && !sample ? "" : '<meta name="robots" content="noindex">'}${base ? `<link rel="canonical" href="${esc(base + path)}">` : ""}<link rel="stylesheet" href="${root}style.css"></head><body>${sample ? '<p class="sample">Sample data. These roles and employers are made up to show the layout.</p>' : ""}<header><a class="mark" href="${root}index.html">tada</a><span>Jobs that can come with a visa</span></header><main>${body}</main><footer><p>Employers are matched by name to the official registers. Being on a register means a company can sponsor. It doesn't mean it will for a particular role, so ask before you apply. Pay limits last checked ${esc(CHECKED)}. This is guidance, not legal advice.</p><p>tada is free and isn't connected to any government or employer listed here.</p></footer></body></html>`;
}

const menu = (name, any, opts) => (opts.length ? `<select name="${name}" aria-label="${esc(any)}"><option value="">${esc(any)}</option>${opts.map(([v, t]) => `<option value="${v}" data-label="${esc(t)}">${esc(t)}</option>`).join("")}</select>` : "");
function filterBar(roles) {
  const has = (k, v) => roles.some((r) => (k === "sponsor" ? sponsorOf(r) : r[k]) === v);
  return `<h2>All roles</h2><form class="filters" id="filters" hidden><input name="q" type="search" placeholder="Search title, company or city" aria-label="Search">`
    + menu("country", "Any country", Object.entries(COUNTRIES).filter(([s]) => has("country", s)).map(([s, c]) => [s, c.name]))
    + menu("type", "Any job type", FAMILIES.filter(([s]) => has("family", s)).map(([s, n]) => [s, n]))
    + menu("sponsor", "Any sponsor", [["yes", "Confirmed sponsor"], ["check", "Name match only"], ["none", "No sponsor list"]].filter(([s]) => has("sponsor", s)))
    + `<select name="pay" aria-label="Pay"><option value="">Any pay</option><option value="yes">Pay stated</option></select><select name="days" aria-label="Updated"><option value="">Any date</option><option value="1">Last 24 hours</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select><button type="button" hidden>Clear</button></form><p class="count" id="count" aria-live="polite"></p><p class="lead" id="none" hidden>No roles match. Try fewer filters.</p><ul id="all">${roles.map((r) => row(r, true)).join("")}</ul><script type="module" src="filter.js"></script>`;
}

export function buildPages(roles, { now, base = "", sample = false }) {
  const files = {}, urls = [], stamp = day(now);
  const add = (path, root, o) => { files[`${path}index.html`] = shell({ ...o, path, root, base, sample }); if (o.index) urls.push(path); };
  const money = (r) => (r.country === "united-kingdom" ? "£" : "€") + Math.ceil(r.need).toLocaleString("en-GB");
  const tiles = [];
  for (const [slug, c] of Object.entries(COUNTRIES)) {
    const mine = roles.filter((r) => r.country === slug);
    if (!mine.length) continue;
    const fams = FAMILIES.map(([f, name]) => [f, name, mine.filter((r) => r.family === f)]).filter(([, , l]) => l.length);
    tiles.push(`<a class="tile" href="${slug}/index.html"><b>${esc(c.name)}</b><span>${plural(mine.length, "open role")} · ${esc(c.visa)}</span></a>`);
    add(`${slug}/`, "../", { index: mine.length >= MIN, title: `Visa sponsorship jobs in ${c.the} | tada`, desc: `${plural(mine.length, "open role")} in ${c.the} checked against the ${c.visa} rules. Updated ${stamp}.`,
      body: `<h1>Visa sponsorship jobs in ${esc(c.the)}</h1><p class="lead">${plural(mine.length, "open role")}, updated ${esc(stamp)}.</p><div class="tiles">${fams.map(([f, name, l]) => `<a class="tile" href="${f}/index.html"><b>${esc(name)}</b><span>${plural(l.length, "role")}</span></a>`).join("")}</div>` });
    for (const [f, name, list] of fams) {
      const needs = [...new Set(list.map(money))];
      const lead = `${c.register ? `Each employer was matched to the <a href="${REGISTERS[c.register].page}">${esc(REGISTERS[c.register].label)}</a>` : "Germany has no public list of sponsors, so these are chosen on pay alone"}. The <a href="${c.limits}">${esc(c.visa)}</a> usually needs ${needs.length === 1 ? needs[0] : `${needs[0]} or more`} a year for these jobs in ${list[0].year}.${c.register === "uk" ? " Some jobs have a higher going rate." : ""}${c.register === "uk" && f === "data-analyst" ? " The UK sponsors data analysts through a temporary list that ends on 31 July 2028, and it doesn't let you bring a partner or children." : ""}`;
      add(`${slug}/${f}/`, "../../", { index: list.length >= MIN, title: `${name} jobs with visa sponsorship in ${c.the} | tada`, desc: `${plural(list.length, "open role")} in ${c.the}, checked against ${c.register ? "the official sponsor register and " : ""}the ${c.visa} pay limit. Updated ${stamp}.`,
        body: `<nav><a href="../index.html">${esc(c.name)}</a></nav><h1>${esc(name)} jobs with a visa in ${esc(c.the)}</h1><p class="lead">${lead} Updated ${esc(stamp)}.</p>${groups(c).map(([g, label]) => { const l = list.filter((r) => r.group === g); return l.length ? `<h2>${esc(label)} <i>${l.length}</i></h2><ul>${l.map((r) => row(r)).join("")}</ul>` : ""; }).join("")}` });
    }
  }
  add("", "", { index: roles.length >= MIN, title: "Visa sponsorship jobs, checked against official registers | tada", desc: `${plural(roles.length, "open role")} in ${Object.entries(COUNTRIES).filter(([s]) => roles.some((r) => r.country === s)).map(([, c]) => c.the).join(", ")}. Updated ${stamp}.`,
    body: `<h1>Open roles that can come with a visa</h1><p class="lead">Taken from company career pages, checked against official sponsor registers and this year's pay limits. ${plural(roles.length, "role")}, updated ${esc(stamp)}.</p><div class="tiles">${tiles.join("")}</div>${filterBar(roles)}` });
  if (base && !sample) files["sitemap.xml"] = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${esc(base + u)}</loc><lastmod>${new Date(now).toISOString().slice(0, 10)}</lastmod></url>`).join("")}</urlset>`;
  files["robots.txt"] = `User-agent: *\nAllow: /\n${files["sitemap.xml"] ? `Sitemap: ${base}sitemap.xml\n` : ""}`;
  files["jobs.json"] = JSON.stringify({ updated: new Date(now).toISOString(), sample, roles });
  return files;
}
