import { DEFAULT_SETTINGS } from "../src/core/defaults.js";
import { db, h, icon, send, ago, toast, seg, hscroll, toggle, themeButton, link, STATUS_TONE, scoreTone, MODE_LABEL, SPONS_LABEL, SOURCE_LABEL } from "./common.js";
import { countriesOf, filterJobs, savedView, SAVED_VIEWS, toCsv, exportRows, fitFor, sortJobs, SORTS, explainRun, runProblems } from "../src/ui/viewmodel.js";
import { extractSkills } from "../src/core/skills.js";
import { followUpDue, isWatched } from "../src/core/personal.js";
import { onDbChange } from "../src/store/db.js";
import { seedFromJob, likeSignal } from "../src/core/likeness.js";
import { monogram } from "../src/core/logos.js";
import { normCompany } from "../src/core/filters.js";
import { payCheck, needsVisa, CHECKED } from "../src/core/visa.js";
import { REGISTERS } from "../src/core/sponsors.js";
import { mainCountry } from "../src/core/places.js";
import { answerMail, undoMail } from "../src/sync/gmail.js";
import { withHistory, autopsy, companyReplyTimes, skillGaps, bestRoute } from "../src/core/insights.js";
import { STATUSES } from "../src/core/defaults.js";
import * as XLSX from "../vendor/xlsx.mjs";
import { startTour } from "./tour.js";
import { needsWelcome } from "../src/core/welcome.js";
import { prepare, currentItem, isReady } from "../src/core/applyqueue.js";
import { undecided, canDecide, snapshot, restore, steady } from "../src/core/triage.js";
import { isFresh, nextVisit, postedAgo, runGroups } from "../src/core/fresh.js";
import { hideClosed, hideOff } from "../src/core/closed.js";
import { loadVisaList, visaRolesFor, filterVisa, visaScope, saveVisaRole, sponsorOf, COUNTRIES, FAMILIES } from "../src/core/visalist.js";
import { getSettings } from "../src/run/orchestrator.js";
import { watchOpens } from "./opens.js";
import { mascot } from "./mascot.js";
const tada = mascot("idle", 38);
let wasRunning = false;

const app = document.getElementById("app");
const state = { tab: "roles", view: "Best matches", filters: savedView("Best matches"), open: new Set() };
let d, applied = [], queue = null, hasDetails = false, mailLog = [], logos = {}, registers = {}, jobs = [], runs = [], profiles = [], lastVisit, byKey = new Map(), status = {}, sheetUrl, resumeSkills = [], settings = {}, setup = {};
state.sort = (() => { try { return localStorage.getItem("jf.sort") || "score"; } catch { return "score"; } })();

// a practice role, shown only during the tour when no real roles have arrived; never saved
let demo = null;
const DEMO = () => ({ demo: true, key: "__demo", profileIds: [], title: "Example role", company: "Example company", location: "Practice only, not a real job", url: "", postedDate: new Date().toISOString().slice(0, 10), score: 9,
  breakdown: [{ signal: "title matches a keyword", points: 3, evidence: "Example role" }, { signal: "visa/relocation support stated", points: 3, evidence: "We sponsor visas and help you move." }, { signal: "remote", points: 3, evidence: "Work from anywhere" }],
  hardFail: [], analysis: { workMode: "remote_eligible", sponsorship: "confirmed" }, firstSeen: new Date().toISOString(), lastSeen: new Date().toISOString(), status: "new", notes: "", listingIds: [] });
// save only what you changed: the rest may have been updated by a run since this page loaded
const saveJob = async (j, ...fields) => { if (!j.demo) await d.updateJob(j.key, (cur) => cur && { ...cur, ...Object.fromEntries(fields.map((f) => [f, j[f]])) }); };

// everything except the roles: small, and read side by side
async function loadRest() {
  const M = (k) => d.getMeta(k), had = Object.keys(REGISTERS).filter((id) => !registers[id]);
  const [pr, ru, ap, st, logo, mail, q, applicant, resume, reviewed, dismissed, local, ...regs] = await Promise.all([d.getProfiles(), d.getRuns(60), d.getApplied(), M("settings"), M("logos"), M("mailLog"), M("applyQueue"), M("applicant"), M("resume"), M("profileReviewed"), M("onboardingDismissed"),
    chrome.storage.local.get("sheetUrl"), ...had.map((id) => d.hasMeta(`register.${id}`))]);
  [profiles, runs, applied, settings, logos, mailLog, queue, hasDetails, sheetUrl] = [pr, ru, ap, st || {}, logo || {}, mail || [], q, !!applicant?.email, local.sheetUrl];
  had.forEach((id, i) => { registers[id] = regs[i]; });
  resumeSkills = resume?.text ? extractSkills(resume.text, settings.extraSkills || []) : [];
  setup = { location: !!settings.home?.country && !settings.home?.guessed, profile: !!reviewed, resume: !!resume?.text, tracker: applied.length > 0,
    watch: (settings.watchlist || []).length > 0, run: runs[0]?.status === "done", dismissed: !!dismissed };
}
async function load() {
  d = await db;
  const [all] = await Promise.all([d.allJobs(), loadRest()]);
  jobs = demo && !all.length ? [demo] : all;
  byKey = new Map(jobs.map((j) => [j.key, j])); rowCache.clear();
}
// re-read only these roles, a few at a time so the page stays responsive
async function mergeJobs(keys) {
  for (let i = 0; i < keys.length; i += 200) {
    const part = keys.slice(i, i + 200), fresh = await d.getJobs(part);
    part.forEach((k, x) => {
      const j = fresh[x], cur = byKey.get(k);
      if (!j) { if (cur) { byKey.delete(k); jobs = jobs.filter((y) => y !== cur); } }
      else if (cur) { for (const f of Object.keys(cur)) if (!(f in j)) delete cur[f]; Object.assign(cur, j); }
      else { byKey.set(k, j); jobs.push(j); }
    });
    if (i + 200 < keys.length) await new Promise((r) => setTimeout(r));
  }
}
// what other parts of tada changed since this page last looked
let news = { jobs: new Set(), rest: false, all: false };
onDbChange((c) => { if (c.all) news.all = true; else if (c.jobs) c.jobs.forEach((k) => news.jobs.add(k)); else news.rest = true; });
let refresh = async () => {};

const drafts = new Map();   // notes typed but not saved yet, so a refresh doesn't wipe them
// "New since last visit" counts from the last time you were here, not from the last reload
async function visit() {
  const v = nextVisit(await d.getMeta("visit"), Date.now(), await d.getMeta("lastVisit"));
  lastVisit = v.since; await d.setMeta("visit", v);
}

async function openRole(j, url) {
  if (j.demo) { toast("This is a practice role. Real ones open the listing."); return; }
  showClicked(j);
  await send({ type: "openRole", key: j.key, url });
}
function showClicked(j) {
  if (j.status !== "new") return;
  j.status = "clicked"; j.statusAt = new Date().toISOString();
  if (state.tab === "roles") renderList();
}
// opened from the right-click menu, or by middle-click or Ctrl+click
async function openedElsewhere(key, tabId) {
  const j = byKey.get(key);
  if (!j || j.demo) return;
  showClicked(j);
  await send({ type: "roleOpened", key, tabId });
}
const byBrowser = (e) => e.ctrlKey || e.metaKey || e.shiftKey;   // the browser opens these itself

const fuDays = () => settings.followUpDays ?? 7;
const LIKED = new Set(["shortlisted", "applied", "assessment", "interview", "offer"]);
// show the change first, then save it: all of it in one step, however many roles
async function setStatus(list, change) {
  const was = new Map(list.map((j) => [j.key, j.status]));
  hold();
  for (const j of list) Object.assign(j, change(j));
  renderList();
  const save = list.filter((j) => !j.demo), pick = ({ status, statusAt, history, appliedAuto }) => ({ status, statusAt, history, appliedAuto }), next = new Map(save.map((j) => [j.key, pick(j)]));
  try { if (save.length) await d.updateJobs([...next.keys()], (cur) => cur && { ...cur, ...next.get(cur.key) }); }
  catch (e) { toast(`Couldn't save that: ${e.message}`, true); await load(); renderList(); return; }
  // roles you shortlist or apply to teach tada what you like
  if (settings.learnLikes !== false && save.some((j) => LIKED.has(was.get(j.key)) !== LIKED.has(j.status))) learnSoon();
}
// rows stay where they are while you go through them; the new order comes with the next view, sort or visit
const hold = () => { state.order ||= (listEl?.list || []).map((j) => j.key); };
// learn from a batch of picks once you pause, not after each one. The work happens outside this page, so it never freezes.
let learnTimer;
function learnSoon(ms = 1500) {
  clearTimeout(learnTimer);
  learnTimer = setTimeout(async () => {
    try { await send({ type: "learn" }); if (!document.activeElement?.matches("textarea,input,select")) await refresh(); } catch (e) { console.warn("learn", e); }
  }, ms);
}

// ---- quick decisions, each with an undo ----
const DONE = { shortlisted: "Shortlisted", skip: "Hidden", applied: "Marked applied" };
let undos = [];
async function decideAll(list, status) {
  const picked = list.filter((j) => j.status !== status);
  if (!picked.length) return;
  const step = picked.map((j) => ({ key: j.key, was: snapshot(j) })), entry = { step, status };
  undos = [...undos, entry].slice(-50);
  const label = DONE[status] || `Set to ${status}`;
  if (!state.review) toast(picked.length > 1 ? `${label} ${picked.length} roles` : `${label}: ${picked[0].title}`, false, { label: "Undo", run: () => undo(entry) });
  await setStatus(picked, (j) => ({ ...withHistory(j, status), appliedAuto: false }));
}
const decideOne = (j, status) => decideAll([j], status);
async function undo(entry = undos.at(-1)) {
  if (!entry || !undos.includes(entry)) return;
  undos = undos.filter((e) => e !== entry);
  document.querySelector(".toast")?.remove();
  const back = new Map(entry.step.map(({ key, was }) => [key, restore(byKey.get(key), was, entry.status)]).filter(([, j]) => j));
  for (const key of back.keys()) if (state.review?.done[key]) { delete state.review.done[key]; state.review.at = Math.max(0, state.review.keys.indexOf(key)); }
  await setStatus([...back.keys()].map((k) => byKey.get(k)), (j) => back.get(j.key));
}
async function followedUp(j) {
  j.followedUpAt = new Date().toISOString();
  toast(`Next reminder in ${fuDays()} days`); renderList();
  await saveJob(j, "followedUpAt");
}
async function moreLikeThis(j) {
  if (j.demo) return;
  const thin = !(j.analysis?.terms?.length >= 5) && !(j.analysis?.skills?.length >= 3);
  if (thin) { toast("tada didn't read this role's description, so there isn't enough to compare. Paste the JD in Settings → Roles like this instead."); return; }
  const likes = settings.likes || [];
  if (likes.some((l) => l.jobKey === j.key)) { toast("Already in your picks"); return; }
  const seed = seedFromJob(j);
  settings = { ...settings, likes: [...likes, seed] };
  await d.setMeta("settings", settings);
  learnSoon(0);
  const n = jobs.filter((x) => likeSignal(x, [seed], settings.weights)).length;
  toast(`${n ? `${n} role${n === 1 ? "" : "s"} you already have look like it.` : "Nothing you already have looks like it yet."} New ones get points on every run. See “Like your picks”.`);
  renderList();
}
async function toggleWatch(j) {
  if (j.demo) { toast("On a real role, this watches the company for you."); state.demoStar = true; return; }
  const list = settings.watchlist || [];
  const on = isWatched(j, list);
  settings = { ...settings, watchlist: on ? list.filter((w) => !isWatched({ company: w }, [j.company])) : [...list, j.company] };
  toast(on ? `${j.company} removed from your watchlist` : `Watching ${j.company}. You'll get a notification when they post a matching role.`);
  renderList();
  await d.setMeta("settings", settings);
  learnSoon(0);
}

function statusPill(j) {
  const sel = h("select.pill" + (STATUS_TONE[j.status] ? "." + STATUS_TONE[j.status] : ""), { "aria-label": "Status", onclick: (e) => e.stopPropagation(),
    onchange: (e) => { e.target.blur(); decideOne(j, e.target.value); } },
    ...STATUSES.map((s) => h("option", { value: s, selected: s === j.status }, s)));
  return sel;
}

// one tag that sums up the visa check: who the employer is and what the job pays
const VISA_CHIP = { likely: [".mint", "visa looks possible"], sponsor: [".mint", "visa sponsor"], pay: [".mint", "visa pay ok"], low: [".amber", "pay under visa limit"], refused: null };
const visaLine = (j) => (j.breakdown || []).find((b) => b.visa || b.source === "register");
function visaChip(j) {
  const b = visaLine(j), c = b && (b.visa ? VISA_CHIP[b.visa] : VISA_CHIP.sponsor);
  return c ? h("span.chip" + c[0], { title: b.evidence }, c[1]) : "";
}
const visaHelp = (j) => (j.analysis.help === "relocation" ? "Offers relocation help. It doesn't mention a visa, so ask." : "Mentions visa or relocation help.");
function visaBlock(j) {
  const country = j.visaCountry || mainCountry(j.location), mode = j.analysis?.workMode;
  if (!needsVisa(settings.home?.country, country) || mode === "remote_eligible" || mode === "remote_region") return "";
  const id = Object.keys(REGISTERS).find((k) => REGISTERS[k].country === country), pay = payCheck(j, { home: settings.home, age: settings.visaAge });
  if (!id && !pay) return "";
  const b = visaLine(j), listed = b && (b.register || (b.source === "register" && b.evidence)), said = j.analysis?.sponsorship;
  const row = (tone, label, text) => h("div.vrow", h("span.vdot" + tone), h("span.lbl", label), h("span.sub", text));
  return h("div.visa", h("div.lbl", `Can you get a visa for this? · ${country}`),
    country === "Germany" ? row("", "Employer", "Germany has no sponsor list. Any employer there can hire from abroad.")
      : listed ? row(".ok", "Employer", listed) : row("", "Employer", registers[id] ? "Not matched on the official sponsor list. It may be listed under another name." : "Sponsor list not downloaded yet."),
    said === "refused" ? row(".bad", "This ad", "Won't sponsor, or says you must already have the right to work there.") : said === "confirmed" ? row(".ok", "This ad", visaHelp(j)) : row("", "This ad", "Doesn't mention sponsorship."),
    pay ? row({ clears: ".ok", below: country === "Germany" ? ".warn" : ".bad", partly: ".warn", reduced: ".warn" }[pay.verdict] || "", "Pay", pay.text) : "",
    ...(pay?.notes || []).map((t) => row(".warn", "Know this", t)),
    pay ? h("div.sub.faint", `${pay.year} limits, checked ${CHECKED}${pay.stale ? "; newer ones may apply" : ""}. Guidance, not legal advice. `, link(pay.source, "Official page")) : "");
}

const whyList = (j) => h("div.why", ...(j.breakdown || []).map((b) => h("div.row", { style: "align-items:flex-start" },
        h("span.pt" + (b.points > 0 ? ".ok" : b.points < 0 ? ".bad" : ".faint"), (b.points > 0 ? "+" : "") + b.points),
        h("div.grow", h("div", { style: "font-size:13px" }, b.signal, b.source === "register" ? h("span.chip.mint", { style: "margin-left:.375rem;height:1.125rem", title: "From an official visa-sponsor register. It shows the company has sponsored or may sponsor visas, not that this role will." }, "official register")
          : b.personal ? h("span.chip.amber", { style: "margin-left:.375rem;height:1.125rem", title: "From your watchlist or past applications" }, "yours") : ""), b.evidence ? h("div.quote", b.evidence) : ""))));
function detail(j) {
  const a = j.analysis || {};
  const notes = h("textarea.input", { rows: 3, value: drafts.get(j.key) ?? j.notes ?? "", oninput: (e) => drafts.set(j.key, e.target.value), placeholder: "Notes. These sync to the Google Sheet." });
  return h("div.detail",
    h("div.col",
      h("div.lbl", "Why it scored ", h("span.mono", String(j.score))),
      whyList(j),
      j.hardFail?.length ? h("div.banner.err", "Flagged: " + j.hardFail.join(", ")) : ""),
    h("div.col",
      h("div.row", { style: "flex-wrap:wrap" }, h("span.sub", "Status"), h("div", { style: "width:8rem" }, statusPill(j)), h("div.grow"),
        h("button.ghost.star" + (isWatched(j, settings.watchlist) ? ".on" : ""), { title: `Get a notification when ${j.company} posts a matching role`, onclick: () => toggleWatch(j) }, icon("star", 14), isWatched(j, settings.watchlist) ? "Watching this company" : "Watch this company")),
      j.closedAt ? h("div.banner.err", `This role was taken down (noticed ${ago(j.closedAt)}).${["applied", "assessment", "interview"].includes(j.status) ? " That's common once a company has enough applicants, and doesn't mean you're out." : ""}`) : "",
      followUpDue(j, Date.now(), fuDays()) != null ? h("div.banner.warn", { style: "display:flex;align-items:center;gap:.5rem" }, icon("bell", 14),
        h("span.grow", `Applied ${followUpDue(j, Date.now(), fuDays())} days ago with no update. A short follow-up to the recruiter often gets a reply.`),
        h("button.ghost", { onclick: () => followedUp(j) }, "Followed up")) : "",
      fitBlock(j),
      h("div.row", { style: "flex-wrap:wrap" },
        h("span.chip" + (a.sponsorship === "confirmed" ? ".mint" : a.sponsorship === "refused" ? ".ember" : ".faint"), SPONS_LABEL[a.sponsorship] || "Sponsorship unknown"),
        a.years != null ? h("span.chip.faint", `${a.years}+ years`) : "",
        (a.languages || []).length ? h("span.chip.amber", a.languages.join(", ")) : ""),
      ...mailLog.filter((e) => e.key === j.key && !e.pending && !e.undone && !e.ignored).slice(0, 2).map((e) => h("div.banner", { style: "display:flex;gap:.5rem;align-items:center" }, h("span.grow", `${NEWS[e.status]}, from Gmail ${ago(e.at)}: “${e.quote}”`),
        j.status === e.status ? h("button.ghost", { onclick: async () => { await undoMail(d, e.id); await load(); renderList(); toast(`Back to ${e.prev}`); } }, "Undo") : "")),
      a.evidence?.sponsorship ? h("div.quote", a.evidence.sponsorship) : "",
      visaBlock(j),
      h("div.lbl", { style: "margin-top:.25rem" }, "Listed on"),
      h("div.row", { style: "flex-wrap:wrap" }, ...(j.listingIds || []).map((id) => h("button.ghost", { onclick: () => d.getListing(id).then((l) => openRole(j, l?.url || j.url)) },
        SOURCE_LABEL[id.split(":")[0]] || id.split(":")[0], icon("ext")))),
      notes,
      h("div.row", h("span.sub.grow", `First seen ${ago(j.firstSeen)} · last seen ${ago(j.lastSeen)}${j.appliedAuto ? " · marked applied automatically" : ""}`),
        h("button.ghost", { title: "Find roles like this one: tada compares skills and key phrases", onclick: () => moreLikeThis(j) }, icon("plus"), "More like this"),
        h("button.ghost", { onclick: async () => { j.notes = notes.value; j.notesAt = new Date().toISOString(); drafts.delete(j.key); await saveJob(j, "notes", "notesAt"); toast("Notes saved"); } }, "Save notes"))));
}

// the company's logo when a job source gave one, a coloured monogram otherwise (and if the image fails)
function companyLogo(company) {
  const m = monogram(company);
  const box = h("span.logo", { style: `--h:${m.hue}`, "aria-hidden": "true" }, h("span.mono-l", m.text));
  const url = logos[normCompany(company)];
  if (url) {
    const img = h("img", { src: url, alt: "", loading: "lazy", decoding: "async", referrerpolicy: "no-referrer" });
    img.onload = () => box.classList.add("has-img");
    img.onerror = () => { img.remove(); logos[normCompany(company)] = null; };
    box.append(img);
  }
  return box;
}

const fitTone = (p) => (p >= 70 ? ".mint" : p >= 45 ? ".amber" : ".faint");
function fitChip(j) {
  const f = fitFor(j, resumeSkills);
  return f ? h("span.chip.hide-sm" + fitTone(f.pct), { title: `Your resume has ${f.have.length} of the ${f.have.length + f.missing.length} skills this role mentions` }, `${f.pct}% fit`) : h("span.hide-sm");
}

function fitBlock(j) {
  const skills = j.analysis?.skills;
  if (!skills?.length) return "";
  const f = fitFor(j, resumeSkills);
  if (!resumeSkills.length) return h("div.sub", "Skills it asks for: ", skills.join(", "), ". ", h("a.link", { href: "settings.html#resume" }, "Add your resume"), " to see how well you fit.");
  if (!f) return h("div.sub", "Skills it asks for: ", skills.join(", "));
  return h("div.col", { style: "gap:.375rem" },
    h("div.lbl", "Resume fit ", h("span.mono" + ({ ".mint": ".ok", ".amber": ".warn", ".faint": ".muted" })[fitTone(f.pct)], `${f.pct}%`)),
    h("div.row", { style: "flex-wrap:wrap;gap:.375rem" }, ...f.have.map((x) => h("span.chip.mint", x)), ...f.missing.map((x) => h("span.chip.faint", { title: "Not found on your resume" }, "+ " + x))),
    f.missing.length ? h("div.sub", "Grey ones aren't on your resume. Add them if you have them.") : "");
}

const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "the listing"; } };
function roleRow(j) {
  const isOpen = state.open.has(j.key);
  const row = h("div.role" + (isOpen ? ".open" : "") + (j.status !== "new" ? ".seen" : "") + (j.closedAt ? ".closed" : ""), { "data-key": j.key, onclick: () => { isOpen ? state.open.delete(j.key) : state.open.add(j.key); renderList(); } },
    h("span.score." + scoreTone(j.score), String(j.score)),
    h("div.who", companyLogo(j.company), h("div", { style: "min-width:0" },
      h("div.row", isFresh(j, runs) ? h("span.fresh", { title: "Found by the latest run, not opened yet" }) : "", h("a.t.trunc", { href: j.url, "data-open": j.key, title: /linkedin\.com$/.test(hostOf(j.url)) && j.apply !== "easy" && settings.skipLinkedin !== false ? "Opens the employer's page, by way of LinkedIn (marks it opened)" : `Opens ${hostOf(j.url)} (marks it opened)`, onclick: (e) => { e.stopPropagation(); if (byBrowser(e)) return; e.preventDefault(); openRole(j); } }, j.title),
        j.closedAt ? h("span.chip.ember", { title: `No longer listed. tada noticed ${ago(j.closedAt)}.` }, "closed") : "",
        j.hardFail?.length ? h("span.chip.ember", "flagged") : "",
        j.status === "clicked" ? h("span.chip.faint", { title: "You've opened this one" }, "opened") : "",
        isWatched(j, settings.watchlist) ? h("span.chip.amber", { title: "On your watchlist" }, icon("star", 11), "watching") : "",
        visaChip(j),
        j.apply === "easy" && /linkedin\.com/.test(j.url || "") ? h("span.chip.faint", { title: "You apply on LinkedIn itself" }, "Easy Apply") : "",
        followUpDue(j, Date.now(), fuDays()) != null ? h("span.chip.amber", { title: "Applied a while ago with no update" }, icon("bell", 11), `follow up · ${followUpDue(j, Date.now(), fuDays())}d`) : ""),
      h("div.sub.trunc", [j.company, j.location, state.sort === "found" ? `found ${ago(j.firstSeen)}` : "", postedAgo(j.postedDate)].filter(Boolean).join(" · ")))),
    fitChip(j),
    h("span.chip.faint.hide-sm", MODE_LABEL[j.analysis?.workMode] || ""),
    h("span.mono.muted.hide-sm", j.analysis?.salary?.text || ""),
    undecided(j) ? h("button.ghost.pickit", { title: "Shortlist (s)", onclick: (e) => { e.stopPropagation(); decideOne(j, "shortlisted"); } }, icon("mark", 13), "Shortlist") : statusPill(j),
    undecided(j) || j.status === "shortlisted" ? h("button.icon-btn.pass", { title: "Not for me: hides it (x)", "aria-label": "Not for me", onclick: (e) => { e.stopPropagation(); decideOne(j, "skip"); } }, icon("x", 15)) : h("span"),
    icon("chev"));
  return isOpen ? [row, detail(j)] : [row];
}
// rows already drawn are kept and only redrawn when something they show has changed
const rowCache = new Map();
let rowsFor = "";
function rowNodes(j) {
  const b = visaLine(j), open = state.open.has(j.key);
  const sig = [open, j.status, j.score, j.title, j.company, j.location, j.url, j.closedAt, j.postedDate, j.statusAt, j.followedUpAt, j.apply, j.hardFail?.length, b?.visa, b?.source, b?.evidence, j.analysis?.workMode, j.analysis?.salary?.text, logos[normCompany(j.company)], state.sort === "found" ? ago(j.firstSeen) : "",
    // the details show more, so they follow more; otherwise they stay put, along with anything you're typing there
    open ? JSON.stringify([j.breakdown, j.notes, j.hardFail, j.listingIds, j.appliedAuto, mailLog.filter((e) => e.key === j.key)]) : ""].join("|");
  const old = rowCache.get(j.key);
  if (old && old.sig === sig) return old.nodes;
  const nodes = roleRow(j);
  rowCache.set(j.key, { sig, nodes });
  return nodes;
}
// put these nodes in this order, touching only what's different
function place(parent, nodes) {
  const want = new Set(nodes);
  for (const n of [...parent.childNodes]) if (!want.has(n)) n.remove();
  let at = parent.firstChild;
  for (const n of nodes) { if (n === at) at = at.nextSibling; else parent.insertBefore(n, at); }
}
// long lists are drawn as you scroll
const STEP = 60;
let shown = STEP;
const more = h("div.more", { "aria-hidden": "true" });
new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting) && listEl?.list?.length > shown) { shown += STEP; renderList(); } }, { rootMargin: "1500px" }).observe(more);
function setFocus(key, scroll = true) {
  state.focus = key;
  const i = (listEl?.list || []).findIndex((j) => j.key === key);
  if (i >= shown) { shown = i + STEP; renderList(); }
  listEl?.querySelector(".role.focus")?.classList.remove("focus");
  const row = rowCache.get(key)?.nodes[0];
  row?.classList.add("focus");
  if (scroll) row?.scrollIntoView({ block: "nearest" });
}

// "today, 12:00 PM", "yesterday, 8:00 PM", "20 Dec, 8:00 PM"
const when = (iso, dayOnly) => {
  const t = new Date(iso), n = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5);
  return [n === 0 ? "today" : n === 1 ? "yesterday" : t.toLocaleDateString([], { day: "numeric", month: "short" }), dayOnly ? "" : t.toLocaleTimeString([], { timeStyle: "short" })].filter(Boolean).join(", ");
};
let listEl, countEl, actEl;
function renderList() {
  if (state.review) { drawReview(); return; }
  const list = steady(sortJobs(filterJobs(jobs, { ...state.filters, lastVisit, runs, resumeSkills, followUpDays: fuDays(), now: Date.now(), watchlist: settings.watchlist || [] }), state.sort, resumeSkills), ["score", "fit"].includes(state.sort) ? state.order : null);
  const wait = list.filter(undecided);
  const shut = state.filters.closed || state.filters.showHidden ? 0 : jobs.filter(hideClosed).length;
  const off = state.filters.offTarget || state.filters.showHidden ? 0 : jobs.filter((j) => hideOff(j) && !hideClosed(j)).length;
  countEl.replaceChildren(`${list.length} of ${jobs.length} roles`, ...(wait.length > 1 && wait.length <= 30 ? [" · ", h("button.link", { title: "Everything shown here that you haven't decided on", onclick: () => decideAll(wait, "shortlisted") }, `Shortlist all ${wait.length}`)] : []), ...(off ? [" · ", h("button.link", { title: "Saved earlier, but they don't fit your keywords or locations any more", onclick: () => { state.view = null; state.filters = { offTarget: true, showFlagged: true }; render(); } }, `${off} outside your search, hidden`)] : []), ...(shut ? [" · ", h("button.link", { onclick: () => { state.view = null; state.filters = { closed: true, showFlagged: true, showHidden: true }; render(); } }, `${shut} closed, hidden`)] : []));
  // things every row depends on: when one changes, all rows are drawn again
  const all = [state.sort === "found", new Date().toDateString(), runs[0]?.id, runs[0]?.status, runs[0]?.finishedAt, fuDays(), settings.skipLinkedin, (settings.watchlist || []).join(), resumeSkills.join()].join("|");
  if (all !== rowsFor) { rowCache.clear(); rowsFor = all; }
  const nodes = [];
  if (!list.length) nodes.push(h("div.empty", mascot(jobs.length ? "idle" : wasRunning ? "searching" : "sleepy", 84), h("div.lbl", state.filters.latestRun && runs[0] ? (runs[0].status === "running" ? "Nothing new from this run yet" : "The latest run found nothing new that fits") : jobs.length ? "Nothing matches these filters" : "No roles yet"),
        h("div.sub", state.filters.latestRun && runs[0] ? `It started ${when(runs[0].startedAt)}. Older roles are under the other views.` : jobs.length ? "Try Everything, or lower the minimum score." : wasRunning ? "Searching. Roles appear here as they’re found." : settings.schedule?.paused ? "Click Run to search." : `Click Run, or wait for the next run (${(settings.schedule?.times || DEFAULT_SETTINGS.schedule.times).join(", ")}).`)));
  else if (state.sort === "found") {
    let n = 0;
    for (const g of runGroups(list, runs)) {
      if (n >= shown) break;
      nodes.push(h("div.run-head", h("span.lbl", g.latest ? (g.run.status === "running" ? "This run" : "Latest run") : g.run ? "Earlier run" : "Found earlier"), h("span.sub.grow", when(g.at, !g.run)), h("span.sub", `${g.jobs.length} role${g.jobs.length === 1 ? "" : "s"}`)));
      for (const j of g.jobs.slice(0, shown - n)) nodes.push(...rowNodes(j));
      n += g.jobs.length;
    }
  } else for (const j of list.slice(0, shown)) nodes.push(...rowNodes(j));
  if (list.length > shown) nodes.push(more);
  place(listEl, nodes);
  listEl.list = list;
  if (state.focus) setFocus(state.focus, false);
  actEl?.replaceChildren(...(wait.length ? [h("button.rec", { title: "One role at a time: arrow keys to shortlist or pass", onclick: startReview }, `Review ${wait.length}`)] : []));
  dock();
}

// ---- your shortlist, always one click away from applying ----
const readyCount = () => jobs.filter((j) => !j.demo && isReady(j)).length;
let dockWas = "";
function dock() {
  const n = state.tab === "roles" && !state.review && !state.picking && !currentItem(queue) ? readyCount() : 0;
  const sig = n ? `${n}${state.view === "Shortlisted"}` : "";
  if (sig === dockWas) return;
  dockWas = sig;
  document.querySelector(".dock")?.remove();
  document.body.classList.toggle("docked", n > 0);
  if (!n) return;
  document.body.append(h("div.dock", icon("mark", 15), h("span.lbl", `${n} shortlisted`),
    state.view === "Shortlisted" ? "" : h("button.ghost", { onclick: () => { state.view = "Shortlisted"; state.filters = savedView("Shortlisted"); render(); scrollTo(0, 0); } }, "View"),
    h("button.rec", { title: "Opens them one by one with the form filled", onclick: openPicker }, "Apply")));
}
const openPicker = () => { state.review = null; state.picking = true; render(); scrollTo(0, 0); };

// ---- review: one role at a time, shortlist or pass, on to the next ----
function startReview() {
  const keys = (listEl.list || []).filter(undecided).map((j) => j.key);
  if (!keys.length) return;
  state.review = { keys, at: 0, done: {} };
  render(); scrollTo(0, 0);
}
function endReview() { state.review = null; state.order = null; render(); }
const reviewing = () => { const v = state.review; return v && byKey.get(v.keys[v.at]); };
async function reviewPick(status) {
  const v = state.review, j = reviewing();
  if (!j) return;
  v.done[j.key] = status || "later"; v.at++;
  // roles that closed or were decided elsewhere in the meantime
  while (v.at < v.keys.length && !undecided(byKey.get(v.keys[v.at]))) v.at++;
  if (status) await decideOne(j, status); else renderList();
}
function reviewBack() {
  const v = state.review, last = v.keys[v.at - 1];
  if (!last) return;
  if (v.done[last] === "later" || !undos.at(-1)?.step.some((x) => x.key === last)) { delete v.done[last]; v.at--; renderList(); } else undo();
}
let reviewEl;
function drawReview() {
  if (!reviewEl) return;
  const v = state.review, j = reviewing(), n = (s) => Object.values(v.done).filter((x) => x === s).length, ready = readyCount();
  dock();
  const top = h("div.rv-top", h("div.bar.grow", h("i", { style: `width:${Math.round((v.at / v.keys.length) * 100)}%` })), h("span.mono.muted", `${Math.min(v.at + 1, v.keys.length)}/${v.keys.length}`), h("button.ghost", { onclick: endReview }, "Back to the list"));
  if (!j) {
    reviewEl.replaceChildren(top, h("div.empty", mascot("happy", 84), h("div.h-sec", "That's all of them"), h("div.sub", [`${n("shortlisted")} shortlisted`, `${n("skip")} passed`, n("later") ? `${n("later")} left for later` : ""].filter(Boolean).join(" · ")),
      h("div.row", { style: "margin-top:.5rem" }, ready ? h("button.rec", { onclick: openPicker }, `Apply to ${ready} shortlisted`) : "", h("button.ghost", { onclick: endReview }, "Back to the list"))));
    return;
  }
  const a = j.analysis || {}, fit = fitFor(j, resumeSkills);
  const facts = [[MODE_LABEL[a.workMode], a.workMode === "remote_eligible" || a.workMode === "visa_or_relocation" ? ".mint" : ".faint"], [a.salary?.text, ".faint"], [a.years != null ? `${a.years}+ years` : "", ".faint"], [(a.languages || []).join(", "), ".amber"], [fit ? `${fit.pct}% fit` : "", fit ? fitTone(fit.pct) : ""], [a.sponsorship === "refused" ? SPONS_LABEL.refused : "", ".ember"], [j.apply === "easy" ? "Easy Apply" : "", ".faint"], [j.hardFail?.length ? `Flagged: ${j.hardFail.join(", ")}` : "", ".ember"]].filter(([t]) => t);
  const act = (cls, key, text, run, ic) => h("button.rv-btn" + cls, { onclick: run }, ic ? icon(ic, 16) : "", text, h("span.kbd", key));
  reviewEl.replaceChildren(top, h("div.rv", { "data-key": j.key },
    h("div.who", h("span.score." + scoreTone(j.score), String(j.score)), companyLogo(j.company), h("div", { style: "min-width:0" }, h("div.h-sec", j.title), h("div.sub", [j.company, j.location, postedAgo(j.postedDate)].filter(Boolean).join(" · ")))),
    h("div.row", { style: "flex-wrap:wrap;gap:.375rem" }, ...facts.map(([t, tone]) => h("span.chip" + tone, t)), visaChip(j)),
    h("div.rv-cols", h("div.col", h("div.lbl", "Why it's here"), whyList(j)), h("div.col", fitBlock(j), visaBlock(j)))),
    h("div.rv-acts", act("", "←", "Not for me", () => reviewPick("skip"), "x"), act("", "↓", "Later", () => reviewPick(null)), act("", "O", "Read the ad", () => openRole(j), "ext"), act(".yes", "→", "Shortlist", () => reviewPick("shortlisted"), "mark")),
    h("div.keys", h("button.link", { disabled: !v.at, onclick: reviewBack }, "Go back one (Z)")));
}

// ---- apply queue: pick from your shortlist, then one form after another ----
const picks = new Map();   // roles you ticked or unticked, by key
const plan = () => prepare(jobs.filter((j) => !j.demo), applied, { now: Date.now(), limit: settings.applyLimit ?? 15 });
function queueCard() {
  const now = currentItem(queue);
  const top = (title, sub, ...btns) => h("div.console-top", { style: "padding:.875rem 1rem;flex-wrap:wrap" }, h("div.grow", h("div.lbl", title), h("div.sub", sub)), ...btns);
  if (now) return h("section.console.in", top(`Applying ${queue.pos + 1} of ${queue.items.length}`, `${now.title} · ${now.company}`,
    h("button.rec", { onclick: () => send({ type: "queueOpen" }) }, "Open the form"),
    h("button.ghost", { onclick: async () => { await send({ type: "queueNext", key: now.key, result: "applied" }); await load(); render(); } }, "I applied, next"),
    h("button.ghost", { onclick: async () => { await send({ type: "queueNext", key: now.key, result: "skipped" }); await load(); render(); } }, "Skip"),
    h("button.ghost", { onclick: async () => { await send({ type: "queueStop" }); await load(); render(); } }, "Stop")));
  if (queue && ["done", "stopped"].includes(queue.status) && !queue.seen && !state.picking) {
    const n = (s) => queue.items.filter((i) => i.state === s).length, gone = n("gone");
    return h("section.console.in", top(queue.status === "done" ? "Queue finished" : "Queue stopped", [`${n("applied")} applied`, n("skipped") ? `${n("skipped")} skipped, still shortlisted` : "", gone ? `${gone} closed or already applied to` : "", n("waiting") ? `${n("waiting")} not reached` : ""].filter(Boolean).join(" · "),
      h("button.ghost", { onclick: async () => { await d.setMeta("applyQueue", { ...queue, seen: true }); await load(); render(); } }, "Close")));
  }
  if (!state.picking) return "";
  const { rows, today, left } = plan(), on = (r) => r.via !== "easy" && (picks.get(r.job.key) ?? r.on), chosen = rows.filter(on), over = chosen.length > left;
  const start = async () => { state.picking = false; const r = await send({ type: "queueStart", keys: chosen.map((r) => r.job.key) }); if (!r?.ok) toast("Nothing left to apply to."); picks.clear(); await load(); render(); };
  return h("section.console.in", top("Apply to your shortlist", "Each form opens filled, with your resume. You check it and press Submit, then the next one opens.",
    h("button.ghost", { onclick: () => { state.picking = false; picks.clear(); render(); } }, "Cancel"), h("button.rec", { disabled: !chosen.length || over || !hasDetails, onclick: start }, `Start with ${chosen.length}`)),
    !hasDetails ? h("div.console-row.sub", { style: "padding:.625rem 1rem" }, "Add your details first, so tada has something to fill in. ", h("a.link", { href: "settings.html#applicant" }, "Applicant details")) : "",
    over || left !== Infinity && today ? h("div.console-row.sub" + (over ? ".warn" : ""), { style: "padding:.625rem 1rem" }, `You applied to ${today} role${today === 1 ? "" : "s"} today. Your daily limit leaves room for ${left}. `, h("a.link", { href: "settings.html#answers" }, "Change the limit")) : "",
    ...rows.map((r) => h("label.console-row", { style: "display:flex;gap:.75rem;align-items:center;padding:.5rem 1rem;cursor:" + (r.via === "easy" ? "default" : "pointer") },
      h("input", { type: "checkbox", checked: on(r), disabled: r.via === "easy", onchange: (e) => { picks.set(r.job.key, e.target.checked); render(); } }), h("span.score." + scoreTone(r.job.score), String(r.job.score)),
      h("div.grow", { style: "min-width:0" }, h("div.lbl.trunc", r.job.title), h("div.sub.trunc", [r.job.company, r.job.location].filter(Boolean).join(" · "))),
      r.via === "easy" ? h("button.ghost", { onclick: (e) => { e.preventDefault(); openRole(r.job); } }, "Open") : "", h("span.sub", { style: "max-width:18rem" }, r.note))));
}

// emails tada matched to an application but couldn't read with confidence
const NEWS = { applied: "Application received", assessment: "Assessment", interview: "Interview", offer: "Offer", rejected: "Rejected" };
function mailCard() {
  const ask = mailLog.filter((e) => e.pending).map((e) => ({ ...e, roles: e.keys.map((k) => jobs.find((j) => j.key === k)).filter(Boolean) })).filter((e) => e.roles.length);
  if (!ask.length) return "";
  const act = async (e, key, status) => { await answerMail(d, e.id, key, status); await load(); toast(status ? "Updated" : "Ignored"); render(); if (status) learnSoon(0); };
  return h("section.console.in", h("div.console-top", { style: "padding:.875rem 1rem" }, h("div.grow", h("div.lbl", `${ask.length} email${ask.length > 1 ? "s" : ""} to check`), h("div.sub", "Replies from Gmail that tada wasn't sure about."))),
    ...ask.slice(0, 5).map((e) => {
      const role = h("select.input.sm", { "aria-label": "Role" }, ...e.roles.map((j) => h("option", { value: j.key }, `${j.title} · ${j.company}`)));
      const st = h("select.input.sm", { "aria-label": "What it says" }, e.status ? "" : h("option", { value: "" }, "What does it say?"), ...Object.entries(NEWS).map(([v, t]) => h("option", { value: v, selected: v === e.status }, t)));
      return h("div.console-row", { style: "flex-wrap:wrap;gap:.5rem;padding:.625rem 1rem" }, h("div.grow", { style: "flex-basis:16rem" }, h("div.lbl.trunc", e.from), h("div.sub", `“${e.quote}” · ${ago(e.at)}`)),
        e.roles.length > 1 ? role : h("span.sub", e.roles[0].title), st, h("button.rec", { onclick: () => (st.value ? act(e, role.value || e.roles[0].key, st.value) : toast("Pick what the email says first.")) }, "Update"), h("button.ghost", { onclick: () => act(e, null, null) }, "Ignore"));
    }));
}

function filters() {
  const f = state.filters;
  const upd = (k) => (e) => { f[k] = e.target.value || undefined; state.view = null; render(); };
  const opt = (v, t, cur) => h("option", { value: v, selected: cur === v }, t);
  const places = countriesOf(filterJobs(jobs, { ...f, country: undefined, text: "", lastVisit, runs, resumeSkills, followUpDays: fuDays(), now: Date.now(), watchlist: settings.watchlist || [] }));
  if (f.country && !places.some(([c]) => c === f.country)) places.push([f.country, 0]);
  return h("div.toolbar",
    h("label.search", icon("search"), h("input.input", { placeholder: "Search title, company, notes", value: f.text || "", oninput: (e) => { f.text = e.target.value; shown = STEP; renderList(); } })),
    profiles.length > 1 ? h("select.input.sm", { onchange: upd("profile") }, opt("", "All profiles", f.profile || ""), ...profiles.map((p) => opt(p.id, p.name, f.profile))) : "",
    h("select.input.sm", { onchange: upd("status") }, opt("", "Any status", f.status || ""), ...STATUSES.map((s) => opt(s, s[0].toUpperCase() + s.slice(1), f.status))),
    h("select.input.sm", { "aria-label": "Country", onchange: upd("country") }, opt("", "Any country", f.country || ""), ...places.map(([c, n]) => opt(c, `${c === "none" ? "Other or not stated" : c} (${n})`, f.country))),
    h("select.input.sm", { onchange: upd("workMode") }, opt("", "Any work mode", f.workMode || ""), ...Object.entries(MODE_LABEL).map(([k, v]) => opt(k, v, f.workMode))),
    h("select.input.sm", { onchange: upd("sponsorship") }, opt("", "Any sponsorship", f.sponsorship || ""), ...Object.entries(SPONS_LABEL).map(([k, v]) => opt(k, v.replace("Sponsorship ", ""), f.sponsorship))),
    resumeSkills.length ? h("input.input.sm", { type: "number", placeholder: "Min fit %", style: "width:6.5rem", value: f.minFit ?? "", onchange: upd("minFit") }) : "",
    h("input.input.sm", { type: "number", placeholder: "Min score", style: "width:6.5rem", value: f.minScore ?? "", onchange: upd("minScore") }),
    h("label.row.sub", { style: "cursor:pointer" }, toggle(!!f.showFlagged, (v) => { f.showFlagged = v; state.view = null; render(); }, "Show flagged"), "Flagged"));
}

function download(name, blob) { const a = h("a", { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }

const clock = (t) => { const d = new Date(t), today = new Date().toDateString() === d.toDateString();
  return d.toLocaleString([], today ? { timeStyle: "short" } : { dateStyle: "medium", timeStyle: "short" }); };
async function runsView() {
  const runs = await d.getRuns(30);
  if (!runs.length) return h("div.console", h("div.empty", h("div.lbl", "No runs yet")));
  return h("div.col", ...runs.map((r, i) => {
    const e = explainRun(r), bad = (p) => runProblems({ summary: p }).problems.length;
    const took = r.finishedAt ? Math.max(1, Math.round((Date.parse(r.finishedAt) - Date.parse(r.startedAt)) / 1000)) : 0;
    const tookTxt = took >= 90 ? `${Math.round(took / 60)} min` : `${took}s`;
    return h("section.console.in",
      h("div.console-top", h("span.dot" + (r.status === "running" ? ".on" : runProblems(r).problems.length ? ".warn" : "")),
        h("div.grow", h("div.lbl", new Date(r.startedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })),
          h("div.sub", [r.trigger || "manual", r.status === "running" ? "running" : ago(r.finishedAt), e.searches ? `${e.searches} searches` : "", took && r.status !== "running" ? `took ${tookTxt}` : "",
            e.since ? `roles posted since ${clock(e.since)}` : ""].filter(Boolean).join(" · "))),
        r.status === "cancelled" ? h("span.chip.faint", "stopped") : r.status === "interrupted" ? h("span.chip.faint", { title: "This run was cut off, for example by the computer sleeping or tada being reloaded. The next run covers what it missed." }, "interrupted") : "",
        r.status === "running" ? h("button.rec.stop", { onclick: stopRun }, "Stop") : h("span.chip" + (r.summary?.newJobs ? ".mint" : ""), `${r.summary?.newJobs ?? 0} new`),
        r.summary?.closed ? h("span.chip.faint", { title: "Roles that were taken down since the last run" }, `${r.summary.closed} closed`) : ""),
      // a quiet run looks broken unless it says why: it only looks for roles posted since the last run
      e.quiet && i === 0 ? h("div.console-row", { style: "gap:.75rem;align-items:center" },
        h("span.sub.grow", `Nothing new. Each run only looks for roles posted since the last one, here since ${clock(e.since)}, and nothing matching was posted in that time.`),
        h("button.ghost", { onclick: async () => { const r = await send({ type: "runNow", days: 7 }); toast(r?.queued ? "A run is going. The 7-day search starts right after it." : "Searching the last 7 days. Roles appear as they're found."); state.tab = "roles"; await checkStatus(); render(); } }, icon("refresh", 12), "Search the last 7 days")) : "",
      ...e.rows.map((p) => h("div.console-row.sub", h("span.grow.trunc", `${SOURCE_LABEL[p.source]}${profiles.length > 1 ? ` · ${p.profileName}` : ""}`),
        h("span.muted" + (p.note.startsWith("skipped") ? ".warn" : ""), { style: "font-size:12px" }, p.note),
        h("span.mono", `${p.listings} seen`), h("span.mono", `${p.newJobs} new`), bad(p) ? h("span.chip.amber", `${bad(p)} problem${bad(p) > 1 ? "s" : ""}`) : h("span.chip.mint", "ok"))),
      ...(() => {
        const { problems, gone, empty } = runProblems(r), line = (x) => h("div.console-row", h("span.sub.warn", { title: x.raw }, x.text));
        const fold = (label, kids) => h("details.fold", h("summary.sub", label), ...kids);
        return [...problems.slice(0, 3).map(line), problems.length > 3 ? fold(`${problems.length - 3} more`, problems.slice(3).map(line)) : "",
          empty ? h("div.console-row", h("span.sub", `${empty} LinkedIn search${empty === 1 ? "" : "es"} had no new jobs.`)) : "",
          gone.length ? fold(`${gone.length} compan${gone.length === 1 ? "y's career page has" : "ies' career pages have"} gone. Nothing to do: tada stops checking a page that stays gone.`, [h("div.console-row", h("span.sub", gone.join(", ")))]) : ""];
      })());
  }));
}

async function stopRun() {
  if (!confirm("Stop this run? Roles found so far stay, and the next run picks up the rest.")) return;
  await send({ type: "cancelRun" }); toast("Run stopped"); await checkStatus(); render();
}

function setMood(s, newCount) {
  const running = !!s.active;
  tada.mood(running ? "searching" : "idle");
  if (newCount > 0) tada.mood("happy", 2400);
  wasRunning = running;
}

function onboarding() {
  const steps = [
    ["location", settings.home?.country && settings.home.guessed ? `Confirm where you live (we guessed ${settings.home.country})` : "Tell tada where you live", "settings.html#location"],
    ["profile", "Check the search profile: roles, locations, salary", "settings.html#profiles"],
    ["resume", "Add your resume to see how well each role fits", "settings.html#resume"],
    ["tracker", "Upload your application tracker so tada learns what gets replies", "settings.html#applied"],
    ["watch", "Watch a company you'd love to work at (open any role to find the button)", null],
    ["run", "Finish your first run", null],
  ];
  if (setup.dismissed || steps.every(([k]) => setup[k])) return "";
  const done = steps.filter(([k]) => setup[k]).length;
  return h("section.console.in", h("div.console-top", { style: "padding:.875rem 1rem" },
      h("div.grow", h("div.lbl", "Get tada ready"), h("div.sub", `${done} of ${steps.length} done. Each one makes the matches better.`)),
      h("button.ghost", { onclick: async () => { await d.setMeta("onboardingDismissed", true); setup.dismissed = true; render(); } }, "Hide")),
    h("div.steps", { style: "padding:0 1rem .75rem" }, ...steps.map(([k, t, href]) => h("div.step" + (setup[k] ? ".done" : ""),
      h("span.tick", setup[k] ? icon("check") : ""), href && !setup[k] ? h("a.link", { href }, t) : h("span.t", t)))));
}

const KEYS = [["j", "k", "move"], ["enter", "details"], ["o", "open"], ["s", "shortlist"], ["a", "applied"], ["x", "not for me"], ["z", "undo"], ["f", "followed up"], ["w", "watch company"], ["l", "more like this"], ["/", "search"]];
function keyHints() {
  return h("div.keys", ...KEYS.map((k) => h("span", ...k.slice(0, -1).map((x) => h("span.kbd", x)), k.at(-1))), h("button.link", { onclick: tour }, "Show me around"));
}

async function tour() {
  state.tab = "roles";
  if (!jobs.length) { demo = DEMO(); await load(); }
  await render();
  if (!listEl.list.length) { state.view = "Everything"; state.filters = savedView("Everything"); await render(); }
  if (!listEl.list.length) { toast("No roles to show yet. Try again once a run has found some."); return; }
  const key = (listEl.list.find((j) => j.status === "new") || listEl.list[0]).key;
  const job = () => byKey.get(key) || {};
  shown = Math.max(shown, listEl.list.findIndex((j) => j.key === key) + STEP);
  const row = () => [...document.querySelectorAll(".role")].find((r) => r.dataset.key === key) || null;
  const inRow = (sel) => () => row()?.querySelector(sel) || null;
  state.open.delete(key); renderList();
  const status0 = job().status, watched0 = isWatched(job(), settings.watchlist); state.demoStar = false;
  const times = settings.schedule?.times || ["12:00", "20:00"];
  startTour([
    { target: row, title: "This is a match", text: "The number is how well it fits you. Click the role to see how it was worked out.", done: () => state.open.has(key) },
    { target: () => document.querySelector(".detail .why"), title: "Every point has a reason", text: "Title, visa, remote, salary: each line shows the words in the job ad it came from. Don't agree? Change the points in Settings.", enter: () => { if (!state.open.has(key)) { state.open.add(key); renderList(); } } },
    { target: inRow(".pickit, select.pill"), title: "Shortlist the ones you like", text: "One click. tada learns from it and ranks similar roles higher. The × next to it hides a role you don't want.", done: () => job().status !== status0, enter: () => { state.open.delete(key); renderList(); } },
    { target: () => document.querySelector(".detail .star"), enter: () => { if (!state.open.has(key)) { state.open.add(key); renderList(); } }, title: "Love the company?", text: "Watch it, and you'll get a notification the moment it posts a role that suits you.", done: () => state.demoStar || isWatched(job(), settings.watchlist) !== watched0 },
    { target: inRow("a.t"), enter: () => { state.open.delete(key); renderList(); }, title: "Applying is quicker", text: "Click a title to open the listing. On most application forms a “Fill with tada” button types your details for you. You check it and submit; tada marks it applied." },
    { target: () => document.querySelector("header .seg button:last-child"), title: "It keeps looking for you", text: `${settings.schedule?.paused ? "Turn the schedule on in Settings and tada searches by itself" : `tada searches by itself at ${times.join(" and ")} while Chrome is open`}. Runs shows what each search did. Roles that get taken down are hidden, so your list stays live. Tip: pin tada from Chrome's puzzle-piece menu.` },
  ], async (finished) => {
    if (demo) { demo = null; state.open.clear(); await load(); await render(); }
    if (finished) { tada.mood("happy", 2400); toast("You're set."); }
  });
}
document.addEventListener("keydown", (e) => {
  if (state.tab !== "roles" || e.metaKey || e.ctrlKey || e.altKey || e.target.closest("input,select,textarea") || document.querySelector(".drawer.open")) return;
  if (state.review) {
    if (e.target.closest("button") && e.key === "Enter") return;
    const go = { ArrowRight: () => reviewPick("shortlisted"), s: () => reviewPick("shortlisted"), ArrowLeft: () => reviewPick("skip"), x: () => reviewPick("skip"), ArrowDown: () => reviewPick(null), l: () => reviewPick(null), o: () => { const j = reviewing(); if (j) openRole(j); }, z: reviewBack, Backspace: reviewBack, Escape: endReview }[e.key];
    if (go && !e.repeat) { e.preventDefault(); go(); }
    return;
  }
  const list = listEl?.list || [];
  if (e.key === "z") { undo(); return; }
  if (e.key === "/") { e.preventDefault(); document.querySelector(".search input")?.focus(); return; }
  if (!list.length) return;
  let i = list.findIndex((j) => j.key === state.focus);
  const j = list[i];
  const move = (n) => { i = Math.max(0, Math.min(list.length - 1, (i < 0 ? -1 : i) + n)); setFocus(list[i].key); };
  switch (e.key) {
    case "j": case "ArrowDown": e.preventDefault(); return move(1);
    case "k": case "ArrowUp": e.preventDefault(); return move(-1);
    case "Enter": if (j) { state.open.has(j.key) ? state.open.delete(j.key) : state.open.add(j.key); renderList(); } return;
    case "o": if (j) openRole(j); return;
    case "s": if (j && canDecide(j)) { const next = (list.slice(i + 1).find(undecided) || j).key; decideOne(j, "shortlisted"); setFocus(next); } return;
    case "a": if (j) decideOne(j, "applied"); return;
    case "x": if (j && canDecide(j)) { const next = (list[i + 1] || list[i - 1])?.key; decideOne(j, "skip"); if (next) setFocus(next); } return;
    case "f": if (j && j.status === "applied") followedUp(j); return;
    case "w": if (j) toggleWatch(j); return;
    case "l": if (j) moreLikeThis(j); return;
  }
});

const pctTxt = (x) => `${Math.round(x * 100)}%`;
function groupTable(title, groups, overall, note) {
  if (!groups.length) return "";
  return h("section.console.in", h("div.console-top", h("div.grow", h("div.lbl", title), note ? h("div.sub", note) : "")),
    ...groups.slice(0, 10).map((g) => h("div.console-row", { style: "display:grid;grid-template-columns:minmax(0,1.3fr) 4rem 1fr 5.5rem;gap:.75rem" },
      h("span.trunc", { style: "font-size:13px" }, g.key), h("span.mono.muted", `${g.pos}/${g.n}`),
      h("div.bar", { title: `${pctTxt(g.rate)} got a reply or interview` }, h("i", { style: `width:${Math.round(g.rate * 100)}%;background:rgb(var(--${!g.enough ? "faint" : g.rate >= 1.5 * overall ? "mint" : g.rate === 0 ? "ember" : "amber"}))` })),
      h("span.mono" + (g.enough ? "" : ".faint"), g.enough ? pctTxt(g.rate) : "too few"))));
}

function routeCard(r) {
  if (!r.total && !r.waiting) return "";
  const show = (key) => { state.tab = "roles"; state.view = null; state.filters = key === "Remote" ? { minScore: 5, open: true, remote: true } : { minScore: 5, open: true, country: key }; render(); };
  const more = [r.waiting ? `${r.waiting} sent in the last two weeks aren't counted yet.` : "", r.unplaced ? `${r.unplaced} have no location, so they're left out. A Country or Location column in your tracker fixes that.` : ""].filter(Boolean).join(" ");
  return h("section.console.in", h("div.console-top", { style: "padding:.875rem 1rem" }, h("div.grow", h("div.sub", "Your best route"), h("div.h-sec" + (r.state === "winner" ? ".ok" : ""), { style: "line-height:1.35;margin-top:.125rem" }, r.text), more ? h("div.sub", { style: "margin-top:.25rem" }, more) : "")),
    ...r.routes.slice(0, 8).map((g) => h("div.console-row", { style: "display:grid;grid-template-columns:minmax(0,1.3fr) 4rem 1fr 5.5rem 7.5rem;gap:.75rem" },
      h("span.trunc", { style: "font-size:13px" }, g.key), h("span.mono.muted", `${g.pos}/${g.n}`),
      h("div.bar", h("i", { style: `width:${Math.round(g.rate * 100)}%;background:rgb(var(--${!g.enough ? "faint" : r.state === "winner" && g.key === r.best.key ? "mint" : "amber"}))` })),
      h("span.mono" + (g.enough ? "" : ".faint"), g.enough ? pctTxt(g.rate) : "too few"),
      g.open ? h("button.ghost", { style: "justify-self:end;height:1.625rem", onclick: () => show(g.key) }, `${g.open} open`) : h("span"))));
}

async function insightsView() {
  const applied = await d.getApplied();
  const profile = profiles.find((p) => p.active) || profiles[0];
  const a = autopsy(applied, jobs, profile);
  const rt = companyReplyTimes(jobs);
  const gaps = skillGaps(jobs.filter((j) => !hideOff(j)), resumeSkills);
  const tiles = [["Applications", a.total, ""], ["Replies or interviews", a.positives, "ok"], ["Reply rate", a.total ? pctTxt(a.rate) : "–", ""]];
  return h("div.col", { style: "gap:.75rem" },
    h("div.row", { style: "gap:.5rem" }, ...tiles.map(([l, v, tone]) => h("div.tile.grow", h("div.mono" + (tone ? "." + tone : ""), { style: "font-size:22px;font-weight:600" }, String(v)), h("div.sub", l)))),
    a.total ? "" : h("div.banner", "No applications yet. Upload your tracker in Settings, or mark roles Applied as you go, and this fills in."),
    routeCard(bestRoute(applied, jobs, settings.home)),
    ...a.advice.map((t) => h("div.banner.warn", t)),
    h("div.sub", "Groups with fewer than 15 applications are shown but not judged. Green is at least 1.5 times your overall rate."),
    groupTable("By kind of title", a.byTitle, a.rate, "Your tracker plus roles you applied to from tada"),
    groupTable("By how fast you applied", a.bySpeed, a.rate, "Days from posting to applying, roles applied to from tada"),
    groupTable("By source", a.bySource, a.rate),
    rt.replied.length || rt.silent.length ? h("section.console.in", h("div.console-top", h("div.grow", h("div.lbl", "How fast companies reply"), h("div.sub", "Days from applying to the first reply or rejection"))),
      ...rt.replied.slice(0, 10).map((x) => h("div.console-row", h("span.grow", { style: "font-size:13px" }, x.company), h("span.mono", `${x.medianDays} days`), h("span.sub", `${x.n} application${x.n > 1 ? "s" : ""}`))),
      ...rt.silent.slice(0, 10).map((x) => h("div.console-row", h("span.grow", { style: "font-size:13px" }, x.company, h("span.sub", ` · ${x.title}`)), h("span.chip.faint", `no reply in ${x.days} days`)))) : "",
    h("section.console.in", h("div.console-top", h("div.grow", h("div.lbl", "Skills that would open up more of your matches"),
        h("div.sub", gaps.roles ? `Across ${gaps.roles} current matches whose description tada read${resumeSkills.length ? "" : ". Add your resume in Settings to see which ones you're missing."}` : "Appears once tada has read some job descriptions."))),
      ...(resumeSkills.length ? gaps.missing : gaps.missing.concat(gaps.have)).slice(0, 12).map((x) => h("div.console-row", { style: "display:grid;grid-template-columns:minmax(0,1fr) 1fr 6rem;gap:.75rem" },
        h("span", { style: "font-size:13px" }, x.skill), h("div.bar", h("i", { style: `width:${x.pct}%;background:rgb(var(--amber))` })), h("span.mono.muted", `${x.pct}% · ${x.count}`))),
      resumeSkills.length && gaps.have.length ? h("div.console-row", h("span.sub", "Already on your resume: ", gaps.have.slice(0, 12).map((x) => x.skill).join(", "))) : ""));
}

// ---- Visa roles: the shared list, whatever your search says ----
const VISA_NOTE = { clears: ["pay clears the limit", ".mint"], partly: ["top of the pay range clears the limit", ".amber"], unstated: ["pay not stated", ".faint"], check: ["check the company name", ".amber"] };
const vf = {};
async function visaView() {
  const list = await loadVisaList(d, (u, o) => fetch(u, o)), all = visaRolesFor(list, { home: settings.home, profiles, jobs });
  if (!list.roles.length) return h("section.console", h("div.empty", mascot("sleepy", 84), h("div.lbl", "Couldn't load the visa list"), h("div.sub", "Check your connection, then try again."), h("button.ghost", { onclick: render }, "Try again")));
  vf.scope ||= visaScope(all);
  const count = (scope) => all.filter((r) => (scope === "mine" ? r.match : scope === "close" ? r.match || r.close : true)).length;
  const goto = (scope) => { vf.scope = scope; draw(); };
  const box = h("div.roles"), n = h("span.sub"), scopes = h("div"), bar = h("div.toolbar");
  const pick = (k, any, opts) => {
    const c = (v) => filterVisa(all, { ...vf, [k]: v }).length;
    return h("select.input.sm", { "aria-label": any, onchange: (e) => { vf[k] = e.target.value || undefined; draw(); } }, h("option", { value: "" }, any), ...opts.filter(([v]) => all.some((r) => ({ country: r.country, family: r.family, sponsor: sponsorOf(r) })[k] === v)).map(([v, t]) => h("option", { value: v, selected: vf[k] === v }, `${t} (${c(v)})`)));
  };
  const plain = (k, any, opts) => h("select.input.sm", { "aria-label": any, onchange: (e) => { vf[k] = e.target.value || undefined; draw(); } }, h("option", { value: "" }, any), ...opts.map(([v, t]) => h("option", { value: v, selected: vf[k] === v }, t)));
  const search = h("label.search", icon("search"), h("input.input", { placeholder: "Search title, company, city", value: vf.q || "", oninput: (e) => { vf.q = e.target.value; rows(); } }));
  const rows = () => {
    const show = filterVisa(all, vf);
    n.textContent = `${show.length} of ${count(vf.scope)} roles${list.updated ? ` · updated ${ago(list.updated)}` : ""}${list.failed ? " · couldn't refresh, showing the last copy" : ""}`;
    box.replaceChildren(...(show.length ? show.map(visaRow) : [!all.length ? h("div.empty", h("div.lbl", "No roles here for you"), h("div.sub", "You don't need a visa for the countries on this list."))
      : count(vf.scope) ? h("div.empty", h("div.lbl", "Nothing matches these filters"), h("div.sub", "Try fewer filters."))
      : h("div.empty", h("div.lbl", "Nothing on the list fits your search right now"), h("div.sub", "It uses the role keywords in your search profile, and the list changes every day."), h("button.ghost", { onclick: () => goto("all") }, `See all ${all.length} roles`))]));
  };
  const draw = () => {
    scopes.replaceChildren(seg([["mine", `Your search ${count("mine")}`], ["close", `Similar too ${count("close")}`], ["all", `All ${count("all")}`]], vf.scope, goto));
    bar.replaceChildren(search, pick("country", "Any country", Object.entries(COUNTRIES).map(([k, c]) => [k, c.name])), pick("family", "Any job type", FAMILIES), pick("sponsor", "Any sponsor", [["yes", "Confirmed sponsor"], ["check", "Name match only"], ["none", "No sponsor list"]]),
      plain("pay", "Any pay", [["yes", "Pay stated"]]), plain("days", "Any date", [["1", "Last 24 hours"], ["7", "Last 7 days"], ["30", "Last 30 days"]]));
    rows();
  };
  draw();
  return h("div.col", { style: "gap:.75rem" }, h("div.sub", "Open roles checked against official sponsor registers and visa pay limits, picked by the role keywords in your search profile. Being on a register means a company can sponsor, so ask about the role before you apply."), scopes, bar, n, h("section.console", box));
}
function visaRow(r) {
  const [note, tone] = VISA_NOTE[r.group] || ["", ".faint"];
  const save = async (e) => { e.target.disabled = true; await saveVisaRole(d, r, { settings: await getSettings(d), profiles }); await load(); toast("Shortlisted. It's in Roles now."); render(); learnSoon(0); };
  return h("div.role.visa-role", companyLogo(r.company), h("div", { style: "min-width:0" },
      h("div.row", h("a.t.trunc", { href: r.url, ...(r.job ? { "data-open": r.job.key } : {}), target: "_blank", rel: "noopener noreferrer", title: `Opens ${hostOf(r.url)}`, onclick: (e) => { if (r.job && !byBrowser(e)) { e.preventDefault(); openRole(r.job); } } }, r.title), r.match && vf.scope !== "mine" ? h("span.chip.mint", { title: "Matches your search keywords" }, "your search") : ""),
      h("div.sub.trunc", [r.company, r.location, postedAgo(r.posted)].filter(Boolean).join(" · ")),
      r.registered ? h("div.sub.trunc.faint", `${r.group === "check" ? "Name looks like" : "On the register as"} “${r.registered}”`) : ""),
    h("span.mono.muted.hide-sm", r.pay), h("span.chip.hide-sm" + tone, note),
    r.job && !undecided(r.job) ? h("span.chip.faint", { title: "Already in your roles" }, r.job.status) : h("button.ghost.pickit", { title: "Shortlist it, so it's in Roles too", onclick: r.job ? async () => { await decideOne(r.job, "shortlisted"); render(); } : save }, icon("mark", 13), "Shortlist"));
}

// the bar at the top, drawn on its own so a click on a tab shows at once
const headEl = h("header.hdr.page.top", { style: "padding-top:1rem;padding-bottom:1rem" }), mainEl = h("main.page.col", { style: "gap:.75rem" });
let headWas = "";
function drawHead() {
  const s = status, sig = [state.tab, !!s.active, s.active && s.queued, sheetUrl].join("|");
  if (sig === headWas) return;
  headWas = sig;
  headEl.replaceChildren(
    tada, h("span.wordmark", "tada"), h("span", { style: "width:.75rem" }),
    seg([["roles", "Roles"], ["visa", "Visa roles"], ["insights", "Insights"], ["runs", "Runs"]], state.tab, (v) => { state.tab = v; state.review = null; render(); }),
    h("div.grow"),
    s.active ? h("span.row.sub", h("span.dot.on"), `Searching · ${s.queued} steps left`) : "",
    s.active ? h("button.rec.stop", { onclick: stopRun }, h("span", { style: "width:8px;height:8px;border-radius:2px;background:currentColor" }), "Stop") : "",
    sheetUrl ? h("a.ghost", { href: sheetUrl, target: "_blank", rel: "noopener noreferrer" }, icon("sheet"), "Sheet") : "",
    s.active ? "" : h("button.rec", { onclick: async (e) => { e.currentTarget.disabled = true; const r = await send({ type: "runNow" }).finally(() => { headWas = ""; }); toast(r?.running ? "Already searching." : "Searching. New roles appear here as they're found."); await checkStatus(); render(); } }, icon("play", 12), "Run"),
    themeButton(), h("a.icon-btn", { href: "settings.html", title: "Settings", "aria-label": "Settings" }, icon("gear")));
}
async function checkStatus() { status = await send({ type: "getStatus" }).catch(() => status); setMood(status, 0); drawHead(); return status; }
let drawing = 0;
async function render() {
  const mine = ++drawing;
  drawHead();
  if (!headEl.isConnected) app.replaceChildren(headEl, mainEl);
  if (state.tab !== "roles") {
    dock();
    // Insights and Runs take a moment to work out: say so if it isn't instant, and drop the result if you've moved on
    const wait = setTimeout(() => { if (mine === drawing && mainEl.dataset.tab !== state.tab) mainEl.replaceChildren(h("div.empty.sub", "Loading…")); }, 120);
    let view;
    try { view = state.tab === "visa" ? await visaView() : state.tab === "runs" ? await runsView() : await insightsView(); } finally { clearTimeout(wait); }
    if (mine !== drawing) return;
    mainEl.dataset.tab = state.tab;
    mainEl.replaceChildren(...[view].flat());
    return;
  }
  mainEl.dataset.tab = "roles";
  countEl = h("span.sub");
  listEl = h("div.roles"); actEl = h("span.row"); reviewEl = h("section.console.rv-box"); state.order = null; shown = STEP;
  mainEl.replaceChildren(...[
      state.review ? [reviewEl] : [
        onboarding(), queueCard(), mailCard(),
        hscroll(seg(SAVED_VIEWS.map((v) => [v.name, v.name]), state.view, (v) => { state.view = v; state.filters = savedView(v); render(); }, ".scroll")),
        filters(),
        h("div.row", countEl, h("div.grow"),
          actEl,
          h("label.row.sub", "Sort", h("select.input.sm", { onchange: (e) => { state.sort = e.target.value; try { localStorage.setItem("jf.sort", state.sort); } catch {} shown = STEP; state.order = null; renderList(); } },
            ...SORTS.filter(([k]) => k !== "fit" || resumeSkills.length).map(([k, t]) => h("option", { value: k, selected: state.sort === k }, t)))),
          h("button.ghost", { onclick: () => download("tada.csv", new Blob([toCsv(listEl.list)], { type: "text/csv" })) }, icon("down"), "CSV"),
          h("button.ghost", { onclick: () => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(exportRows(listEl.list)), "Results");
            download("tada.xlsx", new Blob([XLSX.write(wb, { type: "array", bookType: "xlsx" })])); } }, icon("down"), "Excel")),
        h("section.console", listEl), keyHints()]].flat().filter(Boolean));
  renderList();
}

(async () => {
  await load();
  if (needsWelcome({ welcomed: await d.getMeta("welcomed"), runs: (await d.getRuns(1)).length, reviewed: await d.getMeta("profileReviewed") })) { location.replace("welcome.html"); return; }
  const wantsTour = location.hash === "#tour";
  if (wantsTour) history.replaceState(null, "", location.pathname);
  await visit();
  const VIEW_HASH = { "#queue": "Best matches", "#run": "Latest run", "#new": "New since last visit", "#watchlist": "Watchlist", "#followup": "Follow up", "#like": "Like your picks" };
  const fromHash = () => { const v = VIEW_HASH[location.hash]; if (v) { state.tab = "roles"; state.view = v; state.filters = savedView(v); history.replaceState(null, "", location.pathname); } return !!v; };
  fromHash();
  addEventListener("hashchange", async () => { if (fromHash()) { await load(); render(); } });
  await render();
  checkStatus();
  watchOpens(openedElsewhere).catch((e) => console.warn("opens", e));
  if (wantsTour) tour();
  // refresh while a run is going, when something changed elsewhere (auto-applied, sheet sync), and when the day changes
  const sig = () => JSON.stringify([lastVisit, queue?.startedAt, queue?.status, queue?.pos, new Date().toDateString(), runs[0]?.id, runs[0]?.status, mailLog.filter((e) => e.pending).length, settings]);
  let drawn = sig(), queueWas = `${queue?.pos}${queue?.status}`, seenAt = Date.now(), busy = null;
  const look = async (back) => {
    const away = Date.now() - seenAt; seenAt = Date.now();
    const count = jobs.length, was = wasRunning, now = news;
    news = { jobs: new Set(), rest: false, all: false };
    // after a long pause, read everything again rather than trust that every change was heard
    if (now.all || (back && away > 10 * 60000)) await load();
    else { if (now.rest) await loadRest(); if (now.jobs.size) await mergeJobs([...now.jobs]); }
    if (back || !document.hidden) await visit();
    const s = await checkStatus();
    if (jobs.length > count) tada.mood("happy", 2400);
    if (away > 30 * 60000) state.order = null;
    const flipped = !!s.active !== was, print = sig(), changed = now.all || now.jobs.size > 0 || print !== drawn; drawn = print;
    // the visa list keeps its place unless a run started or ended
    const q = `${queue?.pos}${queue?.status}`, moved = q !== queueWas; queueWas = q;
    if (flipped || (moved && state.tab === "roles") || (state.tab === "runs" && (s.active || changed))) await render();
    else if (state.tab !== "visa" && changed) { state.tab === "roles" ? renderList() : await render(); }
  };
  refresh = (back) => (busy = (busy || Promise.resolve()).catch(() => {}).then(() => look(back)));
  setInterval(() => { if (!document.hidden && !document.activeElement?.matches("textarea,input,select")) refresh().catch((e) => console.warn("refresh", e)); }, 5000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(true).catch((e) => console.warn("refresh", e)); });
})().catch((e) => app.replaceChildren(h("div.banner.err", { style: "margin:1rem" }, String(e.message || e))));
