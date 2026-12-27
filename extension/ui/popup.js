import { db, h, icon, send, ago, toast, seg, themeButton, SOURCE_LABEL } from "./common.js";
import { mascot } from "./mascot.js";
import { followUpDue } from "../src/core/personal.js";
import { needsWelcome } from "../src/core/welcome.js";
import { runProblems } from "../src/ui/viewmodel.js";
import { currentItem } from "../src/core/applyqueue.js";
import { isFresh } from "../src/core/fresh.js";
import { hideClosed, hideOff } from "../src/core/closed.js";

const app = document.getElementById("app");
const tada = mascot("idle", 34);
const header = h("header.hdr", tada, h("span.wordmark.grow", "tada"), themeButton(),
  h("button.icon-btn", { title: "Settings", "aria-label": "Settings", onclick: () => chrome.runtime.openOptionsPage() }, icon("gear")));
const main = h("main");
app.append(header, main);
let wasRunning = null;
let range = "";
const RANGES = [["", "Since last"], ["1", "24 h"], ["3", "3 days"], ["7", "7 days"]];

async function counts() {
  const jobs = await (await db).allJobs(), runs = await (await db).getRuns(1);
  const c = { new: 0, clicked: 0, applied: 0 };
  for (const j of jobs) if (!j.hardFail?.length && !hideClosed(j) && !hideOff(j) && c[j.status] !== undefined && (j.status !== "new" || isFresh(j, runs))) c[j.status]++;
  for (const j of jobs) if (["assessment", "interview", "offer"].includes(j.status)) c.applied++;
  const days = ((await (await db).getMeta("settings")) || {}).followUpDays ?? 7;
  c.followUp = jobs.filter((j) => followUpDue(j, Date.now(), days) != null).length;
  return c;
}

// fill the application form in the current tab: works on any site, because the user picked this tab
async function fillThisPage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https?:/.test(tab.url || "")) { toast("Open the application form in this tab first."); return; }
  await send({ type: "allowFillTab", tabId: tab.id });
  const run = async (target) => {
    await chrome.scripting.executeScript({ target, files: ["content/autofill.js"] });
    return chrome.scripting.executeScript({ target, func: () => {
      const p = globalThis.__tadaPage;
      if (!p) return "none";
      if (document.querySelectorAll("input:not([type=hidden]), select, textarea").length < 2) return "noform";
      p.fill(); return "filling";
    } });
  };
  let res;
  try { res = await run({ tabId: tab.id, allFrames: true }); } catch { try { res = await run({ tabId: tab.id }); } catch (e) { toast(`Couldn't open this page: ${e.message}`); return; } }
  if (res.some((r) => r.result === "filling")) { toast("Filling. Check the yellow fields, then submit yourself."); setTimeout(() => window.close(), 1800); }
  else toast("No application form on this page yet. Click Apply on the job page, then try again.");
}

async function render() {
  const s = await send({ type: "getStatus" });
  const d = await db;
  if (needsWelcome({ welcomed: await d.getMeta("welcomed"), runs: s.last ? 1 : 0, reviewed: await d.getMeta("profileReviewed") })) {
    tada.mood("happy");
    main.replaceChildren(h("section.console", h("div.empty", { style: "padding:2rem 1.25rem" }, h("div.h-sec", "Let's find you a job"), h("div.sub", "Two quick questions, then tada starts looking."),
      h("button.primary", { style: "margin-top:.5rem", onclick: () => chrome.tabs.create({ url: "ui/welcome.html" }) }, "Get started", icon("arrow", 14)))));
    return;
  }
  const run = s.active || s.last;
  const c = await counts();
  const running = !!s.active;
  const ps = running ? Object.values(s.active.perSource) : [];
  const total = ps.reduce((a, p) => a + p.queued, 0), done = ps.reduce((a, p) => a + p.done, 0);
  const found = ps.reduce((a, p) => a + p.newJobs, 0);
  const fails = run ? runProblems(run).problems : [];

  const queue = await d.getMeta("applyQueue"), now = currentItem(queue);
  const move = (result) => async () => { await send({ type: "queueNext", key: now.key, result }); window.close(); };
  const [tab] = now ? [] : await chrome.tabs.query({ active: true, currentWindow: true });
  const role = tab?.id && /^https?:/.test(tab.url || "https:") ? (await send({ type: "pageRole", tabId: tab.id, url: tab.url }).catch(() => null))?.role : null;
  const pick = (status) => async () => { await send({ type: "decideRole", key: role.key, status }); render(); };
  tada.mood(running ? "searching" : "idle");
  if (wasRunning && !running && (run?.summary?.newJobs || 0) > 0) tada.mood("happy", 2400);
  wasRunning = running;
  main.replaceChildren(
    h("div", { style: "display:contents" },
      h("section.console",
        h("div.console-top",
          h("div.grow",
            h("div.row", h("span.dot" + (running ? ".on" : "")), h("span.lbl.trunc", running ? "Searching" : "Ready"),
              h("span.mono.faint", running ? `${Math.round((done / Math.max(total, 1)) * 100)}%` : "")),
            h("div.sub.trunc", running ? `${found} new so far · ${s.queued} steps left` : run ? `Last run ${ago(run.finishedAt || run.startedAt)} · ${run.summary?.newJobs ?? 0} new` : "No runs yet")),
          running ? h("button.rec.stop", { onclick: async () => { await send({ type: "cancelRun" }); toast("Run stopped. Roles found so far stay."); render(); } }, h("span", { style: "width:8px;height:8px;border-radius:2px;background:currentColor" }), "Stop")
            : h("button.rec", { onclick: async () => { const r = await send({ type: "runNow", days: range ? Number(range) : undefined }); toast(r?.queued ? "A run is going. This search starts right after it." : r?.running ? "Already searching. You can close this." : "Searching. You can close this."); render(); } }, icon("play", 12), "Run")),
        running ? h("div.console-row", { style: "display:grid;gap:.5rem;padding:.625rem .875rem" },
          h("div.bar", h("i", { style: `width:${Math.round((done / Math.max(total, 1)) * 100)}%` })),
          ...ps.filter((p) => p.done < p.queued).slice(0, 4).map((p) => h("div.row.sub", h("span.grow.trunc", SOURCE_LABEL[p.source] || p.source), h("span.mono", `${p.done}/${p.queued}`), p.newJobs ? h("span.chip.mint", `${p.newJobs} new`) : "")),
          ps.filter((p) => p.done >= p.queued).length ? h("div.sub", `${ps.filter((p) => p.done >= p.queued).length} of ${ps.length} sources done`) : "")
          : h("div.console-row", { style: "display:grid;gap:.375rem;padding:.625rem .75rem .75rem" }, h("span.sub", { style: "padding-left:.125rem" }, "Run looks back"), seg(RANGES, range, (v) => { range = v; }, ".full"))),
      h("section.row", { style: "gap:.5rem" },
        ...[["new", "New", ""], ["clicked", "Opened", ""], ["applied", "Applied", "ok"]].map(([k, label, tone]) =>
          h("div.tile.grow", k === "new" ? { title: "Found by the latest run, not opened yet" } : {}, h("div.mono" + (tone ? "." + tone : ""), { style: "font-size:20px;font-weight:600" }, c[k]), h("div.sub", label)))),
      now ? h("section.console", h("div.console-row", { style: "display:grid;gap:.5rem;padding:.75rem .875rem" }, h("div", h("div.lbl", `Applying ${queue.pos + 1} of ${queue.items.length}`), h("div.sub.trunc", `${now.title} · ${now.company}`)),
        h("div.row", { style: "gap:.375rem;flex-wrap:wrap" }, h("button.rec", { onclick: () => send({ type: "queueOpen" }).then(() => window.close()) }, "Open the form"), h("button.ghost", { onclick: move("applied") }, "I applied, next"), h("button.ghost", { onclick: move("skipped") }, "Skip")))) : "",
      role && ["new", "clicked", "shortlisted", "skip"].includes(role.status) ? h("section.console", h("div.console-row", { style: "display:grid;gap:.5rem;padding:.75rem .875rem" }, h("div", h("div.lbl", { shortlisted: "Shortlisted", skip: "Hidden from your list" }[role.status] || "Interested in this one?"), h("div.sub.trunc", `${role.title} · ${role.company}`)),
        h("div.row", { style: "gap:.375rem" }, ...(["shortlisted", "skip"].includes(role.status) ? [h("button.ghost", { onclick: pick("clicked") }, icon("undo"), "Undo")] : [h("button.rec", { title: "Alt+S on the job's page", onclick: pick("shortlisted") }, icon("mark", 13), "Shortlist"), h("button.ghost", { title: "Alt+X on the job's page", onclick: pick("skip") }, "Not for me")])))) : "",
      c.followUp ? h("button.banner.warn", { style: "text-align:left;cursor:pointer;display:flex;gap:.5rem;align-items:center", onclick: () => send({ type: "openDashboard", view: "#followup" }).then(() => window.close()) },
        icon("bell", 14), `${c.followUp} application${c.followUp > 1 ? "s" : ""} to follow up`) : "",
      fails.length && !running ? h("div.banner.warn", `${fails.length} source problem${fails.length > 1 ? "s" : ""} last run. See Runs in the dashboard.`) : "",
      h("button.primary", { onclick: () => send({ type: "openDashboard" }).then(() => window.close()) }, "Open dashboard", icon("arrow", 14)),
      h("button.ghost", { style: "justify-content:center;height:2.375rem", title: "Fills the application form open in this tab, on any site", onclick: () => fillThisPage().catch((e) => toast(String(e.message || e))) }, icon("check", 14), "Fill this page")),
  );
  if (running) setTimeout(render, 2500);
}
render().catch((e) => app.replaceChildren(h("div.banner.err", { style: "margin:1rem" }, String(e.message || e))));
