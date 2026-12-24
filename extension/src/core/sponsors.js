// Official visa-sponsor registers: parsing, matching a company to them, and the score signal.
// UK: Home Office register of licensed sponsors (CSV). Netherlands: IND public register of recognised
// sponsors (HTML table). US: USCIS H-1B Employer Data Hub annual files (CSV).
import { mainCountry } from "./places.js";

const SUFFIX = /(?<![\p{L}\p{N}])(gmbh|ltd|limited|inc|llc|plc|ag|se|bv|b\.v\.|n\.v\.|nv|oü|ou|s\.a\.|sa|srl|pte|pvt|private|corporation|corp|company|co|l\.l\.c\.|lp|llp|uk|usa|us)(?![\p{L}\p{N}])\.?/giu;
export const nameWords = (s) => String(s || "").toLowerCase().replace(/&/g, " and ").replace(SUFFIX, " ").split(/[^\p{L}\p{N}]+/u).filter(Boolean);

export const REGISTERS = {
  uk: { country: "United Kingdom", label: "UK Home Office register of licensed sponsors", short: "licensed UK visa sponsor", page: "https://www.gov.uk/government/publications/register-of-licensed-sponsors-workers" },
  nl: { country: "Netherlands", label: "IND public register of recognised sponsors", short: "recognised sponsor in the Netherlands", page: "https://ind.nl/en/public-register-recognised-sponsors/public-register-regular-labour-and-highly-skilled-migrants" },
  us: { country: "United States", label: "USCIS H-1B Employer Data Hub", short: "H-1B sponsor in the US", page: "https://www.uscis.gov/archive/h-1b-employer-data-hub-files" },
};

// small CSV reader (quoted fields, commas and newlines inside quotes); the registers run to 100k+ rows
export function rows(csv) {
  const out = []; let row = [], f = "", q = false;
  const t = String(csv).replace(/^\uFEFF/, "");
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(f); f = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && t[i + 1] === "\n") i++; row.push(f); out.push(row); row = []; f = ""; }
    else f += ch;
  }
  if (f || row.length) { row.push(f); out.push(row); }
  return out;
}

// UK CSV: "Organisation Name","Town/City","County","Type & Rating","Route". Keep Skilled Worker-type routes.
export function parseUk(csv) {
  const r = rows(csv);
  const h = (r[0] || []).map((x) => String(x).toLowerCase());
  const ni = h.findIndex((x) => x.includes("organisation")), ri = h.findIndex((x) => x.includes("route"));
  if (ni < 0) throw new Error("UK register format changed");
  const out = new Map();
  for (const row of r.slice(1)) {
    const name = String(row[ni] || "").trim();
    if (!name) continue;
    if (ri >= 0 && row[ri] && !/skilled worker|global business mobility|scale-up|senior or specialist|intra-company|graduate trainee/i.test(row[ri])) continue;
    out.set(name, 1);
  }
  return [...out.keys()];
}

// NL: an HTML table of Organisation | KvK number.
export function parseNl(html) {
  const out = [];
  for (const [, row] of String(html).matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((m) => m[1].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#039;|&#39;/g, "'").replace(/\s+/g, " ").trim());
    if (cells.length >= 2 && /^\d{6,9}$/.test(cells[1]) && cells[0]) out.push(cells[0]);
  }
  if (!out.length) throw new Error("Netherlands register format changed");
  return out;
}

// US: one row per employer and year with initial/continuing approval counts.
export function parseUs(csv) {
  const r = rows(csv);
  const h = (r[0] || []).map((x) => String(x).toLowerCase());
  const ni = h.findIndex((x) => x.includes("employer"));
  const ai = h.map((x, i) => (/approval/.test(x) ? i : -1)).filter((i) => i >= 0);
  if (ni < 0 || !ai.length) throw new Error("H-1B file format changed");
  const out = new Map();
  for (const row of r.slice(1)) {
    const name = String(row[ni] || "").trim();
    const n = ai.reduce((s, i) => s + (Number(String(row[i]).replace(/,/g, "")) || 0), 0);
    if (name && n > 0) out.set(name, (out.get(name) || 0) + n);
  }
  return [...out.entries()];
}

// Index for matching: exact (all words) and by first word for "starts with the company's name".
export function buildIndex(entries) {
  const exact = new Map(), first = new Map();
  for (const e of entries) {
    const [name, count] = Array.isArray(e) ? e : [e, 0];
    const w = nameWords(name);
    if (!w.length) continue;
    const key = w.join(" ");
    if (!exact.has(key)) exact.set(key, { name, count });
    const list = first.get(w[0]) || [];
    if (list.length < 50) list.push({ name, count, words: w });
    first.set(w[0], list);
  }
  return { exact, first };
}

export function matchCompany(company, index) {
  if (!index) return null;
  const w = nameWords(company);
  if (!w.length || w.join("").length < 3) return null;
  const hit = index.exact.get(w.join(" "));
  if (hit) return { ...hit, how: "exact" };
  // registered name begins with the company's own name, e.g. "Wise" -> "Wise Payments Limited"
  const cands = (index.first.get(w[0]) || []).filter((c) => w.every((x, i) => c.words[i] === x));
  if (cands.length >= 1 && cands.length <= 3 && w.join("").length >= 4) return { ...cands[0], how: "starts", others: cands.length - 1 };
  return null;
}

// The signal: only when the job is in that register's country and the user doesn't live there.
export function sponsorSignal(job, indexes, home, W) {
  const c = (job.visaCountry || mainCountry(job.location));
  if (!c || c === home?.country) return null;
  const id = Object.keys(REGISTERS).find((k) => REGISTERS[k].country === c);
  if (!id || !indexes?.[id]) return null;
  const m = matchCompany(job.company, indexes[id]);
  if (!m) return null;
  const R = REGISTERS[id];
  const what = id === "us" ? `${R.short} (${m.count} H-1B petitions approved)` : R.short;
  return { signal: `${what}${m.how === "starts" ? ", name match" : ""}`, points: job.analysis?.sponsorship === "refused" ? 0 : m.how === "exact" ? W.licensedSponsor : Math.ceil(W.licensedSponsor / 2),
    evidence: `${R.label}: “${m.name}”`, personal: true, source: "register" };
}
