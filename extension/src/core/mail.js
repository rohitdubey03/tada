// Job emails to status changes. Works on the sender, subject and visible text; only a short quote is kept.
import { normCompany, normTitle } from "./filters.js";

const NOISE_FROM = /job-?alerts?|jobs-listings|newsletter|marketing|digest|notifications-noreply@linkedin|messages-noreply@linkedin|@(mail\.)?(indeed|glassdoor|naukri|ziprecruiter|remotive|wellfound)/i;
const NOISE = /\b(\d+\+? new jobs|new jobs? (for|that match|in)|jobs? (you may|you might|for you|alert)|recommended jobs|similar jobs|is hiring|people viewed|ace your|tips (for|to)|how to|webinar|% off|unsubscribe from job alerts)\b/i;
const S = "[^.!?\\n]{0,80}";
const RULES = [
  ["offer", [new RegExp(`\\b(pleased|delighted|happy|excited|thrilled) to (offer you|extend${S}offer)\\b`, "i"), /\b(offer letter|employment offer|offer of employment)\b/i]],
  ["rejected", [new RegExp(`\\b(not|n't|won't|unable to|decided not to) (be )?(mov(e|ing) forward|proceed(ing)?|progress(ing)?|tak(e|ing)${S}(forward|further)|continu(e|ing)|select(ed)?|successful)\\b`, "i"),
    /\b(proceed|move forward|moving forward|progress|continue|go ahead) with (other|another|different) (candidate|applicant)s?\b/i, /\b(pursue|chosen|selected|decided on) (other|another) (candidate|applicant)s?\b/i,
    /\b(position|role|vacancy) (has been|is|was) (now )?(filled|closed|cancelled)\b/i, new RegExp(`\\bunfortunately${S}\\b(your application|at this time|this time|other candidates|not a (match|fit))\\b`, "i"), /\bapplication (was|has been) (unsuccessful|declined|rejected)\b/i]],
  ["assessment", [/\b(online|technical|coding|skills?|take[- ]home) (assessment|test|challenge|exercise|assignment|task)\b/i, /\b(hackerrank|codility|codesignal|testgorilla|hackerearth|coderpad)\b/i, /\bcomplete (the|an|your|this) (assessment|test|challenge|case study)\b/i]],
  ["interview", [/\binterview (invitation|invite|confirmation|confirmed|scheduled|rescheduled|request|with)\b/i, new RegExp(`\\b(invite you|like to invite|invitation)${S}\\b(interview|call|chat|conversation)\\b`, "i"),
    new RegExp(`\\b(schedule|book|arrange|set up)${S}\\b(interview|call|chat|conversation|meeting)\\b`, "i"), /\byour interview\b/i, /\b(share|send|let (me|us) know) your availability\b/i, /\b(phone|recruiter) screen\b/i]],
];
const GOT_IT = /\b(thank(s| you) for (applying|your application|submitting)|(received|submitted) your application|your application (was|has been) (sent|received|submitted)|application received)\b/i;
const CONDITIONAL = /\b(if (you('re| are)|your|we|there|selected|shortlisted|successful)|should (you|your|we)|in case|can't reply to everyone|only (shortlisted|successful))\b/i;
const ABOUT_APP = /\b(your (job )?application|your candidacy|application (update|status)|update (on|from|regarding)|next steps?)\b/i;

export function classify(m) {
  const subject = m.subject || "", text = String(m.text || "").slice(0, 6000);
  if (NOISE_FROM.test(m.email || "") || NOISE.test(subject)) return { kind: null };
  // sentence by sentence, so "if selected, we'll invite you to an interview" isn't an invitation
  const lines = [subject, ...text.split(/(?<=[.!?])\s+|\n+/)].map((s) => s.trim()).filter(Boolean);
  for (const [kind, res] of RULES) for (const l of lines) if (!CONDITIONAL.test(l) && res.some((r) => r.test(l))) return { kind, quote: l.slice(0, 160) };
  const ok = lines.find((l) => GOT_IT.test(l));
  if (ok) return { kind: "applied", quote: ok.slice(0, 160) };
  return ABOUT_APP.test(subject) ? { kind: "unclear", quote: subject.slice(0, 160) } : { kind: null };
}

const words = (s) => ` ${String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
const LEGAL = new Set(["gmbh", "ltd", "limited", "inc", "llc", "plc", "ag", "se", "bv", "nv", "sa", "pvt", "private", "pte", "corp"]);
const IN_PLAY = new Set(["clicked", "shortlisted", "applied", "assessment", "interview", "offer"]);
export function matchMail(m, jobs) {
  const hay = words(`${m.from} ${m.subject}`), domain = String(m.email || "").split("@")[1] || "";
  const root = domain.split(".").slice(0, -1).filter((x) => !["com", "co", "mail", "email", "careers", "jobs", "hr", "talent"].includes(x)).at(-1) || "";
  const hits = jobs.filter((j) => {
    if (!IN_PLAY.has(j.status)) return false;
    const name = words(j.company).trim().split(" ").filter((w) => !LEGAL.has(w)).join(" "), c = normCompany(j.company);
    return name.length >= 2 && (hay.includes(` ${name} `) || (c.length >= 3 && root.replace(/-/g, "") === c));
  });
  if (hits.length < 2) return hits;
  const t = normTitle(`${m.subject} ${m.text || ""}`), named = hits.filter((j) => t.includes(normTitle(j.title)));
  if (named.length === 1) return named;
  const applied = hits.filter((j) => !["clicked", "shortlisted"].includes(j.status));
  return applied.length === 1 ? applied : named.length ? named : applied.length ? applied : hits;
}

const RANK = { clicked: 0, shortlisted: 0, applied: 1, assessment: 2, interview: 3, offer: 4 };
// null = nothing to do · set = sure enough to change · ask = show it and let the user decide
export function decide(m, jobs) {
  const { kind, quote } = classify(m);
  if (!kind) return null;
  const at = Date.parse(m.at) || Date.now();
  const useful = matchMail(m, jobs).filter((j) => {
    const applied = (j.history || []).find((h) => h.status === "applied")?.at;
    if (kind !== "applied" && !(j.status in RANK && RANK[j.status] >= 1)) return false;   // news needs an application
    if (applied && at < Date.parse(applied) - 864e5) return false;
    if (j.statusAt && Date.parse(j.statusAt) > at && RANK[j.status] !== 0) return false;   // changed since that email
    return kind === "rejected" || kind === "unclear" ? true : RANK[kind] > RANK[j.status];
  });
  if (!useful.length) return null;
  const status = kind === "unclear" ? null : kind;
  if (useful.length > 1 || !status || (kind === "rejected" && useful[0].status === "offer")) return { action: "ask", keys: useful.map((j) => j.key), status, quote };
  return { action: "set", key: useful[0].key, status, quote };
}

const un = (s) => String(s || "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, "&").trim();
export function parseAtom(xml) {
  if (!/<feed[\s>]/.test(xml || "")) return null;   // signed out, or no feed for this account
  const g = (s, tag) => un((s.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`)) || [])[1]);
  return xml.split("<entry>").slice(1).map((e) => ({ from: g(e, "name"), email: g(e, "email"), subject: g(e, "title"), text: g(e, "summary"), at: g(e, "issued") }));
}
// the same email seen in the feed and on screen: sender, subject and minute
export const mailId = (m) => `${(m.email || "").toLowerCase()}|${normTitle(m.subject)}|${String(m.at || "").slice(0, 16)}`;
