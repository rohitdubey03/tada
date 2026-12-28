// "More like this": compare roles with job descriptions the user liked, using words only (no AI).
// A fingerprint is the role's skills plus the words and two-word phrases that set its description apart
// from a generic job ad. Seeds are JDs the user pasted or picked, plus roles they shortlisted or applied to.
import { extractSkills } from "./skills.js";
import { normTitle } from "./filters.js";

const STOP = new Set(("a an and are as at be been being but by can could did do does for from had has have he her his how i if in into is it its " +
  "may me might more most must my no not of on or our ours out over own per she should so some such than that the their them then there these they this " +
  "those through to too under up us very was we were what when where which while who whom why will with within without would you your yours also any " +
  "each every other both either etc via across about above after again against all am before below between down during few further here just once only " +
  "same until well").split(" "));
// words that show up in almost every job ad, so they say nothing about what kind of role it is
const GENERIC = new Set(("ability able about accountability ad ads advantage ambitious analyse analyze analyst analysts analytical apply applying " +
  "attention benefit benefits best bonus build building business candidate candidates career careers chance closely collaborate collaborating " +
  "collaboration collaborative colleagues communicate communication communications company competitive complex comprehensive culture current " +
  "customer customers daily day deadline deep degree deliver delivering detail details develop developing development diverse diversity drive " +
  "driven dynamic eager effective effectively employee employees employer employment enjoy ensure environment equal excellent excited exciting " +
  "expect experience experienced expert expertise fast flexible focus focused fun gender global good great grow growing growth happy help " +
  "high highly hire hiring hybrid ideal impact impactful include including independently individual industry innovative insights interested " +
  "join key knowledge leading learn learning level looking love make making manage managing meaningful member mission motivated must need needs " +
  "new nice offer office opportunities opportunity opportunity organisation organization paced passion passionate people perks plus position " +
  "preferred proactive problem problems professional proven provide quality range recruit recruiting related relevant remote responsibilities " +
  "responsibility responsible role roles salary self senior skill skilled skills solid solutions solve solving stakeholder stakeholders " +
  "start strong success successful support supporting team teams thrive time together tools track understanding unique value values want way " +
  "week wide work working world year years fast pace paced cross functional hands right first like part based within using use apply etc " +
  "lead leads leading manager managers years fast-paced well-being " +
  "required requirement requirements investigate reduce tune cut own ensure identify improve create define design partner partners " +
  "deliver drive take bring across deep strong proven excellent good").split(" "));
// broad skills that most analytics roles list; too common to show two roles are alike
const BROAD_SKILLS = new Set(["Stakeholder management", "Dashboards", "KPIs", "Excel", "Storytelling", "Google Sheets", "Jira", "Git"]);

const tokens = (text) => String(text || "").toLowerCase().replace(/[’']/g, "").replace(/[^\p{L}\p{N}&+#-]+/gu, " ").split(" ").map((w) => w.replace(/^-+|-+$/g, "")).filter(Boolean);
const useful = (w, min = 4) => w.length >= min && !STOP.has(w) && !GENERIC.has(w) && !/^\d+$/.test(w);
const stem = (w) => w.replace(/(?<=\w{3})(ies)$/, "y").replace(/(?<=\w{3})s$/, "");

export function topTerms(text, max = 30) {
  // phrases never span punctuation or line breaks
  const tk = [];
  for (const chunk of String(text || "").split(/[.,;:!?()\[\]\n\r•·|]+/)) { tk.push(...tokens(chunk), null); }
  const count = new Map(), first = new Map();
  const bump = (t, wgt, i) => { count.set(t, (count.get(t) || 0) + wgt); if (!first.has(t)) first.set(t, i); };
  for (let i = 0; i < tk.length; i++) {
    const w = tk[i];
    if (!w) continue;
    if (useful(w)) bump(w, 1, i);
    const n = tk[i + 1];
    if (n && useful(w, 3) && useful(n, 3)) bump(`${w} ${n}`, 1.6, i);
  }
  // a single word that only ever appears inside a stronger phrase adds nothing
  for (const [t, c] of count) if (t.includes(" ")) for (const w of t.split(" ")) if (count.has(w) && count.get(w) <= c / 1.6) count.delete(w);
  return [...count].filter(([t, c]) => c >= 1.6 || !t.includes(" ") && c >= 1)
    .sort((a, b) => b[1] - a[1] || first.get(a[0]) - first.get(b[0])).slice(0, max).map(([t]) => t);
}

export function fingerprint(title, desc, extra = []) {
  const text = `${title || ""}\n${desc || ""}`;
  return { title: title || "", skills: extractSkills(text, extra), terms: topTerms(text) };
}

const SENIORITY = new Set(["senior", "sr", "snr", "lead", "principal", "staff", "junior", "jr", "head", "chief", "i", "ii", "iii", "iv", "1", "2", "3", "mid", "level"]);
export function coreTitle(title) {
  const cut = String(title || "").split(/\s[-–—|/]\s|[(,:]/)[0];
  return normTitle(cut).split(" ").filter((w) => !SENIORITY.has(w)).join(" ").trim();
}
const FAMILIES = [
  ["fraud analyst", "risk analyst", "trust and safety analyst", "fraud strategy analyst"],
  ["risk analyst", "credit risk analyst", "fraud analyst", "risk analytics"],
  ["product analyst", "product data analyst", "growth analyst", "product analytics"],
  ["data analyst", "insights analyst", "analytics specialist"],
  ["business intelligence analyst", "bi analyst", "bi developer", "reporting analyst"],
  ["bi analyst", "business intelligence analyst", "reporting analyst"],
  ["analytics engineer", "data analytics engineer", "bi engineer"],
  ["data scientist", "decision scientist", "product data scientist"],
  ["decision scientist", "data scientist", "product data scientist"],
  ["growth analyst", "marketing analyst", "product analyst"],
  ["marketing analyst", "growth analyst", "marketing analytics"],
  ["operations analyst", "business operations analyst", "strategy and operations analyst"],
  ["financial analyst", "finance analyst", "fpa analyst"],
  ["product manager", "product owner"],
  ["software engineer", "software developer"],
];
export function titleVariants(title) {
  const core = coreTitle(title);
  if (!core) return [];
  const words = new Set(core.split(" "));
  const fam = FAMILIES.find((f) => f[0] === core) || FAMILIES.find((f) => f[0].split(" ").every((w) => words.has(w)));
  return [...new Set([core, ...(fam || [])])].slice(0, 5);
}

const stemmed = (t) => t.split(" ").map(stem).join(" ");
// the parts of a fingerprint a comparison needs, worked out once: every role is compared with up to 40 picks
const seen = new WeakMap();
function parts(fp) {
  let p = seen.get(fp);
  if (!p) {
    p = { skills: new Set(fp.skills || []), own: (fp.skills || []).filter((s) => !BROAD_SKILLS.has(s)), top: (fp.terms || []).slice(0, 20).map((t) => [t, stemmed(t)]), terms: new Set((fp.terms || []).map(stemmed)), title: new Set(coreTitle(fp.title).split(" ").filter(Boolean)) };
    seen.set(fp, p);
  }
  return p;
}
// how alike two fingerprints are, 0..1, with the shared skills and phrases as evidence
export function similarity(seed, job) {
  const one = parts(seed), two = parts(job), S = one.own, J = two.skills;
  const sharedSkills = S.filter((s) => J.has(s));
  const skill = S.length >= 2 ? sharedSkills.length / S.length : null;
  const st = one.top, jt = two.terms;
  let wSum = 0, wHit = 0; const sharedTerms = [];
  st.forEach(([t, key], i) => { const w = 1 - i / 40; wSum += w; if (jt.has(key)) { wHit += w; sharedTerms.push(t); } });
  const term = st.length >= 5 && (job.terms || []).length >= 5 ? wHit / wSum : null;
  const a = one.title, b = two.title;
  const inter = [...a].filter((w) => b.has(w)).length, uni = new Set([...a, ...b]).size;
  const title = uni ? inter / uni : 0;
  const weighed = [[skill, 0.35], [term, 0.45], [title, 0.2]].filter(([v]) => v != null);
  const wt = weighed.reduce((s, [, w]) => s + w, 0);
  const score = wt ? weighed.reduce((s, [v, w]) => s + v * w, 0) / wt : 0;
  return { score: Math.round(score * 100) / 100, skills: sharedSkills, skillOf: S.length, terms: sharedTerms };
}

const VERB = { shortlisted: "which you shortlisted", applied: "which you applied to", assessment: "which you applied to", interview: "which you interviewed for", offer: "which got you an offer" };
export function likeSignal(job, seeds, W) {
  const fp = { title: job.title, skills: job.analysis?.skills || [], terms: job.analysis?.terms || [] };
  if (!fp.skills.length && !fp.terms.length) return null;
  let best = null;
  for (const s of seeds || []) {
    if (s.id === `job:${job.key}` || (s.jobKey && s.jobKey === job.key)) continue;
    const sim = similarity(s, fp);
    const explicit = !VERB[s.source];
    const max = explicit ? W.likeSeed : W.likeShortlisted;
    const points = sim.score >= 0.5 ? max : sim.score >= 0.38 ? Math.max(1, Math.round(max * 2 / 3)) : sim.score >= 0.28 && explicit ? 1 : 0;
    if (points && (!best || points > best.points || (points === best.points && sim.score > best.sim.score))) best = { s, sim, points };
  }
  if (!best) return null;
  const { s, sim, points } = best;
  const bits = [];
  if (sim.skills.length) bits.push(`shares ${sim.skills.length} of ${sim.skillOf} skills (${sim.skills.slice(0, 5).join(", ")})`);
  if (sim.terms.length) bits.push(sim.terms.slice(0, 4).map((t) => `“${t}”`).join(", "));
  return { signal: VERB[s.source] ? `like ${s.label}, ${VERB[s.source]}` : s.source === "role" ? `like ${s.label}, which you picked` : `like the JD you added: ${s.label}`, points, evidence: bits.join(" · "), personal: true, like: sim.score };
}

// the JDs the user added, plus (if learning is on) roles they shortlisted or applied to
export function seedsFrom(settings, jobs) {
  const out = [...(settings?.likes || [])];
  if (settings?.learnLikes === false) return out;
  const picked = (jobs || []).filter((j) => VERB[j.status] && ((j.analysis?.terms?.length || 0) >= 5 || (j.analysis?.skills?.length || 0) >= 4))
    .sort((a, b) => (b.statusAt || "").localeCompare(a.statusAt || "")).slice(0, 40);
  for (const j of picked) out.push({ id: `job:${j.key}`, label: `${j.title} · ${j.company}`, title: j.title, skills: j.analysis.skills || [], terms: j.analysis.terms || [], source: j.status });
  return out;
}

const newId = () => (globalThis.crypto?.randomUUID?.() ?? `l${Date.now()}${Math.random().toString(16).slice(2)}`);
export function seedFromJD(text, label = "", extra = []) {
  const t = String(text || "").trim();
  if (t.length < 200) throw new Error("Paste the whole job description, not just the title. tada needs a few sentences to compare.");
  const line = t.split(/\r?\n/).map((l) => l.trim()).find(Boolean) || "";
  const title = line.length <= 80 && !/[.!?]$/.test(line) ? line : "Pasted role";
  const fp = fingerprint(title === "Pasted role" ? "" : title, t, extra);
  return { id: newId(), label: label.trim() || title, title, skills: fp.skills, terms: fp.terms, source: "pasted", at: new Date().toISOString() };
}
export function seedFromJob(job) {
  return { id: newId(), label: `${job.title} · ${job.company}`, title: job.title, skills: job.analysis?.skills || [], terms: job.analysis?.terms || [], source: "role", jobKey: job.key, at: new Date().toISOString() };
}

// a new search profile for this kind of role, copying where and how from an existing profile
export function profileFromSeed(seed, base) {
  const { id, updatedAt, ...rest } = base || {};
  const boost = [];
  for (const t of seed.terms || []) {
    if (boost.length >= 5) break;
    if (!boost.some((b) => b.includes(t) || t.includes(b))) boost.push(t);
  }
  return { ...rest, name: `Like: ${seed.title}`.slice(0, 60), active: true, keywords: titleVariants(seed.title).length ? titleVariants(seed.title) : rest.keywords,
    boostWords: [...new Set([...boost, ...(rest.boostWords || [])])] };
}
