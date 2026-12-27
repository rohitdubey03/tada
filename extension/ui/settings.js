import { db, h, icon, send, link, ago, toast, seg, toggle, themeButton, SOURCE_LABEL } from "./common.js";
import { validateProfile } from "../src/core/profile.js";
import { DEFAULT_WEIGHTS, STARTER_PROFILE } from "../src/core/defaults.js";
import { getSettings } from "../src/run/orchestrator.js";
import { exportBackup, importBackup, validateBackup, parseTracker } from "../src/backup.js";
import { KINDS } from "../src/sources/boards.js";
import { createHttp } from "../src/sources/http.js";
import { SEED_BOARDS } from "../src/core/seed_boards.js";
import { mascot } from "./mascot.js";
import { saveResume, removeResume } from "../src/resume.js";
import { extractSkills } from "../src/core/skills.js";
import { historyStats } from "../src/core/personal.js";
import { COUNTRY_NAMES, findCountry, guessCountry } from "../src/core/places.js";
import { hideOff } from "../src/core/closed.js";
import { REGISTERS } from "../src/core/sponsors.js";
import { registerStatus } from "../src/sync/registers.js";
import { rescorePersonal, rescoreAll, repairSaved } from "../src/run/rescore.js";
import { seedFromJD, profileFromSeed, titleVariants } from "../src/core/likeness.js";
const tada = mascot("idle", 30);

const app = document.getElementById("app");
let d, settings;
const csv = (a) => (a || []).join(", ");
const field = (label, sub, control, inline) => h("div.field" + (inline ? ".inline" : ""), h("div", h("div.lbl", label), sub ? h("div.sub", sub) : ""), control || "");
const section = (id, title, sub, ...kids) => h("section.ssec", { id }, h("h2.h-sec", title), sub ? h("div.sub", sub) : "", ...kids);

async function saveSettings(patch, quiet) {
  settings = { ...settings, ...patch };
  await d.setMeta("settings", settings);
  await send({ type: "settingsChanged" }).catch(() => {});
  if (!quiet) toast("Saved");
}

// ---------- profile drawer ----------
const scrim = h("div.scrim");
const drawer = h("aside.drawer", { role: "dialog", "aria-label": "Edit profile" });
function closeDrawer() { scrim.classList.remove("open"); drawer.classList.remove("open"); }
scrim.onclick = closeDrawer;
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });

function openProfile(p) {
  const out = structuredClone(p);
  const ta = (k, ph) => h("textarea.input", { rows: 2, value: csv(out[k]), placeholder: ph || "", oninput: (e) => { out[k] = e.target.value.replace(/\n/g, ","); } });
  const inp = (k, attrs = {}) => h("input.input", { value: out[k] ?? "", oninput: (e) => { out[k] = e.target.value; }, ...attrs });
  const sw = (get, set, label) => toggle(get(), set, label);
  const errs = h("div");
  drawer.replaceChildren(
    h("div.hdr", { style: "position:sticky;top:0;background:rgb(var(--surface));z-index:1;padding:1rem 1rem .75rem 1.25rem" },
      h("h3.h-page.grow", p.id && p.updatedAt && p.name ? "Edit profile" : "New profile"), h("button.icon-btn", { "aria-label": "Close", onclick: closeDrawer }, icon("x"))),
    h("div", { style: "padding:0 .25rem 1.5rem" },
      field("Name", null, inp("name")),
      field("Role keywords", "Comma separated. A title that contains a whole keyword scores more than a partial match.", ta("keywords", "product analyst, senior data analyst")),
      field("Skip titles containing", null, ta("excludeTitle", "intern, junior")),
      field("Locations", `Countries or cities you want to work in. For remote roles add Remote worldwide${settings.home?.country ? `, Remote ${settings.home.country}` : ""} or Remote Europe.`, ta("locations", "Germany, Netherlands, Remote worldwide")),
      field("Work mode", null, seg([["any", "Any"], ["remote", "Remote"], ["visa_or_relocation", "Visa / relocation"], ["onsite_local", "Local"]], out.workMode, (v) => { out.workMode = v; })),
      field("Seniority", null, seg([["any", "Any"], ["mid", "Mid"], ["senior_plus", "Senior+"]], out.seniority, (v) => { out.seniority = v; })),
      field("Minimum salary", "Roles whose top pay is lower lose points. Compared as yearly pay in this currency.", h("div.row", inp("salaryFloor", { type: "number", style: "max-width:10rem" }), inp("salaryCurrency", { style: "max-width:6rem", placeholder: "USD" }))),
      field("Remote roles limited to another region", "Don't take points off them", sw(() => out.acceptRegionRemote, (v) => { out.acceptRegionRemote = v; }), true),
      field("Take points off if the description requires", null, ta("excludeRequirements", "right to work in, security clearance")),
      field("Boost words", "Each one found adds a point, up to the cap in Scoring.", ta("boostWords", "relocation, visa sponsorship")),
      field("Hide instead of flagging", "Flagged roles stay visible with a red tag. Hidden ones are dropped.", h("div.col",
        ...[["language", "Another language required"], ["noSponsorship", "Sponsorship refused"], ["belowSalary", "Salary below minimum"]].map(([k, t]) =>
          h("label.row", { style: "cursor:pointer" }, sw(() => out.hardFilters?.[k], (v) => { out.hardFilters = { ...out.hardFilters, [k]: v }; }, t), h("span", { style: "font-size:13px" }, t))))),
      field("First look-back", "Days to search on the first run, and after you change keywords or locations.", inp("lookbackDays", { type: "number", style: "max-width:6rem" })),
      h("div", { style: "padding:.5rem 1rem 0" }, errs,
        h("button.primary", { style: "width:100%;margin-top:.5rem", onclick: async () => {
          out.updatedAt = new Date().toISOString();
          const r = validateProfile(out);
          if (!r.ok) { errs.replaceChildren(h("div.banner.err", ...r.errors.map((x) => h("div", x)))); return; }
          await d.putProfile(r.profile); await d.setMeta("profileReviewed", true); await rescoreAll(d); closeDrawer();
          const off = (await d.allJobs()).filter(hideOff).length; toast(`Profile saved${off ? `. ${off} saved role${off === 1 ? "" : "s"} no longer fit, so they're hidden on the dashboard` : ""}`); render();
        } }, "Save profile"))));
  scrim.classList.add("open"); drawer.classList.add("open"); drawer.scrollTop = 0;
}

// ---------- sections ----------
async function profilesSec() {
  const ps = await d.getProfiles();
  return section("profiles", "Search profiles", "Every active profile is searched on each run. A role that matches two profiles shows once.",
    h("div.console.plist", ...ps.map((p) => h("div.role",
      h("div", { style: "min-width:0" }, h("div.row", h("span.lbl.trunc", p.name), h("span.chip" + (p.active ? ".mint" : ".faint"), p.active ? "active" : "paused")),
        h("div.sub.trunc", `${p.keywords.slice(0, 4).join(", ")}${p.keywords.length > 4 ? ` +${p.keywords.length - 4}` : ""} · ${p.locations.length} locations`)),
      h("div.row",
        h("button.ghost", { onclick: () => openProfile(p) }, "Edit"),
        toggle(p.active, async (v) => { await d.putProfile({ ...p, active: v }); render(); }, "Active"),
        h("button.icon-btn", { title: "Duplicate", "aria-label": "Duplicate", onclick: async () => { await d.putProfile(validateProfile({ ...p, id: undefined, name: `${p.name} copy`, active: false }).profile); render(); } }, icon("copy")),
        h("button.icon-btn", { title: "Delete", "aria-label": "Delete", onclick: async () => { if (confirm(`Delete “${p.name}”? Roles you opened, saved or applied to stay. Untouched ones that fit no other search are hidden.`)) { await d.deleteProfile(p.id); await rescoreAll(d); render(); } } }, icon("trash"))))),
      ps.length ? "" : h("div.empty", h("div.lbl", "No profiles"), h("button.ghost", { onclick: async () => { await d.putProfile(validateProfile(STARTER_PROFILE).profile); render(); } }, "Add the analytics starter"))),
    h("div", h("button.ghost", { onclick: () => openProfile({ ...validateProfile({ name: "x", keywords: "x", locations: "x" }).profile, name: "", keywords: [], locations: [], updatedAt: null }) }, icon("plus"), "New profile")));
}

async function resumeSec() {
  const resume = await d.getMeta("resume");
  const skills = resume?.text ? extractSkills(resume.text, settings.extraSkills || []) : [];
  const save = async (text, name) => {
    if (!text.trim()) return toast("That file had no readable text. Try pasting it instead.", true);
    await d.setMeta("resume", { name, text, uploadedAt: new Date().toISOString() });
    const n = extractSkills(text, settings.extraSkills || []).length;
    toast(`Resume saved. ${n} skills found.`); render();
  };
  const file = h("input", { type: "file", accept: ".pdf,.docx,.txt,.md", hidden: true, onchange: async () => {
    const f = file.files[0]; if (!f) return;
    try {
      const { text } = await saveResume(d, f);
      if (text) toast(`Resume saved. ${extractSkills(text, settings.extraSkills || []).length} skills found.`);
      else toast("Saved, and tada will attach it to applications. It has no readable text, so paste the text below to see resume fit.", true);
      render();
    } catch (e) { file.value = ""; toast(e.message, true); }
  } });
  const paste = h("textarea.input", { rows: 5, placeholder: "Or paste your resume text here", value: "" });
  const extra = h("textarea.input", { rows: 2, value: csv(settings.extraSkills), placeholder: "Hex, Sigma, Looker Studio" });
  return section("resume", "Resume", "Stays in this browser. Each role shows what share of the skills in its description are on your resume, and which ones are missing. It works for roles whose description was read, and only matches words: no AI.",
    h("div.console",
      field(resume ? resume.name : "No resume yet", resume ? `Added ${ago(resume.uploadedAt)} · ${skills.length} skills found` : "PDF, Word (.docx) or text",
        h("div.row", file, h("button.ghost", { onclick: () => file.click() }, icon("up"), resume ? "Replace" : "Upload"),
          resume ? h("button.ghost.danger", { onclick: async () => { await removeResume(d); toast("Resume removed"); render(); } }, "Remove") : ""), true),
      skills.length ? h("div.field", h("div.lbl", "Skills found on it"), h("div.row", { style: "flex-wrap:wrap;gap:.375rem" }, ...skills.map((x) => h("span.chip.mint", x)))) : "",
      h("div.field", h("div.lbl", "Paste instead"), paste, h("div", h("button.ghost", { onclick: () => save(paste.value, "Pasted resume") }, "Save pasted text"))),
      field("Extra skills to look for", "Tools or terms that matter to you but aren't on the built-in list. Comma separated. Roles found from now on pick them up.",
        h("div.col", extra, h("div", h("button.ghost", { onclick: async () => { await saveSettings({ extraSkills: extra.value.split(/[,\n]/).map((x) => x.trim()).filter(Boolean) }); render(); } }, "Save"))))));
}

let gmailState = null;
const gmailNote = () => (settings.gmail && gmailState && !gmailState.ok ? h("div.warn", { style: "margin-top:.375rem" }, "Couldn't check unread mail. Sign in to Gmail in this browser; replies are still picked up while Gmail is open.") : "");
function statusSec() {
  return section("status", "Automatic status", null,
    h("div.console",
      field("Opened", "A role you open from the dashboard moves from New to Clicked.", h("span.chip.mint", "always on"), true),
      field("Applied", "When a job site shows “thank you for applying” or LinkedIn shows “application sent”, the role moves to Applied. Works on Greenhouse, Lever, Ashby, Workable, Workday, SmartRecruiters, iCIMS, BambooHR, Recruitee, Personio, Teamtailor and LinkedIn. You get a notification with Undo.",
        toggle(settings.autoApplied !== false, (v) => saveSettings({ autoApplied: v })), true),
      field("Skip LinkedIn's page", "When a role is applied for on the employer's site, opening it takes you straight there. tada reads the address from LinkedIn's Apply button, so you need to be signed in to LinkedIn. Easy Apply roles stay on LinkedIn.",
        toggle(settings.skipLinkedin !== false, (v) => saveSettings({ skipLinkedin: v })), true),
      field("Track replies from Gmail", h("span", "Spots interview invites, assessments, offers and rejections, and updates the role. When it isn't sure, it asks you on the dashboard. It checks unread mail every 15 minutes and reads what's on screen while Gmail is open. ",
        h("b", { style: "font-weight:560" }, "Everything stays in this browser: "), "tada keeps one sentence per job email and nothing from the rest. It never sends, deletes or changes mail.", gmailNote()),
        toggle(!!settings.gmail, async (v) => {
          // Chrome only shows its permission question straight after a click
          const ok = v ? await chrome.permissions.request({ origins: ["https://mail.google.com/*"] }) : true;
          await saveSettings({ gmail: v && ok }, true); await send({ type: "gmailChanged" });
          if (!v) await chrome.permissions.remove({ origins: ["https://mail.google.com/*"] }).catch(() => {});
          toast(!ok ? "Chrome needs your OK to read Gmail. Nothing was turned on." : v ? "On. Open Gmail once so tada can catch up on recent replies." : "Off. tada can no longer see Gmail."); gmailState = await d.getMeta("gmailState"); render();
        }), true),
      field("Follow-up reminder", "A role still at Applied after this many days gets a “follow up” tag, a Follow up view on the dashboard, and one notification a day. 0 turns it off.",
        h("div.row", h("input.input.sm.mono", { type: "number", min: 0, value: settings.followUpDays ?? 7, style: "width:4.5rem;text-align:center", onchange: (e) => saveSettings({ followUpDays: Math.max(0, Number(e.target.value) || 0) }) }), h("span.sub", "days")), true)));
}

function watchSec() {
  const list = settings.watchlist || [];
  const add = h("input.input.sm", { placeholder: "Company name", style: "flex:1" });
  const save = async (next) => { await saveSettings({ watchlist: next }, true); await rescorePersonal(d); render(); };
  return section("watchlist", "Watchlist", "Companies you'd love to work at. Their matching roles get a notification the moment a run finds them, whatever the score, plus 2 points and a Watchlist view. You can also open any role on the dashboard and press Watch this company.",
    h("div.console",
      h("div.console-top", { style: "padding:.75rem" }, add, h("button.ghost", { onclick: () => { const v = add.value.trim(); if (!v) return; if (!list.some((x) => x.toLowerCase() === v.toLowerCase())) save([...list, v]); } }, icon("plus"), "Add")),
      list.length ? h("div.console-row", { style: "flex-wrap:wrap;gap:.375rem;padding:.75rem" }, ...list.map((c) => h("span.chip.amber", c,
        h("button", { "aria-label": `Remove ${c}`, style: "display:grid;margin-left:.125rem", onclick: () => save(list.filter((x) => x !== c)) }, icon("x", 11)))))
        : h("div.console-row", h("span.sub", "No companies yet"))));
}

async function likesSec() {
  const likes = settings.likes || [];
  const jd = h("textarea.input", { rows: 6, placeholder: "Paste a job description you liked: the title on the first line, then the rest" });
  const label = h("input.input.sm", { placeholder: "Name it (optional), e.g. Fraud at Revolut", style: "flex:1" });
  let mkProfile = true;
  const save = async (next) => { await saveSettings({ likes: next }, true); await rescoreAll(d); render(); };
  const addJD = async () => {
    let seed;
    try { seed = seedFromJD(jd.value, label.value, settings.extraSkills || []); } catch (e) { toast(e.message); return; }
    let made = "";
    if (mkProfile && titleVariants(seed.title).length) {
      const base = (await d.getProfiles()).find((p) => p.active) || STARTER_PROFILE;
      const r = validateProfile(profileFromSeed(seed, base));
      if (r.ok) { await d.putProfile(r.profile); made = ` and a search profile “${r.profile.name}”`; }
    }
    await save([...likes, seed]);
    toast(`Added${made}. Matching roles get points from the next run, and show in “Like your picks”.`);
  };
  const ago2 = (l) => (l.source === "role" ? "picked from your roles" : "pasted");
  return section("likes", "Roles like this", "Found a role you loved? Paste its description and tada looks for more like it: roles that share its skills and key phrases get up to 3 points and a “Like your picks” view. Words only, no AI.",
    h("div.console",
      h("div.console-top", { style: "padding:.75rem;display:grid;gap:.5rem" }, jd,
        h("div.row", label, h("label.row.sub", { style: "cursor:pointer" }, toggle(true, (v) => { mkProfile = v; }, "Also search for this kind of role"), "Also search for this kind of role"),
          h("button.rec", { onclick: addJD }, icon("plus", 12), "Find more like it"))),
      ...likes.map((l) => h("div.console-row", { style: "align-items:flex-start;gap:.75rem" },
        h("div.grow", h("div", { style: "font-weight:550" }, l.label), h("div.sub", `${ago2(l)} · ${l.skills.length} skills · ${l.terms.length} key phrases`),
          h("div.row", { style: "flex-wrap:wrap;gap:.375rem;margin-top:.375rem" }, ...l.skills.slice(0, 8).map((x) => h("span.chip.mint", x)), ...l.terms.slice(0, 6).map((x) => h("span.chip.faint", x)))),
        h("button.ghost.danger", { onclick: () => save(likes.filter((x) => x.id !== l.id)) }, "Remove"))),
      likes.length ? "" : h("div.console-row", h("span.sub", "None yet. You can also press “More like this” on any role in the dashboard.")),
      field("Learn from roles you shortlist or apply to", "They count as roles you like too, worth up to 2 points for similar roles. Changes as you go.",
        toggle(settings.learnLikes !== false, async (v) => { await saveSettings({ learnLikes: v }, true); await rescorePersonal(d); toast(v ? "Learning from your shortlist" : "Stopped learning from your shortlist"); }), true)));
}

const SOURCE_INFO = [
  ["boards", "About 210 companies' own career pages (Greenhouse, Ashby, Lever, Workable)"],
  ["linkedin", "LinkedIn's public job search. LinkedIn's terms don't allow automated access, and too many requests can get your network blocked for a while."],
  ["arbeitnow", "Europe, mostly Germany. Has a visa sponsorship filter, which tada uses."],
  ["relocateme", "Only roles that come with relocation help. tada reads its public listing pages, about 120 roles."],
  ["hnhiring", "The monthly Hacker News thread where startups post roles. Posts marked VISA count as sponsoring."],
  ["himalayas", "Remote jobs, searched by your keywords"],
  ["remotive", "Remote jobs in the categories closest to your keywords"],
  ["remoteok", "Remote jobs"],
  ["jobicy", "Remote jobs, searched by your keywords"],
  ["weworkremotely", "Remote jobs in the categories closest to your keywords"],
  ["workingnomads", "Remote jobs"],
  ["workable", "Workable's job search across all companies on Workable"],
  ["remoterocketship", "Remote jobs open to your country, and worldwide"],
];
async function sourcesSec() {
  const last = (await d.getRuns(10)).find((r) => r.status === "done");
  const by = {};
  for (const p of Object.values(last?.perSource || {})) {
    const e = (by[p.source] ||= { seen: 0, fresh: 0, failures: [] });
    e.seen += p.listings; e.fresh += p.newJobs; e.failures.push(...p.failures);
  }
  const status = (id) => {
    if (id === "linkedin" && settings.linkedinEnabled === false) return h("span.chip.faint", "off");
    const e = by[id];
    if (!e) return h("span.chip.faint", last ? "skipped" : "not run yet");
    if (e.failures.length) return h("span.chip.amber", { title: e.failures.join("\n") }, "problem last run");
    return h("span.chip" + (e.fresh ? ".mint" : ""), `${e.seen} seen · ${e.fresh} new`);
  };
  const delay = h("input.input.sm", { type: "number", min: 2, value: settings.linkedinDelaySec, style: "width:5rem", onchange: (e) => saveSettings({ linkedinDelaySec: Math.max(2, Number(e.target.value) || 3) }) });
  const max = h("input.input.sm", { type: "number", min: 0, value: settings.maxDescribe, style: "width:5.5rem", onchange: (e) => saveSettings({ maxDescribe: Math.max(0, Number(e.target.value) || 0) }) });
  return section("sources", "Sources", `Every run checks all of these. Remote-only boards are searched when a profile has a Remote location. A site that keeps failing is skipped for the rest of that run and tried again next time.${last ? ` Figures are from the last run, ${ago(last.finishedAt)}.` : ""}`,
    h("div.console",
      ...SOURCE_INFO.map(([id, info]) => field(SOURCE_LABEL[id], info, id === "linkedin"
        ? h("div.row", status(id), toggle(settings.linkedinEnabled !== false, (v) => saveSettings({ linkedinEnabled: v }), "Search LinkedIn"))
        : status(id), true)),
      field("Seconds between LinkedIn requests", "3 or more is safest.", delay, true),
      field("LinkedIn descriptions read per profile per run", "More is more accurate and slower. Each takes about 3 seconds. Other sites include descriptions for free.", max, true)));
}

async function registersSec() {
  const st = await registerStatus(d);
  const home = settings.home?.country;
  const line = (id) => {
    const r = st[id], R = REGISTERS[id];
    const status = R.country === home ? h("span.chip.faint", "your own country") : !r ? h("span.chip.faint", "not downloaded yet")
      : h("div.row", r.count ? h("span.chip.mint", `${r.count.toLocaleString()} companies`) : "", h("span.sub", r.updatedAt ? `updated ${ago(r.updatedAt)}` : ""), r.error ? h("span.chip.amber", { title: r.error }, "last update failed") : "");
    return field(R.label, `Roles in ${{ "United Kingdom": "the UK", Netherlands: "the Netherlands", "United States": "the US" }[R.country] || R.country} from these companies get a “visa sponsor” tag and points.`, status, true);
  };
  return section("registers", "Visa check", "Every role abroad gets one verdict from two things: whether the employer sponsors visas, and whether the pay reaches the visa limit (UK, Germany and the Netherlands). tada downloads the official lists of companies licensed or known to sponsor work visas, about once a week. A match means the company sponsors visas, not that a particular role will; a role that says “no sponsorship” still loses points.",
    h("div.console", ...Object.keys(REGISTERS).map(line),
      field("Your age", "The UK and the Netherlands have lower pay limits for younger people. Leave it out and tada uses the standard limit. Stays in this browser.",
        h("select.input.sm", { onchange: async (e) => { await saveSettings({ visaAge: e.target.value || null }, true); await rescorePersonal(d); toast("Visa check updated"); } },
          ...[["", "Not set"], ["under26", "Under 26"], ["26to29", "26 to 29"], ["30plus", "30 or over"]].map(([v, t]) => h("option", { value: v, selected: (settings.visaAge || "") === v }, t))), true),
      h("div", { style: "padding:.75rem 1rem" }, h("button.ghost", { onclick: async (e) => {
        e.currentTarget.disabled = true; toast("Downloading the registers. This can take a minute.");
        try { const { report } = await send({ type: "refreshRegisters" }); toast(Object.entries(report).map(([k, v]) => `${k.toUpperCase()}: ${v}`).join(" · ")); } catch (x) { toast(x.message, true); }
        render();
      } }, icon("refresh"), "Update now"))));
}

async function applicantSec() {
  const a = (await d.getMeta("applicant")) || {};
  const file = await d.getMeta("resumeFile");
  const v = { firstName: "", lastName: "", email: "", phone: "", city: settings.home?.city || "", country: settings.home?.country || "", linkedin: "", github: "", website: "",
    currentCompany: "", currentTitle: "", years: "", notice: "", salary: "", heardFrom: "LinkedIn", needsSponsorship: true, relocate: true, eeoDecline: true, ...a };
  const inp = (k, ph, attrs = {}) => h("input.input", { value: v[k] ?? "", placeholder: ph || "", oninput: (e) => { v[k] = e.target.value; }, ...attrs });
  const pair = (...kids) => h("div", { style: "display:grid;grid-template-columns:1fr 1fr;gap:.5rem" }, ...kids);
  return section("applicant", "Applicant details", "What “Fill with tada” puts into application forms on Greenhouse, Lever, Ashby, Workable, SmartRecruiters, BambooHR, Recruitee, Personio and Teamtailor. Stays in this browser. tada never submits; you check the form and press Submit.",
    h("div.console",
      field("Name", null, pair(inp("firstName", "First name"), inp("lastName", "Last name"))),
      field("Contact", null, pair(inp("email", "Email", { type: "email" }), inp("phone", "Phone with country code", { type: "tel" }))),
      field("Where you live", "Taken from Location above; change it there.", h("div.sub", [v.city, v.country].filter(Boolean).join(", ") || "Not set")),
      field("Links", null, h("div.col", inp("linkedin", "LinkedIn profile URL"), pair(inp("github", "GitHub (optional)"), inp("website", "Website or portfolio (optional)")))),
      field("Current job", null, pair(inp("currentCompany", "Current company"), inp("currentTitle", "Current title"))),
      field("Usual questions", null, h("div.col", pair(inp("years", "Years of experience, e.g. 6"), inp("notice", "Notice period, e.g. Immediately or 30 days")), pair(inp("salary", "Expected salary, e.g. USD 60,000"), inp("heardFrom", "How you heard, e.g. LinkedIn")))),
      field("I need visa sponsorship to work outside my country", "Sponsorship and work-permit questions are answered from this and the job's country. In your own country the answers are “no sponsorship needed” and “authorised”.", toggle(v.needsSponsorship !== false, (x) => { v.needsSponsorship = x; }), true),
      field("Open to relocating", null, toggle(v.relocate !== false, (x) => { v.relocate = x; }), true),
      field("Decline diversity questions", "Gender, ethnicity, veteran and disability questions get “prefer not to say” where the form offers it.", toggle(v.eeoDecline !== false, (x) => { v.eeoDecline = x; }), true),
      field("Resume file", file ? `${file.name} is attached to applications` : (await d.getMeta("resume")) ? "tada has your resume's text but not the file. Upload it once more under Resume above." : "Upload your resume under Resume above to have it attached automatically", file ? h("span.chip.mint", "ready") : h("span.chip.amber", "missing"), true),
      h("div", { style: "padding:.5rem 1rem 1rem" }, h("button.rec", { onclick: async () => {
        if (!v.firstName || !v.email) return toast("Add at least your first name and email", true);
        await d.setMeta("applicant", { ...v, city: settings.home?.city || v.city, country: settings.home?.country || v.country });
        toast("Applicant details saved");
      } }, "Save details"))));
}

async function answersSec() {
  const list = (await d.getMeta("answers")) || [];
  const save = async (next, msg) => { await d.setMeta("answers", next); if (msg) toast(msg); };
  return section("answers", "Applying", "When you answer a question tada doesn't know, it offers to save the answer and uses it on later forms. Long answers and ones that name the company are always marked yellow for you to check. ID numbers, date of birth, health, diversity and visa questions are never saved. Stays in this browser.",
    h("div.console",
      field("Most applications a day", "The apply queue stops you at this number, counting everything you marked as applied today. 0 means no limit.",
        h("input.input.sm", { type: "number", min: 0, style: "width:6rem", value: settings.applyLimit ?? 15, onchange: (e) => saveSettings({ applyLimit: Math.max(0, Math.round(Number(e.target.value) || 0)) }) }), true),
      list.length ? h("div.console-row", { style: "padding:.625rem 1rem" }, h("span.lbl", `${list.length} saved answer${list.length === 1 ? "" : "s"}`)) : h("div.console-row.sub", { style: "padding:.75rem 1rem" }, "No saved answers yet. Fill a form with tada, answer the yellow questions, and it will offer to save them."),
      ...list.map((x) => h("div.console-row", { style: "display:grid;grid-template-columns:1fr auto;gap:.5rem;padding:.625rem 1rem;align-items:start" },
        h("div.col", { style: "gap:.375rem" }, h("div.sub", x.q), h("textarea.input", { rows: x.a.length > 90 ? 4 : 1, value: x.a, "aria-label": x.q, onchange: async (e) => { const a = e.target.value.trim(); if (!a) { e.target.value = x.a; return; } x.a = a; await save(list, "Answer saved"); } })),
        h("button.ghost", { onclick: async () => { await save(((await d.getMeta("answers")) || []).filter((y) => y.k !== x.k), "Answer removed"); render(); } }, "Remove"))),
      list.some((x) => x.a.includes("{company}")) ? h("div.console-row.sub", { style: "padding:.625rem 1rem" }, "{company} is replaced with the name of the company you're applying to.") : ""));
}

async function telegramSec() {
  const tg = settings.telegram?.chatId ? settings.telegram : null, wa = settings.whatsapp?.apikey ? settings.whatsapp : null;
  const err = await d.getMeta("lastDigestError");
  const last = await d.getMeta("lastDigestAt");
  const intro = "One message a day with new strong matches, watchlist roles and follow-ups, on WhatsApp, Telegram or both.";
  const act = (type, okMsg) => async (e) => { e.currentTarget.disabled = true; try { await send({ type }); toast(okMsg); } catch (x) { toast(x.message, true); } render(); };
  const connected = [];
  if (wa) connected.push(field(h("span.row", h("span.dot.on"), `WhatsApp · ${wa.phone}`), "Sent through CallMeBot", h("button.ghost.danger", { onclick: act("whatsappDisconnect", "WhatsApp disconnected") }, "Disconnect"), true));
  if (tg) connected.push(field(h("span.row", h("span.dot.on"), `Telegram · ${tg.name}`), "Sent to your own bot", h("button.ghost.danger", { onclick: act("telegramDisconnect", "Telegram disconnected") }, "Disconnect"), true));
  if (connected.length) {
    connected.push(field("Send it at", last ? `Last digest ${ago(last)}` : "First digest at this time",
      h("div.row", h("input.input.sm", { type: "time", value: settings.digestTime || settings.telegram?.time || "09:00", style: "width:7rem", onchange: (e) => saveSettings({ digestTime: e.target.value }) }),
        h("button.ghost", { onclick: act("digestTest", "Sent. Check your phone.") }, "Send now")), true));
    if (err) connected.push(h("div.console-row", h("span.sub.bad", err)));
  }

  // add a channel that isn't connected yet
  let pick = !wa ? "whatsapp" : "telegram";
  const setupBox = h("div");
  const steps = (...items) => h("ol", { style: "margin:.25rem 0 .5rem;padding-left:1.25rem;font-size:13px;line-height:1.7" }, ...items.map((x) => h("li", ...[].concat(x))));
  const ext = (href, text) => h("a.link", { href, target: "_blank", rel: "noopener noreferrer" }, text);
  const drawSetup = () => {
    if (pick === "whatsapp") {
      const phone = h("input.input", { type: "tel", placeholder: "Your WhatsApp number with country code, e.g. +91 90000 00000", value: (applicant?.phone) || "" });
      const key = h("input.input", { type: "password", placeholder: "The API key CallMeBot sent you", autocomplete: "off" });
      setupBox.replaceChildren(h("div.field",
        steps(["On your phone, open ", ext("https://www.callmebot.com/blog/free-api-whatsapp-messages/", "CallMeBot's WhatsApp page"), " and add the number it shows to your contacts."],
          "Send that contact this WhatsApp message: I allow callmebot to send me messages",
          "It replies with your API key within 2 minutes. If not, CallMeBot asks you to try again after 24 hours.",
          "Enter your number and the key below, then Connect."),
        h("div.sub", "CallMeBot is a free service for personal notifications. Your digest passes through its servers on the way to WhatsApp."),
        phone, key,
        h("div", h("button.rec", { onclick: async (e) => {
          if (phone.value.replace(/\D/g, "").length < 8 || !key.value.trim()) return toast("Add your number with country code and the key", true);
          e.currentTarget.disabled = true;
          try { const r = await send({ type: "whatsappConnect", phone: phone.value, apikey: key.value }); toast(`Connected to ${r.phone}. Check WhatsApp.`); } catch (x) { toast(x.message, true); }
          render();
        } }, "Connect WhatsApp"))));
    } else {
      const token = h("input.input", { type: "password", placeholder: "Paste your bot token, e.g. 123456789:AA…", autocomplete: "off" });
      setupBox.replaceChildren(h("div.field",
        steps(["In Telegram, open ", ext("https://t.me/BotFather", "@BotFather"), ", send /newbot and answer its two questions."],
          "BotFather replies with a token. Paste it below.", "Open the link to your new bot that BotFather sent, and press Start.", "Click Connect. You'll get a confirmation message."),
        token,
        h("div", h("button.rec", { onclick: async (e) => {
          if (!/^\d+:[\w-]{20,}$/.test(token.value.trim())) return toast("That doesn't look like a bot token. It's two parts with a colon, e.g. 123456789:AA…", true);
          e.currentTarget.disabled = true;
          try { const r = await send({ type: "telegramConnect", token: token.value }); toast(`Connected to ${r.name}`); } catch (x) { toast(x.message, true); }
          render();
        } }, "Connect Telegram"))));
    }
  };
  const applicant = await d.getMeta("applicant");
  const choices = [["whatsapp", "WhatsApp"], ["telegram", "Telegram"]].filter(([k]) => (k === "whatsapp" ? !wa : !tg));
  if (choices.length) drawSetup();
  return section("phone", "Daily digest on your phone", intro,
    h("div.console", ...connected,
      choices.length ? h("div.field", h("div.lbl", connected.length ? "Add another" : "Choose where to get it"),
        h("div", seg(choices, pick, (v) => { pick = v; drawSetup(); }))) : "",
      choices.length ? setupBox : ""));
}

function locationSec() {
  const home = settings.home?.country ? settings.home : { country: guessCountry(Intl.DateTimeFormat().resolvedOptions().timeZone), city: "", guessed: true };
  const country = h("input.input", { list: "jf-countries", value: home.country || "", placeholder: "Start typing a country", autocomplete: "off" });
  const city = h("input.input", { value: home.city || "", placeholder: "Optional, e.g. Berlin" });
  const list = h("datalist", { id: "jf-countries" }, ...COUNTRY_NAMES.map((n) => h("option", { value: n })));
  const langs = h("input.input", { value: csv(home.languages), placeholder: "Optional, e.g. French, German" });
  const save = async () => {
    const c = findCountry(country.value), languages = langs.value.split(/[,\n]/).map((x) => x.trim()).filter(Boolean).map((x) => x[0].toUpperCase() + x.slice(1).toLowerCase());
    if (!c) return toast("Pick a country from the list", true);
    await saveSettings({ home: { country: c.name, city: city.value.trim(), ...(languages.length ? { languages } : {}) } }, true); await rescoreAll(d);
    toast(`Location saved: ${[city.value.trim(), c.name].filter(Boolean).join(", ")}`); render();
  };
  return section("location", "Where you live", "tada uses this to tell which remote roles are open to you (for example “Remote, APAC” for India, “Remote, EMEA” for Germany), and to treat jobs in your own country as local: no visa needed, and no penalty for the local language or work-permit wording.",
    h("div.console",
      home.guessed && home.country ? h("div.console-row", h("span.sub.warn", `Guessed from your computer's time zone: ${home.country}. Check it and save.`)) : "",
      field("Country", null, h("div", country, list)),
      field("City", "Counts as local even when a job doesn't name the country.", city),
      field("Other languages you speak", "Roles that need one of these don't lose points. English is assumed.", langs),
      h("div", { style: "padding:.25rem 1rem 1rem" }, h("button.rec", { onclick: save }, "Save location")),
      h("div.console-row", h("span.sub", "Add “Remote ", home.country || "your country", "” to a profile's locations to search remote roles open to your country."))));
}

function scheduleSec() {
  const times = h("input.input.sm", { value: settings.schedule.times.join(", "), style: "width:9rem" });
  const tz = h("input.input.sm", { value: settings.schedule.tz, style: "width:10rem" });
  const saveSched = () => {
    const t = times.value.split(",").map((x) => x.trim()).filter(Boolean);
    if (!t.every((x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x))) return toast("Times look like 12:00 or 08:30", true);
    try { new Intl.DateTimeFormat("en", { timeZone: tz.value.trim() }); } catch { return toast("Unknown time zone", true); }
    saveSettings({ schedule: { ...settings.schedule, times: t, tz: tz.value.trim() } });
  };
  times.onchange = saveSched; tz.onchange = saveSched;
  return section("schedule", "Schedule", "Runs need Chrome open. If the computer was off at a run time, one catch-up run starts when Chrome opens.",
    h("div.console",
      field("Run at", "24-hour times, comma separated", times, true),
      field("Time zone", null, tz, true),
      field("Scheduled runs", null, toggle(!settings.schedule.paused, (v) => saveSettings({ schedule: { ...settings.schedule, paused: !v } })), true),
      field("Notify for roles scoring at least", null, h("input.input.sm", { type: "number", value: settings.notifyMinScore, style: "width:5rem", onchange: (e) => saveSettings({ notifyMinScore: Number(e.target.value) || 0 }) }), true)));
}

const WEIGHT_LABEL = { titleExact: "Title matches a keyword", titlePartial: "Title partly matches", modeMatch: "Visa or remote fits", boostEach: "Each boost word", boostMax: "Boost words cap",
  senior: "Senior title", noSponsorship: "Sponsorship refused", language: "Other language required", excludePhrase: "Unwanted requirement", belowSalary: "Salary below minimum", regionRemote: "Remote, region only",
  repliedBefore: "Company replied to you before", coldCompany: "Company never replied (3+ tries)", strongTitle: "Title type that gets replies", deadTitle: "Title type that never gets replies", watchlist: "Company on your watchlist", licensedSponsor: "Company on a visa sponsor register", visaPayClears: "Pay clears the visa limit", visaPayBelow: "Pay is under the visa limit", likeSeed: "Like a JD you added", likeShortlisted: "Like a role you shortlisted or applied to" };
function scoringSec() {
  return section("scoring", "Scoring", "Points each signal adds or removes. Saved roles are scored again when you change one.",
    h("div.console", ...Object.entries(settings.weights).map(([k, v]) =>
      field(WEIGHT_LABEL[k] || k, null, h("input.input.sm.mono", { type: "number", value: v, style: "width:4.5rem;text-align:center", onchange: (e) => saveSettings({ weights: { ...settings.weights, [k]: Number(e.target.value) || 0 } }, true).then(() => rescoreAll(d)) }), true))),
    h("div", h("button.ghost", { onclick: async () => { await saveSettings({ weights: { ...DEFAULT_WEIGHTS } }); await rescoreAll(d); render(); } }, icon("refresh"), "Reset to defaults")));
}

async function boardsSec() {
  const boards = await d.getBoards();
  const out = h("div.col");
  const name = h("input.input.sm", { placeholder: "Company", style: "flex:1" });
  const slug = h("input.input.sm", { placeholder: "board slug", style: "flex:1" });
  let kind = "greenhouse";
  return section("boards", `Company career boards · ${boards.length}`, "The slug is the part of the careers address after boards.greenhouse.io/, jobs.ashbyhq.com/, jobs.lever.co/ or apply.workable.com/.",
    h("div.console",
      h("div.console-top", { style: "flex-wrap:wrap;padding:.75rem" }, name, seg(Object.keys(KINDS).map((k) => [k, k[0].toUpperCase() + k.slice(1)]), kind, (v) => { kind = v; }), slug,
        h("button.ghost", { onclick: async () => {
          if (!name.value.trim() || !/^[\w.-]+$/.test(slug.value.trim())) return toast("Add a company and a valid slug", true);
          await d.replaceBoards([...boards, { name: name.value.trim(), kind, slug: slug.value.trim(), enabled: true }]); toast("Board added"); render();
        } }, icon("plus"), "Add")),
      h("details", { style: "box-shadow:inset 0 1px 0 rgb(var(--hair)/.07)" }, h("summary.sub", { style: "padding:.625rem 1rem;cursor:pointer" }, "Show all boards"),
        ...boards.map((b) => h("div.console-row", h("span.grow.trunc", { style: "font-size:13px" }, b.name), b.enabled === false ? h("span.chip.faint", { title: b.goneAt ? "This page was missing three runs in a row, so tada stopped checking it" : "Not searched" }, b.goneAt ? "page gone, off" : "off") : "", h("span.mono.faint", `${b.kind}/${b.slug}`),
          b.enabled === false ? h("button.ghost", { onclick: async () => { await d.replaceBoards(boards.map((x) => { if (x.id !== b.id) return x; const { misses, goneAt, ...rest } = x; return { ...rest, enabled: true }; })); render(); } }, "Turn on") : "",
          h("button.icon-btn", { "aria-label": `Remove ${b.name}`, onclick: async () => { await d.replaceBoards(boards.filter((x) => x.id !== b.id)); render(); } }, icon("x")))))),
    h("div.row",
      h("button.ghost", { onclick: async (e) => {
        e.currentTarget.disabled = true; const http = createHttp(); let ok = 0; const bad = [];
        for (const [i, b] of boards.entries()) {
          out.replaceChildren(h("div.sub", `Checking ${i + 1} of ${boards.length}…`));
          try { await KINDS[b.kind](http, b); ok++; } catch (err) { bad.push([b, err.message]); }
        }
        out.replaceChildren(h("div.banner" + (bad.length ? ".warn" : ""), `${ok} boards answered.${bad.length ? ` ${bad.length} didn't:` : ""}`),
          ...bad.map(([b, m]) => h("div.row.sub", h("span.grow", `${b.name} (${b.kind}/${b.slug}): ${m}`),
            h("button.ghost", { onclick: async (ev) => { const cur = await d.getBoards(); await d.replaceBoards(cur.filter((x) => x.id !== b.id)); ev.currentTarget.closest(".row").remove(); } }, "Remove"))));
      } }, icon("refresh"), "Check all boards"),
      h("button.ghost", { onclick: async () => { if (confirm("Replace your list with the default boards?")) { await d.replaceBoards(SEED_BOARDS); render(); } } }, "Restore default list")),
    out);
}

async function appliedSec() {
  const applied = await d.getApplied();
  const profile = (await d.getProfiles()).find((p) => p.active) || (await d.getProfiles())[0];
  const stats = historyStats(applied, profile);
  const withOutcome = applied.some((a) => a.outcome && a.outcome !== "pending");
  const file = h("input", { type: "file", accept: ".xlsx,.xls,.csv", hidden: true, onchange: async () => {
    const f = file.files[0]; if (!f) return;
    try {
      const rows = parseTracker(/\.csv$/i.test(f.name) ? await f.text() : await f.arrayBuffer(), f.name);
      await d.replaceApplied(rows); await rescorePersonal(d);
      const pos = rows.filter((r) => r.outcome === "positive").length;
      toast(`${rows.length} applications loaded${pos ? `, ${pos} with a reply or interview` : ""}`); render();
    } catch (e) { toast(e.message, true); }
  } });
  const pct = (x) => `${Math.round(x * 100)}%`;
  const replied = [...stats.companies].filter(([, e]) => e.pos).length;
  return section("applied", "Past applications", "Upload your tracker: Excel or CSV with a Company column, a Role (or Title / Position) column and, if you have one, a Status column. Roles you've applied to are skipped, and tada learns which companies and kinds of titles get you replies.",
    h("div.console",
      field(applied.length ? `${applied.length} applications` : "Nothing uploaded", applied.length ? (withOutcome ? `${stats.positives} got a reply, assessment or interview (${pct(stats.rate)}) · ${replied} companies replied` : "No Status column found, so only skipping is on") : null,
        h("div.row", file, h("button.ghost", { onclick: () => file.click() }, icon("up"), applied.length ? "Replace" : "Upload"), applied.length ? h("button.ghost.danger", { onclick: async () => { await d.replaceApplied([]); await rescorePersonal(d); render(); } }, "Clear") : ""), true),
      withOutcome && stats.keywords.length ? h("div.field", h("div.lbl", `What gets replies, by title (${profile.name})`),
        h("div", { style: "display:grid;grid-template-columns:1fr auto auto;gap:.25rem 1rem;font-size:13px" },
          h("span.sub", "Title type"), h("span.sub", "Applied"), h("span.sub", "Replied"),
          ...stats.keywords.flatMap((k) => [h("span", k.kw), h("span.mono.muted", String(k.apps)),
            h("span.mono" + (k.apps >= 15 && k.pos >= 2 && k.rate >= 1.5 * stats.rate ? ".ok" : k.apps >= 30 && !k.pos ? ".bad" : ".muted"), `${k.pos} · ${pct(k.rate)}`)])),
        h("div.sub", "Green title types get +1 on new roles, red ones (30+ applications, no reply) get −1. Companies that replied before get +2; ones with 3+ applications and no reply get −1.")) : ""));
}

async function sheetSec() {
  const { sheetUrl } = await chrome.storage.local.get("sheetUrl");
  const last = await d.getMeta("lastSyncAt"), err = await d.getMeta("lastSyncError");
  const act = (type, okMsg) => async (e) => { e.currentTarget.disabled = true; try { await send({ type }); toast(okMsg); } catch (x) { toast(x.message, true); } render(); };
  return section("sheet", "Google Sheet", "Optional. Status and Notes edits sync both ways after every run.",
    h("div.console", sheetUrl
      ? field(h("span.row", h("span.dot.on"), "Connected"), `Last synced ${ago(last)}`, h("div.row", link(sheetUrl, "Open"), h("button.ghost", { onclick: act("syncNow", "Synced") }, icon("refresh"), "Sync"), h("button.ghost.danger", { onclick: act("disconnectSheet", "Disconnected. The sheet stays in your Drive.") }, "Disconnect")), true)
      : field("Not connected", "Creates a sheet in your Google Drive. The extension can only see sheets it created.", h("button.rec", { onclick: act("connectSheet", "Sheet created") }, "Connect"), true),
      err ? h("div.console-row", h("span.sub.bad", err)) : ""));
}

function backupSec() {
  const file = h("input", { type: "file", accept: ".json", hidden: true, onchange: async () => {
    try {
      const obj = JSON.parse(await file.files[0].text());
      const errs = validateBackup(obj); if (errs.length) return toast(errs.join("; "), true);
      if (!confirm(`Replace everything here with this backup (${(obj.jobs || []).length} roles, ${(obj.profiles || []).length} profiles)?`)) return;
      await importBackup(d, obj); await repairSaved(d); await send({ type: "settingsChanged" }).catch(() => {}); toast("Backup restored"); setTimeout(() => location.reload(), 600);
    } catch (e) { toast(`Couldn't read that file: ${e.message}`, true); }
  } });
  return section("backup", "Backup", null,
    h("div.console", field("Everything in one file", "Profiles, settings, roles, statuses and notes. Use it to move to another computer.",
      h("div.row", file, h("button.ghost", { onclick: async () => {
        const blob = new Blob([JSON.stringify(await exportBackup(d))], { type: "application/json" });
        h("a", { href: URL.createObjectURL(blob), download: `tada-backup-${new Date().toISOString().slice(0, 10)}.json` }).click();
      } }, icon("down"), "Download"), h("button.ghost", { onclick: () => file.click() }, icon("up"), "Restore")), true)));
}

function appearanceSec() {
  const cur = (() => { try { return localStorage.getItem("jf.theme") || "auto"; } catch { return "auto"; } })();
  return section("appearance", "Appearance", null, h("div.console", field("Theme", "Auto follows Chrome.", seg([["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]], cur, (v) => jfTheme.set(v)), true)));
}

const NAV = [["location", "Location"], ["registers", "Visa check"], ["profiles", "Profiles"], ["resume", "Resume"], ["applicant", "Applicant details"], ["answers", "Applying"], ["status", "Automatic status"], ["phone", "Phone digest"], ["watchlist", "Watchlist"], ["likes", "Roles like this"], ["sources", "Sources"], ["schedule", "Schedule"], ["scoring", "Scoring"], ["boards", "Company boards"], ["applied", "Past applications"], ["sheet", "Google Sheet"], ["backup", "Backup"], ["appearance", "Appearance"]];

async function render() {
  settings = await getSettings(d);
  const y = scrollY;
  app.replaceChildren(
    h("header.hdr.page", { style: "padding-top:1rem;padding-bottom:1.25rem" },
      tada, h("a.wordmark", { href: "dashboard.html" }, "tada"), h("span.sub", { style: "margin-left:.25rem" }, "settings"), h("div.grow"),
      h("a.ghost", { href: "dashboard.html" }, "Dashboard", icon("arrow")), themeButton()),
    h("main.page.settings",
      h("nav.snav", ...NAV.map(([id, t]) => h("a", { href: `#${id}` }, t))),
      h("div", locationSec(), await registersSec(), await profilesSec(), await resumeSec(), await applicantSec(), await answersSec(), statusSec(), await telegramSec(), watchSec(), await likesSec(), await sourcesSec(), scheduleSec(), scoringSec(), await boardsSec(), await appliedSec(), await sheetSec(), backupSec(), appearanceSec())),
    scrim, drawer);
  scrollTo(0, y);
}

(async () => { d = await db; gmailState = await d.getMeta("gmailState"); await render(); })().catch((e) => app.replaceChildren(h("div.banner.err", { style: "margin:1rem" }, String(e.message || e))));
