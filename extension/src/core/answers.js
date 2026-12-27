// Answers you chose to save from application forms, and when they may be reused.
const MAX = 300, STOP = new Set("a an the of to in on at for and or is are was do does did have has had you your we our us with this that be been will would can could please".split(" "));
// never offered for saving: identity numbers, protected characteristics, and answers that depend on the job's country
const PRIVATE = /social security|\bssn\b|aadhaa?r|\bpan\b|passport|national (id|insurance)|\bid number|driv\w+ licen[cs]e|tax (id|number)|date of birth|birth ?da(te|y)|\bdob\b|\bage\b|how old|password|\bpin\b|bank|iban|account number|credit card|gender|\bsex\b|sexual|pronoun|transgender|\brace\b|ethnic|hispanic|latin[oax]\b|religio|\bcaste\b|veteran|military|disabilit|disabled|medical|health|pregnan|marital|convict|crimin|felony|arrest|sponsor|\bvisa\b|work permit|authori[sz]ed to work|right to work|work authori|citizen|nationality/i;

const plain = (s) => String(s || "").normalize("NFKC").toLowerCase();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const named = (company, flags = "gu") => (company && company.trim().length >= 2 ? new RegExp(`(?<![\\p{L}\\p{N}])${esc(company.trim())}(?![\\p{L}\\p{N}])`, flags) : null);

export function questionKey(q, company) {
  const re = named(company, "giu");
  return plain((re ? String(q || "").replace(re, " {company} ") : String(q || "")).replace(/\((required|optional)\)/gi, " ")).replace(/[^\p{L}\p{N}{}+#]+/gu, " ").replace(/\b(required|optional)$/, "").trim();
}
export const canRemember = (q, a) => questionKey(q).length >= 3 && String(q).length <= 400 && !!String(a ?? "").trim() && String(a).length <= 6000 && !PRIVATE.test(plain(q));

export function rememberAnswers(list, items, { company, now } = {}) {
  let out = [...(list || [])];
  for (const { q, a } of items) {
    if (!canRemember(q, a)) continue;
    const k = questionKey(q, company), re = named(company);
    out = [{ k, q: String(q).replace(/\s+/g, " ").trim(), a: re ? String(a).trim().replace(re, "{company}") : String(a).trim(), at: now }, ...out.filter((x) => x.k !== k)];
  }
  return out.slice(0, MAX);
}

const words = (k) => new Set(k.split(" ").filter((w) => w && !STOP.has(w)));
function close(a, b) {
  const x = words(a), y = words(b), diff = [...x].filter((w) => !y.has(w)).concat([...y].filter((w) => !x.has(w)));
  if (diff.some((w) => /\d/.test(w) || /^(not|no|without|never|non)$/.test(w))) return 0;
  const same = [...x].filter((w) => y.has(w)).length;
  // a word swapped for another ("SQL" for "NoSQL") is a different question; one side merely saying more is close
  if (diff.some((w) => x.has(w)) && diff.some((w) => y.has(w))) return 0;
  return same / (same + diff.length);
}
// sure: fill it as an answer. Otherwise it's a suggestion that needs a look.
export function findAnswer(list, q, { company } = {}) {
  if (!canRemember(q, "x")) return null;
  const k = questionKey(q, company);
  let hit = (list || []).find((x) => x.k === k), sure = !!hit;
  if (!hit) { const best = (list || []).map((x) => [close(x.k, k), x]).sort((a, b) => b[0] - a[0])[0]; if (best?.[0] >= 0.8) hit = best[1]; }
  if (!hit) return null;
  if (hit.a.includes("{company}") && !company) return null;
  return { a: hit.a.replaceAll("{company}", company || ""), sure: sure && !hit.a.includes("{company}") && !k.includes("{company}") && hit.a.length <= 120 };
}
