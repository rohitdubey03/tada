// One visa verdict per role: does the employer sponsor (official registers), and does the advertised pay
// reach the limit for the visa? Limits are the published ones, dated and linked. Guidance, not legal advice.
import { mainCountry } from "./places.js";
import { sponsorSignal } from "./sponsors.js";

export const CHECKED = "23 December 2026";
const DAY = 864e5;
const EEA = new Set(["Austria", "Belgium", "Croatia", "Cyprus", "Czechia", "Denmark", "Estonia", "Finland", "France", "Germany", "Greece", "Hungary", "Iceland", "Ireland", "Italy", "Latvia",
  "Lithuania", "Luxembourg", "Malta", "Netherlands", "Norway", "Poland", "Portugal", "Romania", "Slovakia", "Slovenia", "Spain", "Sweden", "Bulgaria", "Switzerland"]);
export function needsVisa(home, country) {
  if (!home || !country || home === country) return false;
  if (EEA.has(home) && EEA.has(country)) return false;
  return !(home === "Ireland" && country === "United Kingdom") && !(home === "United Kingdom" && country === "Ireland");
}

// UK going rates (Home Office table, Skilled Worker, 37.5 h week) for titles whose occupation code is fairly clear
const UK_RATES = [
  [/\b(software|backend|back-end|frontend|front-end|full[- ]?stack|web|mobile|ios|android)\s+(engineer|developer)|\bprogrammer\b|\bdata engineer\b|\bdevops\b/i, 54700, "software development"],
  [/\bdata scientist\b|\bstatistician\b|\bactuar(y|ial)\b|\beconomist\b/i, 55100, "statistics and data science"],
  [/\b(solutions?|systems?|data|enterprise) architect\b/i, 54900, "IT architecture"],
  [/\bbusiness analyst\b|\bmanagement consultant\b/i, 50200, "business analysis"],
  [/\b(cyber|information) security\b/i, 48500, "cyber security"],
  [/\b(financial|finance|investment) analyst\b/i, 45800, "financial analysis"],
];
const UK_DATA_ANALYST = /\bdata analyst\b(?!\s+manager)/i;
const LIMITS = {
  "United Kingdom": { cur: "GBP", sign: "£", visa: "Skilled Worker visa", source: "https://www.gov.uk/skilled-worker-visa/your-job", years: { 2026: 41700, 2027: 41700 }, reduced: { 2026: 33400, 2027: 33400 } },
  Germany: { cur: "EUR", sign: "€", visa: "EU Blue Card", source: "https://www.make-it-in-germany.com/en/visa-residence/types/eu-blue-card", years: { 2026: 50700, 2027: 53100 }, reduced: { 2026: 45934.2, 2027: 48108.6 } },
  // monthly amounts without the 8% holiday pay, times 12
  Netherlands: { cur: "EUR", sign: "€", visa: "highly skilled migrant permit", source: "https://ind.nl/en/required-amounts-income-requirements", years: { 2026: 5942 * 12, 2027: 6168 * 12 }, reduced: { 2026: 4357 * 12, 2027: 4523 * 12 } },
};
export const PAY_COUNTRIES = Object.keys(LIMITS);

// yearly [low, high] from the ad's own words, or null when it may be monthly, daily or not pay at all
export function salaryRange(text) {
  const m = [...String(text || "").matchAll(/(\d[\d.,]*)\s?([kK])?/g)].slice(0, 2).map((x) => {
    const s = x[1].replace(/[.,]+$/, "");
    return { n: /^\d{1,3}([.,]\d{3})+$/.test(s) ? Number(s.replace(/[.,]/g, "")) : Number(s.replace(/,/g, "")), k: !!x[2] };
  });
  if (m.length < 2) return null;
  const anyK = m.some((x) => x.k);
  const v = m.map((x) => (x.k || (anyK && x.n < 1000) ? x.n * 1000 : x.n));
  return v.every((x) => x >= 15000 && x <= 500000) && v[0] <= v[1] ? v : null;
}

export function payCheck(job, { home, age, now = Date.now() } = {}) {
  const country = (job.visaCountry || mainCountry(job.location)), L = LIMITS[country];
  if (!L || !needsVisa(home?.country, country)) return null;
  const a = job.analysis || {};
  if (a.workMode === "remote_eligible" || a.workMode === "remote_region") return null;   // done from home, no visa
  // a hire that starts now is decided a couple of months from now, so use the limits in force then
  const known = Object.keys(L.years).map(Number), y = new Date(now + 60 * DAY).getUTCFullYear();
  const year = Math.min(Math.max(y, known[0]), known.at(-1));
  let need = L.years[year], low = L.reduced[year], lowWho, why = "", notes = [];
  const money = (n) => L.sign + Math.ceil(n).toLocaleString("en-GB");
  const uk = country === "United Kingdom", under30 = age === "under26" || age === "26to29";
  if (uk) {
    const temp = UK_DATA_ANALYST.test(job.title || "");
    const rate = !temp && UK_RATES.find(([re]) => re.test(job.title || ""));
    if (rate && rate[1] > need) { need = rate[1]; why = ` for ${rate[2]}`; }
    low = temp ? null : Math.max(low, rate ? rate[1] * 0.7 : 0);
    lowWho = "if you're under 26, a recent graduate or have a relevant PhD";
    if (low && age === "under26") { need = low; low = null; why += " at the under-26 rate"; }
    if (temp) notes.push("The UK sponsors “data analyst” jobs through a temporary list that ends on 31 July 2028, and you couldn't bring a partner or children. Similar jobs filed under another occupation, such as business analyst or data scientist, don't have those limits.");
    else if (!rate) why = " or the going rate for the job, if that's higher";
  } else if (country === "Germany") lowWho = "for shortage jobs such as IT and engineering, or if you graduated in the last 3 years";
  else {
    lowWho = "if you're under 30";
    if (under30) { need = low; low = null; why = " for under-30s"; } else if (age === "30plus") low = null;
  }
  const bar = `The ${L.visa} needs ${money(need)} a year${why}`;
  const sal = a.salary?.currency === L.cur && !a.salary.ote ? a.salary : null;   // "on target" pay includes commission, which doesn't count
  const r = !sal ? null : a.v ? [sal.min, sal.max] : salaryRange(sal.text);
  const out = (verdict, text) => ({ country, verdict, need, text, notes, source: L.source, year, stale: y > known.at(-1) });
  if (!r) return out("unstated", `${bar}. This ad doesn't state yearly pay, so ask before you invest time.`);
  const [lo, hi] = r;
  if (lo >= need) return out("clears", `${bar}. Advertised pay starts at ${money(lo)}.`);
  if (hi >= need) return out("partly", `${bar}. The range is ${money(lo)} to ${money(hi)}, so ask for at least ${money(need)}.`);
  if (low && hi >= low) return out("reduced", `${bar}. This pays up to ${money(hi)}, which only works at the lower limit of ${money(low)}, ${lowWho}.`);
  return out("below", `${bar}. This pays up to ${money(hi)}.${country === "Germany" ? " An ordinary skilled worker permit has no fixed minimum for most people, so it's worth asking." : country === "Netherlands" ? " Recent graduates have a lower limit." : ""}`);
}

// sponsor register and pay, as one line in the score
export function visaSignal(job, { sponsors, home, age, now }, W) {
  const country = (job.visaCountry || mainCountry(job.location));
  const reg = sponsors && needsVisa(home?.country, country) ? sponsorSignal(job, sponsors, home, W) : null;
  const pay = payCheck(job, { home, age, now });
  const refused = job.analysis?.sponsorship === "refused";
  const clears = pay?.verdict === "clears" && !refused, below = pay?.verdict === "below" && country !== "Germany" && !refused;
  if (!reg && !clears && !below) return null;
  const parts = [reg?.signal, clears ? "pay clears the visa limit" : below ? "pay is under the visa limit" : ""].filter(Boolean);
  return { signal: parts.join(", "), points: (reg?.points || 0) + (clears ? W.visaPayClears : below ? W.visaPayBelow : 0),
    evidence: [reg?.evidence, clears || below ? pay.text : ""].filter(Boolean).join(" · "), personal: true, source: reg ? "register" : "visa",
    ...(reg ? { register: reg.evidence } : {}), visa: refused ? "refused" : below ? "low" : reg && clears ? "likely" : reg ? "sponsor" : "pay" };
}
