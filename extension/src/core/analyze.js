import { isLocal, homeMentioned, countriesIn, WORLDWIDE, localLanguages, regionNamed } from "./places.js";
// Reads a job ad (title, description, location) for visa/relocation, remote scope, languages, years and pay.
// Everything is judged sentence by sentence: "not eligible for relocation assistance" must not read as an offer.
export const READER = 2;   // bump when the rules change, so roles read by older rules are read again

export function clauses(text) {
  return String(text || "").split(/\n+|(?<=[.!?;])\s+|\s[-–—•●·▪◦*]\s|\p{Extended_Pictographic}\uFE0F?/u).map((s) => s.trim()).filter((s) => s.length > 1);
}
const NOT = /\b(no|not|cannot|can['’]?t|unable|won['’]?t|don['’]?t|doesn['’]?t|aren['’]?t|isn['’]?t|neither|nor|without)\b(?! only)/i;
const short = (s) => s.slice(0, 200);

// ---- visa and relocation ----
const VISA_HELP = /\bvisa (sponsorship|support|assistance|help)|\bsponsor(ing|s|ship)?\b.{0,40}\b(visas?|work permits?|work authori[sz]ation|for this (role|position)|at this time)\b|\b(offer|provid\w+|require|need|without|available)\b.{0,30}\b(visa |work )?sponsorship\b|\bsponsorship (is |of )/i;
const MOVE_HELP = /\brelocation[- ](package|support|assistance|bonus|allowance|budget|help|expenses?)\b|\brelocation to \p{Lu}|\b(help|assist|support)\w*\b.{0,25}\brelocat\w+/iu;
const NOT_VISA = /\bexport (licen[cs]e|laws?)\b|\b(executive|event|project|programme?|senior|stakeholder|gain|customer) sponsorship\b/i;
const HAVE_RIGHT = /\b(right to work|(legally |already )*(eligible|authori[sz]ed|entitled|permitted) to work|work authori[sz]ation|valid work permit|(US|U\.S\.|UK|EU|British|German|French|Dutch|Australian) citizen(ship|s)?)\b/i;
const MUST = /\b(must|need(s|ed)?|require[sd]?|only|already|existing|have|having|hold|holding|with|valid|independent|legally|obtain)\b/i;
const SOFT = /\b(prioriti[sz]\w*|prefer\w*|ideally|encourage\w*|particularly|proof of|show|verify|verification|checks?|documents?|regardless|e-verify|equal|if you|regard|race|discriminat\w*|may require|export)\b/i;
const outside = (c) => { const o = c.replace(/\([^)]*\)/g, " "); return VISA_HELP.test(o) || MOVE_HELP.test(o) ? o : c; };   // "we can sponsor for the UK (not Spain)"
export const PROOF_ONLY = SOFT;
function visaOf(cs) {
  let yes, move, no;
  for (const c of cs) {
    if (/\?$/.test(c)) continue;                                   // "will you require sponsorship?"
    const help = VISA_HELP.test(c) && !NOT_VISA.test(c), m = c.match(MOVE_HELP), neg = NOT.test(outside(c));
    if (help && /\bprioriti[sz]/i.test(c)) continue;
    if (help && neg) no ||= c;
    else if (help) yes ||= c;
    else if (m && !neg) move ||= c;
    else if (c.length < 320 && HAVE_RIGHT.test(c) && MUST.test(c) && !SOFT.test(c)) no ||= c;
  }
  return yes ? ["confirmed", yes, "visa"] : no ? ["refused", no] : move ? ["confirmed", move, "relocation"] : ["not_mentioned", null];
}

// ---- remote ----
const REMOTE_JOB = /#LI-Remote\b|\b(fully|100%|completely|entirely)[- ]remote\b|\b(role|position|job|opportunity) (is|can be|will be)( done| performed| a)?( fully| 100%| completely)? remote\b|\bremote (role|position|job|opportunity)\b|\bwork(ing)? (fully )?remotely from\b|\bwork from anywhere\b/i;
const PERK = /\b(polic\w+|weeks?|days?|months?|per year|a year|scheme|perks?|benefit|allowance|abroad|may be|workers|option|leave|teams?)\b/i;
const OFFICE = /\b(hybrid|office-first|in[- ]office|days? (a|per) week|on-?site|based in our)\b/i;
const ANYWHERE = /\banywhere in the world\b|\bwork(ing)? from anywhere\b|\bfrom any (country|location)\b|\b(hire|hiring|remote)\b.{0,25}\b(worldwide|globally|anywhere|any country)\b|\b(worldwide|global)[- ]remote\b/i;
const US_ONLY = /\b401\s?\(?k\)?|\b(US|U\.S\.|USA)[- ]based\b|\b(within|in|across) the (U\.S\.|US|United States)\b.{0,30}\bonly\b/;
const LIVE_IN = /\b(must|need to|required to|only)\b.{0,30}\b(based|located|live|living|reside|residing|residents?)\b.{0,12}\b(in|within|of)\b/i;
function remoteOf(cs, location, home, local, flag) {
  const inPlace = /\bremote\b|\banywhere\b|\bwork from home\b|\bhome[- ]based\b/i.test(location);
  let said = null;
  if (flag !== true && !inPlace) {
    if (flag === false) return null;                               // the job board itself says it isn't remote
    said = cs.find((c) => REMOTE_JOB.test(c) && !NOT.test(c) && !OFFICE.test(c) && !(PERK.test(c) && !/\b(role|position|job|LI-remote)\b/i.test(c))) || null;
    if (!said) return null;
  }
  const wide = cs.find((c) => ANYWHERE.test(c) && !NOT.test(c) && !PERK.test(c));
  if (local || homeMentioned(location, home) || WORLDWIDE.test(location)) return ["remote_eligible", said || location];
  const limited = countriesIn(location).length > 0 || regionNamed(location);
  if (wide && (!limited || /anywhere in the world|from any country/i.test(wide))) return ["remote_eligible", wide];
  if (limited || said) return ["remote_region", said || location];
  const live = cs.find((c) => (LIVE_IN.test(c) && (countriesIn(c).length || regionNamed(c))) || US_ONLY.test(c));
  if (live) return [homeMentioned(live, home) ? "remote_eligible" : "remote_region", live];
  return ["remote_eligible", "No country limit stated"];
}

// ---- languages ----
const LANGS = ["German", "Spanish", "French", "Dutch", "Polish", "Portuguese", "Italian", "Swedish", "Danish", "Norwegian", "Finnish", "Thai", "Arabic", "Mandarin", "Cantonese", "Japanese", "Korean", "Vietnamese",
  "Indonesian", "Malay", "Czech", "Slovak", "Hungarian", "Romanian", "Bulgarian", "Greek", "Turkish", "Hebrew", "Russian", "Ukrainian", "Lithuanian", "Latvian", "Estonian", "Croatian", "Serbian", "Slovenian", "Hindi"];
const L = LANGS.join("|"), LANG = new RegExp(`\\b(${L})\\b`, "gi");
const SKILL = "fluen\\w*|native|mother tongue|proficien\\w*|bilingual|business[- ]level|C1|C2|B2|speak\\w*|spoken|written|verbal|command of|language skills?|languages?|professional level|working knowledge";
const NEEDS = [new RegExp(`\\b(?:${SKILL})\\b[^,:;]{0,45}\\b(?:${L})\\b(?! (?:GAAP|law|market|team|payroll|tax|customers?|clients?|companies|SMEs|defen[cs]e|government|public|entity|regulat\\w+|accounting))|\\b(?:fluen\\w*|proficien\\w*|native|speak\\w*)\\b.{0,80}\\b(?:and|both|of|or)\\b.{0,25}\\b(?:${L})\\b`, "i"),
  new RegExp(`\\b(?:${L})\\b[- ]?(?:\\([^)]*\\) ?)?(?:and \\w+ |& \\w+ |or \\w+ )?(?:${SKILL})\\b`, "i"), new RegExp(`\\b(?:${L})\\b(?: language)?(?: and english)? (?:is |are )?(?:required|essential|mandatory|a must|needed)\\b`, "i")];
const OPTIONAL = /\b(not (required|necessary|needed|a must|essential)|nice[- ]to[- ]have|a plus|plus|bonus|advantage\w*|asset|prefer\w*|desirable|ideally|beneficial|helpful|welcome|optional|would be|benefit)\b/i;
const STOPS = { German: "und der die das ist für mit nicht wir du deine unser auf den dem ein eine oder sie bei zu im von als auch", French: "et les des vous nous avec pour une dans sur est votre notre ou au aux vos nos plus être sont ton tes tu du", Spanish: "y los las para con una del que en tu nuestro nuestra por como más es ser eres sus al",
  Italian: "e il di che per con una del della sono nel alla dei le gli nostro tuo più è", Dutch: "en het een van voor met je wij ons onze niet zijn op te bij als jij naar ook aan", Portuguese: "e os das para com uma do que em seu nossa nosso por como mais é você são no na ao", Polish: "i w na z do się jest oraz dla nie że to od przez jak po twoje nasz", Swedish: "och att det som för med är på av en du vi till inte har din våra ett", English: "and the of to you with our for in we is are your will a be as on that have" };
const STOPSET = Object.entries(STOPS).map(([k, v]) => [k, new Set(v.split(" "))]);
export function adLanguage(text) {
  const w = String(text || "").toLowerCase().split(/[^\p{L}]+/u).filter(Boolean).slice(0, 1200);
  if (w.length < 25) return null;
  const n = STOPSET.map(([k, s]) => [k, w.filter((x) => s.has(x)).length]).sort((a, b) => b[1] - a[1]), en = n.find(([k]) => k === "English")[1];
  return n[0][0] !== "English" && n[0][1] >= w.length * 0.15 && n[0][1] > en * 1.5 ? n[0][0] : null;
}
const cap = (s) => s[0].toUpperCase() + s.slice(1).toLowerCase();
function languagesOf(cs) {
  const out = [];
  for (const c of cs) {
    const found = [...new Set([...c.matchAll(LANG)].map((m) => cap(m[1])))];
    if (!found.length || c.length > 400 || /\b(courses?|classes|lessons)\b/i.test(c)) continue;
    // a comma can separate a need from a wish: "Fluent in English, German is an advantage"
    if (OPTIONAL.test(c) || !NEEDS.some((r) => r.test(c))) continue;
    const either = /\bor\b|\/|at least one|one of/i.test(c);
    if (either && new RegExp(`\\benglish\\b[^.]{0,30}\\bor\\b[^.]{0,30}\\b(${L})\\b|\\b(${L})\\b[^.]{0,30}\\bor\\b[^.]{0,30}\\benglish\\b`, "i").test(c)) continue;
    const add = either && found.length > 1 ? [found.join(" or ")] : found;
    for (const l of add) if (!out.some((o) => o === l || o.split(" or ").includes(l) || l.split(" or ").includes(o))) out.push(l);
  }
  return out;
}

// ---- years of experience ----
function yearsOf(cs) {
  for (const c of cs) for (const m of c.matchAll(/\b(\d{1,2})\s*(?:\+|plus)?\s*(?:(?:[-–]|to)\s*\d{1,2}\s*)?\+?\s*years?\b/gi)) {
    const n = Number(m[1]), before = c.slice(Math.max(0, m.index - 40), m.index), after = c.slice(m.index, m.index + 110);
    if (n < 1 || n > 20 || /\b(last|past|retained|for (over|more than)|within|founded|every|after|up to)\b[^,]{0,20}$/i.test(before) || /^[^,]{0,30}\b(old|ago|contract|of age|from our)\b/i.test(after)) continue;
    if (/experience|exp\b|background|track record|working|PQE|\bas an?\b|\bin an?\b|\bin \w+|designing|building|leading/i.test(before + after) || (/^[^,]{0,14}years?['’]? of\b/i.test(after) && /\b(you|have|least|minimum|require\w*|need)\b/i.test(before))) return n;
  }
  return null;
}

// ---- pay ----
const CUR = { "£": "GBP", "€": "EUR", "₹": "INR", "US$": "USD", "A$": "AUD", "AU$": "AUD", "C$": "CAD", "CA$": "CAD", "S$": "SGD", "SG$": "SGD", "HK$": "HKD", "NZ$": "NZD" };
const CODES = "USD|EUR|GBP|SGD|AED|INR|AUD|CAD|CHF|SEK|DKK|NOK|PLN|HKD|NZD";
const SIGN = `(?:(?:US|AU?|CA?|SG?|HK|NZ)\\$|£|€|\\$|₹|\\b(?:${CODES})\\b)`, NUM = "(\\d[\\d.,]*)\\s?([kK](?![a-z]))?";
const RANGE = new RegExp(`(${SIGN})?\\s?(?<![\\w.])${NUM}\\s*(?:€|£)?\\s*(?:[-–—]|to)\\s*(${SIGN})?\\s?${NUM}(\\s?(?:${CODES}|€|£)\\b|\\s?[€£])?`, "g");
const SINGLE = new RegExp(`(${SIGN})\\s?${NUM}`, "g");
const PAY = /\b(salary|salaries|pay|compensation|remuneration|base|OTE|gross|per (year|annum|hour|month|day)|p\.?a\.?|annual\w*|hourly|monthly|wage|CTC|package|rate|earn\w*|gehalt|salaire)\b/i;
const NOT_PAY = /\b(deals?|ARR|ACV|MRR|revenue|raised?|funding|series [a-e]|budget|opportunit\w+|quota|contract value|spend|accounts?\b(?! of)|sales cycles?|transactions?|valuation|assets|volume|allowance|stipend|fertility|family planning|HRA|reimburs\w*|vouchers?|lunch|setup|learning|bonus of|referral|tuition|cycles from|ticket|invoice|loans?|grants?|typical sales)\b/i;
const num = (s) => { s = s.replace(/^[.,]+|[.,]+$/g, ""); if (/^\d{1,3}([.,]\d{3})+$/.test(s) || /^\d{1,2}(,\d{2})+,\d{3}$/.test(s)) return Number(s.replace(/[.,]/g, "")); return Number(s.replace(/,/g, "")); };
const YEARLY = { hour: 2080, day: 220, month: 12, year: 1 };
function payOf(text, location) {
  const t = String(text || ""), found = [];
  const consider = (m, sign, a, ak, b, bk, tail) => {
    const s = (sign || tail || "").trim(), end = m.index + m[0].length, near = t.slice(Math.max(0, m.index - 90), end + 60), after = t.slice(end, end + 45), before = t.slice(Math.max(0, m.index - 70), m.index);
    if (!s || /^\s?\+?\s?(m|mm|bn|b|million|billion|millions)\b/i.test(after)) return;
    let lo = num(a), hi = num(b);
    if (bk || ak) { if (ak || lo < 1000) lo *= 1000; if (bk || hi < 1000) hi *= 1000; }
    if (!(lo > 0) || hi < lo) return;
    const inr = s === "₹" || s === "INR", unit = /^[^.\n]{0,22}?(\/\s?h(ou)?r?\b|per hour|an hour|hourly)/i.test(after) || /\bhourly\b/i.test(before) ? "hour" : !(["£", "€", "$"].includes(s) && lo >= 25000) && (/^[^.\n]{0,28}?(\/\s?mo?n?t?h?\b|per month|a month|monthly)/i.test(after) || /\bmonthly\b/i.test(before)) ? "month"
      : /^[^.\n]{0,22}?(\/\s?day|per day|a day|daily)/i.test(after) || /\b(daily|day) rate\b/i.test(before) ? "day" : /^[^.\n]{0,28}?(per (year|annum)|a year|annual|p\.?a\b|yearly)/i.test(after) ? "year" : null;
    const says = PAY.test(before.slice(-70)) || PAY.test(after), sales = NOT_PAY.test(before.slice(-60)) || NOT_PAY.test(after.slice(0, 30));
    if (sales && !/\b(pay|salary|compensation)\b[^.\n]{0,25}$/i.test(before)) return;
    const u = unit || (inr ? "year" : hi < 250 ? "hour" : hi < 12000 ? (says ? "month" : null) : "year");
    if (!u) return;
    const strong = ["$", "£", "€", "USD", "GBP", "EUR"].includes(s);
    if (strong && u === "hour" && hi < 7) return;
    const y = [lo, hi].map((n) => Math.round(n * YEARLY[u]));
    if (!inr && (y[0] < 5000 || y[1] > 1500000)) return;
    if (inr && y[1] < 100000) return;
    if (!says && (u !== "year" || a === b || y[0] < 15000)) return;
    let currency = CUR[s] || (/^[A-Z]{3}$/.test(s) ? s : null);
    if (s === "$") { const code = `${after.slice(0, 12)} ${before.slice(-25)}`.match(/\b(USD|CAD|AUD|SGD|HKD|NZD)\b/)?.[1], c = countriesIn(location); currency = code || (c.length && !c.includes("United States") && c.some((x) => ["Australia", "Singapore", "Canada", "Hong Kong", "New Zealand"].includes(x)) ? null : "USD"); }
    found.push({ at: m.index, says: says + (a !== b), text: `${m[0].trim().replace(/[.,]+$/, "")}${u !== "year" ? ` per ${u}` : ""}`, min: y[0], max: y[1], currency, ...(u !== "year" ? { period: u } : {}), ...(/\bOTE\b|on[- ]target|commission/i.test(near) ? { ote: true } : {}) });
  };
  for (const m of t.matchAll(RANGE)) consider(m, m[1] || m[4], m[2], m[3], m[5], m[6], m[7]);
  if (!found.length) for (const m of t.matchAll(SINGLE)) consider(m, m[1], m[2], m[3], m[2], m[3]);
  if (found.length) { found.sort((a, b) => b.says - a.says || a.at - b.at); const { at, says, ...s } = found[0]; return s; }
  const l = t.match(/(?<![\w.])(\d+(?:\.\d+)?)\s*(?:(?:[-–]|to)\s*(\d+(?:\.\d+)?)\s*)?(?:LPA\b|lakhs?(?: per annum| p\.?a| CTC))/i);
  return l ? { text: l[0].trim(), min: Number(l[1]) * 1e5, max: Number(l[2] || l[1]) * 1e5, currency: "INR" } : null;
}

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const hasWord = (text, w) => new RegExp(`(?<![\\p{L}\\p{N}])${escRe(w.trim())}(?![\\p{L}\\p{N}])`, "iu").test(text);

// remote: true or false when the job board says so, undefined when it doesn't
export function analyze(text, location = "", boostWords = [], home = null, { remote } = {}) {
  text = text || ""; location = location || "";
  const cs = clauses(text), evidence = {}, local = isLocal(location, home);
  const [sponsorship, why, help] = visaOf(cs);
  if (why) evidence.sponsorship = short(why);
  const r = remoteOf(cs, location, home, local, remote);
  let workMode = "unclear";
  if (r) { workMode = r[0]; evidence.remote = short(r[1]); }
  else if (sponsorship === "confirmed" && !local) workMode = "visa_or_relocation";
  else if (local) workMode = "local";

  let languages = languagesOf(cs);
  const written = adLanguage(text);
  if (written && !languages.some((l) => l.split(" or ").includes(written))) languages.push(written);
  if (written) evidence.adLanguage = `The ad is written in ${written}`;
  // languages spoken where you live aren't a barrier
  const own = new Set([...localLanguages(home), ...(home?.languages || [])]); languages = languages.filter((l) => !l.split(" or ").some((x) => own.has(x)));
  if (languages.length) evidence.languages = languages;

  const said = cs.filter((c) => !NOT.test(c)).join("\n");
  return { v: READER, workMode, sponsorship, ...(help ? { help } : {}), languages, years: yearsOf(cs), salary: payOf(text, location), boosts: boostWords.filter((w) => w.trim() && hasWord(said, w)), evidence, local };
}

// A role read by older rules, whose full ad isn't kept: judge again the sentence that was. It's read in full when the ad is seen again.
export function reread(a, location, home) {
  if (!a || a.v >= READER) return a;
  const local = isLocal(location, home), out = { ...a, evidence: { ...a.evidence }, local };
  if (a.sponsorship === "confirmed" && a.evidence?.sponsorship) {
    const [s, why, help] = visaOf(clauses(a.evidence.sponsorship)); out.sponsorship = s;
    if (help) out.help = help;
    if (!why) delete out.evidence.sponsorship;
  }
  if (/^remote/.test(a.workMode || "") || a.workMode === "visa_or_relocation") {
    const r = remoteOf(clauses(a.evidence?.remote), location || "", home, local);
    out.workMode = r ? r[0] : out.sponsorship === "confirmed" && !local ? "visa_or_relocation" : local ? "local" : "unclear";
    if (!r) delete out.evidence.remote;
  }
  if (a.salary?.text) out.salary = payOf(`Pay: ${a.salary.text}`, location || "");
  return out;
}
