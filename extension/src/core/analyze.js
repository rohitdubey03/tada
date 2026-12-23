import { isLocal, remoteIncludes, localLanguages } from "./places.js";

// Reads a job description (plus title and location) for visa/relocation, remote scope, languages, years, salary.
const VISA = /visa sponsorship (is )?(available|provided|offered)|relocation (package|support|assistance|bonus|allowance)|relocation to\b|\(relocation|sponsor (your |the )?(visa|work permit)|visa support|blue card|help (you )?(with )?relocat|we (offer|provide|support) (visa|relocation)/i;
const REFUSE = /no (visa )?sponsorship|(not|unable to) (be able to )?(provide|offer|sponsor)[^.]{0,30}(visa|sponsor)|unable to sponsor|right to work in|eligible to work in|without (the need for )?(visa )?sponsorship|does not (provide|offer) (visa )?sponsorship/i;
const REMOTE = /work from anywhere|anywhere in the world|fully remote|remote[- ]first|100% remote|\bremote\b/i;
const LANGS = ["German", "Spanish", "French", "Dutch", "Polish", "Portuguese", "Italian", "Swedish", "Danish", "Thai",
  "Arabic", "Mandarin", "Japanese", "Korean", "Indonesian", "Czech"];
const LANG_RE = new RegExp(`[^.]*\\b(${LANGS.join("|")})\\b[^.]*`, "gi");
const LEVEL = /fluent|fluency|native|proficien|business[- ]level|\bC1\b|\bC2\b|required|must/i;
const NOT_REQ = /not (required|necessary|needed|a must)|nice to have|a plus|bonus|is an advantage/i;
const YEARS = /\b(\d{1,2})\s*(?:\+|plus)?\s*(?:[-–]|to)?\s*(?:\d{1,2})?\s*\+?\s*years/gi;
const CUR = { "£": "GBP", "€": "EUR", "$": "USD", "₹": "INR", USD: "USD", EUR: "EUR", GBP: "GBP", SGD: "SGD", AED: "AED", INR: "INR" };
const SAL = /(£|€|\$|₹|USD|EUR|GBP|SGD|AED|INR)\s?(\d[\d.,]*)\s?([kK])?\s*(?:[-–]|to)\s*(?:£|€|\$|₹)?\s?\d[\d.,]*\s?[kK]?/;
const LPA = /(\d+(?:\.\d+)?)\s*(?:(?:[-–]|to)\s*\d+(?:\.\d+)?\s*)?(?:LPA|lakhs?)/i;

const sentence = (text, m) => {
  if (!m) return undefined;
  const i = m.index ?? text.indexOf(m[0]);
  const start = Math.max(text.lastIndexOf(".", i) + 1, i - 120);
  const endDot = text.indexOf(".", i + m[0].length);
  const end = Math.min(endDot === -1 ? text.length : endDot + 1, i + m[0].length + 120);
  return text.slice(start, end).trim().slice(0, 200);
};

const num = (s) => {
  s = s.replace(/^[.,]+|[.,]+$/g, "");
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) return Number(s.replace(/[.,]/g, ""));
  return Number(s.replace(/,/g, ""));
};

export function analyze(text, location = "", boostWords = [], home = null) {
  text = text || "";
  location = location || "";
  const evidence = {};
  const refuse = text.match(REFUSE);
  const visa = text.match(VISA);
  let sponsorship = "not_mentioned";
  if (refuse) { sponsorship = "refused"; evidence.sponsorship = sentence(text, refuse); }
  else if (visa) { sponsorship = "confirmed"; evidence.sponsorship = sentence(text, visa); }

  let workMode = "unclear";
  const remoteText = text.match(REMOTE);
  const remoteLoc = /remote/i.test(location);
  const local = isLocal(location, home);
  if (sponsorship === "confirmed" && !local) workMode = "visa_or_relocation";
  else if (remoteText || remoteLoc) {
    const scope = `${location} ${remoteText ? sentence(text, remoteText) : ""}`;
    workMode = remoteIncludes(scope, home) || local ? "remote_eligible" : "remote_region";
    evidence.remote = remoteText ? sentence(text, remoteText) : location;
  } else if (local) workMode = "local";

  const languages = [];
  for (const m of text.matchAll(LANG_RE)) {
    const lang = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase();
    if (LEVEL.test(m[0]) && !NOT_REQ.test(m[0]) && !languages.includes(lang)) languages.push(lang);
  }
  // the local language for a job in your own country isn't a barrier
  if (local) { const own = localLanguages(home); for (let i = languages.length - 1; i >= 0; i--) if (own.includes(languages[i])) languages.splice(i, 1); }
  if (languages.length) evidence.languages = languages;

  let years = null;
  for (const m of text.matchAll(YEARS)) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 15) { years = n; break; }
  }

  let salary = null;
  const sm = text.match(SAL);
  if (sm) salary = { text: sm[0].trim(), min: num(sm[2]) * (sm[3] ? 1000 : 1), currency: CUR[sm[1]] };
  else {
    const lm = text.match(LPA);
    if (lm) salary = { text: lm[0].trim(), min: Number(lm[1]) * 100000, currency: "INR" };
  }

  const low = text.toLowerCase();
  const boosts = boostWords.filter((w) => low.includes(w.toLowerCase()));
  return { workMode, sponsorship, languages, years, salary, boosts, evidence, local };
}
