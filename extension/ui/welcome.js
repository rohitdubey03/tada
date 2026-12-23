// First run: what you're looking for, where, then live results while you wait.
import { db, h, icon, send, toast, seg, toggle, themeButton, scoreTone } from "./common.js";
import { mascot } from "./mascot.js";
import { profileFromAnswers, guessRole, POPULAR } from "../src/core/welcome.js";
import { COUNTRY_NAMES } from "../src/core/places.js";
import { extractSkills } from "../src/core/skills.js";
import { filterJobs } from "../src/ui/viewmodel.js";

const app = document.getElementById("app");
const face = mascot("happy", 96);
const POPULAR_PLACES = ["United Kingdom", "Germany", "Netherlands", "Ireland", "Canada", "United States", "Australia", "United Arab Emirates", "Singapore", "Spain", "Portugal", "Poland"];
const LEVELS = [["early", "Early career"], ["mid", "Mid"], ["senior_plus", "Senior +"], ["any", "Any"]];
let d, step = 0, timer = 0, profileId;
const a = { roles: "", level: "any", home: "", remote: true, local: true, abroad: false, countries: [], linkedin: true };

const next = (label, onclick, disabled) => h("button.primary", { onclick, disabled }, label, icon("arrow", 14));
const back = (to) => h("button.ghost", { onclick: () => { step = to; render(); } }, "Back");
const dots = () => h("div.wdots", { "aria-label": `Step ${step + 1} of 3` }, ...[0, 1, 2].map((i) => h("i" + (i <= step ? ".on" : ""))));
const card = (title, sub, ...kids) => h("section.wcard.in", h("div.whead", face, h("h1", title), h("p.sub", sub)), ...kids);

function whatStep() {
  face.mood("idle");
  const go = () => { if (!a.roles.trim()) { toast("Type a role first, or use your resume.", true); return; } step = 1; render(); };
  const input = h("input.input.wbig", { value: a.roles, placeholder: "e.g. Data Analyst", "aria-label": "Role", autofocus: true,
    oninput: (e) => { a.roles = e.target.value; }, onkeydown: (e) => { if (e.key === "Enter") go(); } });
  const file = h("input", { type: "file", accept: ".pdf,.docx,.txt,.md", hidden: true, onchange: async () => {
    const f = file.files[0]; if (!f) return;
    try {
      const { resumeText } = await import("../src/resume.js");
      const buf = await f.arrayBuffer();
      const text = await resumeText(buf.slice(0), f.name);
      if (!text.trim()) throw new Error("That file had no readable text.");
      await d.setMeta("resume", { name: f.name, text, uploadedAt: new Date().toISOString() });
      await d.setMeta("resumeFile", { name: f.name, type: f.type || "application/pdf", data: buf });
      a.resume = { name: f.name, skills: extractSkills(text).length };
      const role = guessRole(text);
      if (role && !a.roles.trim()) a.roles = role;
      toast(role ? `Read it. Looks like ${role}; change it if that's wrong.` : "Read it. Now type the role you want."); render();
    } catch (e) { toast(String(e.message || e), true); }
  } });
  return card("What job are you after?", "Any profession. Add more than one with commas.",
    input,
    h("div.wchips", ...POPULAR.map((r) => h("button.chip", { onclick: () => { a.roles = r; render(); } }, r))),
    h("div.col", h("span.lbl", "Your level"), seg(LEVELS, a.level, (v) => { a.level = v; }, ".full")),
    h("div.wresume", file, a.resume ? h("div.grow", h("div.lbl", a.resume.name), h("div.sub", `${a.resume.skills} skills found. Every role will show how well it fits.`))
      : h("div.grow", h("div.lbl", "Have a resume handy?"), h("div.sub", "tada fills this in and shows a fit % on every role. It stays in this browser.")),
      h("button.ghost", { onclick: () => file.click() }, icon("up"), a.resume ? "Change" : "Use my resume")),
    h("div.wfoot", dots(), next("Next", go)));
}

function whereStep() {
  face.mood("idle");
  const pick = (k, title, sub) => h("button.wpick" + (a[k] ? ".on" : ""), { "aria-pressed": String(a[k]), onclick: () => { a[k] = !a[k]; render(); } },
    h("span.tick", a[k] ? icon("check") : ""), h("div.grow", h("div.lbl", title), h("div.sub", sub)));
  const places = [...new Set([...POPULAR_PLACES, ...a.countries])].filter((c) => c !== a.home);
  return card("Where would you work?", "Pick all that apply. This decides which roles count as open to you.",
    h("label.wrow", h("span.lbl.grow", "I live in"), h("select.input.sm", { onchange: (e) => { a.home = e.target.value; render(); } },
      a.home ? "" : h("option", { value: "" }, "Choose"), ...COUNTRY_NAMES.map((c) => h("option", { value: c, selected: c === a.home }, c)))),
    pick("remote", "Remote", a.home ? `Only roles that hire people in ${a.home}` : "Roles that hire from your country"),
    pick("local", a.home ? `In ${a.home}` : "In my country", "Office or hybrid, no visa needed"),
    pick("abroad", "Abroad", "Roles that sponsor a visa or help you relocate rank higher"),
    a.abroad ? h("div.wchips", ...places.map((c) => h("button.chip" + (a.countries.includes(c) ? ".mint" : ""), { "aria-pressed": String(a.countries.includes(c)),
      onclick: () => { a.countries = a.countries.includes(c) ? a.countries.filter((x) => x !== c) : [...a.countries, c]; render(); } }, c)),
      h("select.input.sm", { "aria-label": "Another country", onchange: (e) => { a.countries = [...a.countries, e.target.value]; render(); } }, h("option", { value: "" }, "Another…"),
        ...COUNTRY_NAMES.filter((c) => !places.includes(c) && c !== a.home).map((c) => h("option", { value: c }, c)))) : "",
    h("div.wrow", h("div.grow", h("div.lbl", "Also search LinkedIn"), h("div.sub", "The biggest source. Its terms don't allow automated searches, and it may block your network for a while. Turn it off to play safe.")),
      toggle(a.linkedin, (v) => { a.linkedin = v; }, "Also search LinkedIn")),
    h("div.wfoot", back(0), dots(), next("Find my jobs", start)));
}

async function start(e) {
  let p;
  try { p = profileFromAnswers(a); } catch (err) { toast(err.message, true); return; }
  if (e?.currentTarget) e.currentTarget.disabled = true;
  const old = (await d.getProfiles())[0];
  p.id = profileId = old?.id || p.id;   // replaces the starter profile
  const s = (await d.getMeta("settings")) || {};
  await d.setMeta("settings", { ...s, linkedinEnabled: a.linkedin, home: { ...(s.home || {}), country: a.home, guessed: false } });
  await d.putProfile(p);
  await d.setMeta("profileReviewed", true); await d.setMeta("welcomed", true);
  await send({ type: "cancelRun" });   // came back and changed something: start over with the new answers
  await send({ type: "settingsChanged" });
  await send({ type: "runNow", days: 14 });
  step = 2; render();
}

const SEARCHING = ["Reading company career pages", "Checking who's open to you", "Looking for visa wording", "Merging duplicates"];
function liveStep() {
  const title = h("h1", "Searching for you"), sub = h("p.sub", ""), bar = h("i", { style: "width:2%" }), list = h("div.wlist"), foot = h("div.wfoot");
  const shown = new Set(); let tick = 0;
  const poll = async () => {
    const s = await send({ type: "getStatus" }).catch(() => ({}));
    const run = s.active || s.last, ps = Object.values(run?.perSource || {});
    const total = ps.reduce((x, p) => x + p.queued, 0), done = ps.reduce((x, p) => x + p.done, 0);
    const jobs = filterJobs(await d.allJobs(), {});
    bar.style.width = `${s.active ? Math.max(2, Math.round((done / Math.max(1, total)) * 100)) : 100}%`;
    face.mood(s.active ? "searching" : "idle");
    title.textContent = jobs.length ? `${jobs.length} role${jobs.length === 1 ? "" : "s"} so far` : s.active ? "Searching for you" : "Nothing matched yet";
    sub.textContent = s.active ? `${SEARCHING[Math.floor(tick++ / 3) % SEARCHING.length]} · ${done} of ${total} searches done`
      : jobs.length ? "That's everything posted in the last two weeks."
      : (run?.summary?.failures?.length ? "Some sites didn't answer. Check your connection, or try again in a few minutes." : "Nothing posted in the last two weeks. Try a broader title, or add a country.");
    list.replaceChildren(...jobs.slice(0, 4).map((j) => {
      const isNew = !shown.has(j.key); shown.add(j.key);
      const why = (j.breakdown || []).filter((b) => b.points > 0).slice(0, 2).map((b) => b.signal).join(" · ");
      return h("div.wjob" + (isNew ? ".in" : ""), h("span.score." + scoreTone(j.score), String(j.score)),
        h("div.grow", h("div.lbl.trunc", j.title), h("div.sub.trunc", [j.company, j.location].filter(Boolean).join(" · ")), why ? h("div.sub.trunc.ok", why) : ""));
    }));
    if (jobs.length && !poll.popped) { poll.popped = true; face.mood("happy", 2400); }
    const empty = !s.active && !jobs.length;
    foot.replaceChildren(h("button.ghost", { onclick: () => { step = 0; render(); } }, "Change answers"), dots(),
      empty ? "" : next(jobs.length ? "Show me around" : "Look around while it searches", () => { location.href = "dashboard.html#tour"; }));
    if (step === 2) timer = setTimeout(poll, s.active ? 1500 : 5000);
  };
  poll();
  return h("section.wcard.in", h("div.whead", face, title, sub), h("div.bar", bar), list, h("p.sub", { style: "text-align:center" }, "Keep Chrome open. You can leave this page; the search carries on."), foot);
}

function render() {
  clearTimeout(timer);
  document.querySelector(".toast.bad")?.remove();
  app.replaceChildren(h("header.hdr.page", { style: "padding-top:1rem" }, h("span.wordmark.grow", "tada"),
    step < 2 ? h("button.ghost", { onclick: async () => { await d.setMeta("welcomed", true); location.href = "settings.html#profiles"; } }, "Set it up myself") : "", themeButton()),
    h("main", [whatStep, whereStep, liveStep][step]()));
  if (step === 0) app.querySelector(".wbig")?.focus();
}

(async () => {
  d = await db;
  const s = (await d.getMeta("settings")) || {};
  a.home = COUNTRY_NAMES.includes(s.home?.country) ? s.home.country : "";
  a.linkedin = s.linkedinEnabled !== false;
  render();
})().catch((e) => app.replaceChildren(h("div.banner.err", { style: "margin:1rem" }, String(e.message || e))));
