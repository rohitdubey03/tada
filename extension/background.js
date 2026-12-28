// Service worker: schedules runs, drives them in short ticks, notifies, syncs the sheet.
import { openDb } from "./src/store/db.js";
import { createHttp } from "./src/sources/http.js";
import { SOURCES } from "./src/sources/index.js";
import { tick, getSettings, cancelRun, requestRun, takePendingRun, endStalled } from "./src/run/orchestrator.js";
import { nextRunTimes, missedRun } from "./src/run/schedule.js";
import { updateBoards } from "./src/run/boardlist.js";
import { starterFor } from "./src/core/defaults.js";
import { guessCountry, countryIn } from "./src/core/places.js";
import { validateProfile } from "./src/core/profile.js";
import * as sheets from "./src/sync/sheets.js";
import { markClicked, markApplied, matchApplied } from "./src/core/applied.js";
import { isWatched, followUpDue } from "./src/core/personal.js";
import { refreshRegisters } from "./src/sync/registers.js";
import { buildDigest, findChatId, sendTelegram } from "./src/sync/telegram.js";
import { sendWhatsApp, normPhone } from "./src/sync/whatsapp.js";
import { decide, canDecide, samePage } from "./src/core/triage.js";
import { rescorePersonal, rescoreAll, repairSaved } from "./src/run/rescore.js";
import { applyMails, undoMail, pollFeed } from "./src/sync/gmail.js";
import { postedDays } from "./src/core/fresh.js";
import { hideOff } from "./src/core/closed.js";
import { withApplyLink } from "./src/core/direct.js";
import { formUrl, applyVia, startQueue, currentItem, finishItem, stopQueue } from "./src/core/applyqueue.js";
import { rememberAnswers, findAnswer, canRemember } from "./src/core/answers.js";
import { needsWelcome } from "./src/core/welcome.js";
import { fillAllowed, ATS_HOST } from "./src/core/fillhosts.js";

let dbp;
const db = () => (dbp ||= openDb());

let http, httpDelay;
async function deps(trigger = "manual") {
  const settings = await getSettings(await db());
  // One http client per worker lifetime so LinkedIn pacing holds across ticks.
  if (!http || httpDelay !== settings.linkedinDelaySec) { http = createHttp({ delays: { "linkedin.com": settings.linkedinDelaySec * 1000 } }); httpDelay = settings.linkedinDelaySec; }
  // every source runs; LinkedIn is the one that can be switched off (its terms, and blocking risk)
  const sources = Object.fromEntries(Object.entries(SOURCES).filter(([id]) => id !== "linkedin" || settings.linkedinEnabled !== false));
  return { sources, http, now: () => Date.now(), clock: () => Date.now(), trigger };
}

async function firstRunSetup() {
  const d = await db();
  const saved = (await d.getMeta("settings")) || {};
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  // first guess at where the user lives, from the computer's time zone; they confirm it in Settings
  if (!saved.home) {
    const fresh = !Object.keys(saved).length;
    await d.setMeta("settings", { ...saved, home: { country: guessCountry(tz), city: "", guessed: true }, ...(fresh ? { schedule: { ...(await getSettings(d)).schedule, tz } } : {}) });
  }
  const home = ((await d.getMeta("settings")) || {}).home;
  if ((await d.getProfiles()).length === 0) {
    const r = validateProfile(starterFor(home));
    if (r.ok) await d.putProfile({ ...r.profile, active: true });
  }
  await updateBoards(d);
}

// installed but never set up: don't search with the starter profile
async function isNew() {
  const d = await db();
  return needsWelcome({ welcomed: await d.getMeta("welcomed"), runs: (await d.getRuns(1)).length, reviewed: await d.getMeta("profileReviewed") });
}

async function scheduleAlarms() {
  const s = await getSettings(await db());
  for (const a of await chrome.alarms.getAll()) if (a.name.startsWith("run@")) await chrome.alarms.clear(a.name);
  if (s.telegram?.chatId || s.whatsapp?.apikey) {
    const [when] = nextRunTimes([s.digestTime || s.telegram?.time || "09:00"], s.schedule.tz, Date.now());
    chrome.alarms.create("digest", { when, periodInMinutes: 1440 });
  } else chrome.alarms.clear("digest");
  if (s.schedule.paused) return;
  const whens = nextRunTimes(s.schedule.times, s.schedule.tz, Date.now());
  s.schedule.times.forEach((t, i) => chrome.alarms.create(`run@${t}`, { when: whens[i], periodInMinutes: 1440 }));
  const runs = await (await db()).getRuns(1);
  const last = runs[0] ? Date.parse(runs[0].startedAt) : null;
  if (missedRun(last, s.schedule.times, s.schedule.tz, Date.now())) await begin("catch-up");
}

async function rearm(name) {
  const s = await getSettings(await db()), time = name === "digest" ? s.digestTime || s.telegram?.time || "09:00" : name.slice(4);
  const [when] = nextRunTimes([time], s.schedule.tz, Date.now() + 60000);
  chrome.alarms.create(name, { when, periodInMinutes: 1440 });
}

// one start at a time: a scheduled run and a click landing together must not make two runs
let starting = Promise.resolve();
function begin(trigger, opts = {}) {
  const p = starting.then(async () => {
    const r = await requestRun(await db(), await deps(trigger), opts);
    await resume();
    return r;
  });
  starting = p.catch(() => {});
  return p;
}

// keep an active run moving. Chrome forgets timers when tada is reloaded or updated, and can stop
// the worker at any time, so this runs whenever the worker wakes up, and on every Run click.
async function resume() {
  const d = await db();
  const id = await d.getMeta("activeRun");
  if (!id) return;
  const run = await d.getRun(id);
  if (!run || run.status !== "running") { await d.setMeta("activeRun", null); return; }
  await chrome.alarms.create("tick", { periodInMinutes: 0.5 });
  step();
}

let stepping = false;
async function step() {
  if (stepping) return;
  stepping = true;
  let again = false, restart = false;
  try {
    const d = await db();
    if (await endStalled(d, Date.now())) { restart = true; return; }
    const r = await tick(d, await deps(), 20000);
    if (r.done) {
      if (!r.idle && !r.stopped) await afterRun(d, r.run);
      // a search asked for during the run starts now
      const pending = !r.stopped && !(await d.getMeta("activeRun")) ? await takePendingRun(d) : null;
      if (pending) await requestRun(d, await deps("manual"), pending);
      // a new run may have started while this one was stopping: keep going instead of switching the timer off
      if (await d.getMeta("activeRun")) again = true;
      else await chrome.alarms.clear("tick");
    } else again = true;
  } catch (e) {
    console.error("tick failed", e);
  } finally { stepping = false; if (restart) begin("catch-up").catch((e) => console.error("restart", e)); }
  if (again) setTimeout(step, 100);
}

async function afterRun(d, run) {
  const s = await getSettings(d);
  const fresh = (await Promise.all(run.newJobKeys.map((k) => d.getJob(k)))).filter((j) => j && !hideOff(j));
  const watched = fresh.filter((j) => isWatched(j, s.watchlist));
  const jobs = fresh.filter((j) => j.score >= s.notifyMinScore && !j.hardFail?.length && !watched.includes(j));
  const failures = run.summary.failures.length;
  if (watched.length) {
    const names = [...new Set(watched.map((j) => j.company))];
    chrome.notifications.create(`watch|${run.id}`, { type: "basic", iconUrl: "icons/128.png", priority: 2,
      title: `${names.slice(0, 2).join(" and ")}${names.length > 2 ? ` +${names.length - 2}` : ""} posted ${watched.length === 1 ? "a role" : `${watched.length} roles`}`,
      message: watched.slice(0, 3).map((j) => j.title).join("\n") });
  }
  if (jobs.length || failures) {
    const byProfile = {};
    for (const j of jobs) for (const p of j.profileIds) byProfile[p] = (byProfile[p] || 0) + 1;
    const lines = Object.entries(byProfile).map(([p, n]) => `${n} new for ${run.profiles[p]?.name || "profile"}`);
    const today = jobs.filter((j) => j.postedDate && postedDays(j.postedDate) <= 1).length;
    if (today) lines.unshift(`${today} posted since yesterday: apply early`);
    if (failures) lines.push(`${failures} source problem${failures > 1 ? "s" : ""} (see Runs)`);
    chrome.notifications.create(`run|${run.id}`, { type: "basic", iconUrl: "icons/128.png", title: jobs.length ? `${jobs.length} new roles` : "tada: run finished", message: lines.join("\n") || "No new roles" });
  }
  await followUpNotice(d, s);
  if (await sheets.isConnected()) { try { await sheets.sync(d); } catch (e) { await d.setMeta("lastSyncError", String(e.message || e)); } }
}

async function sendDigest(test = false) {
  const d = await db();
  const s = await getSettings(d);
  const tg = s.telegram?.chatId ? s.telegram : null, wa = s.whatsapp?.apikey ? s.whatsapp : null;
  if (!tg && !wa) throw new Error("No phone digest is connected");
  const out = async (t) => {
    const errors = [];
    if (tg) await sendTelegram(fetch, tg.token, tg.chatId, t).catch((e) => errors.push(`Telegram: ${e.message}`));
    if (wa) await sendWhatsApp(fetch, wa.phone, wa.apikey, t).catch((e) => errors.push(`WhatsApp: ${e.message}`));
    if (errors.length) throw new Error(errors.join(" · "));
  };
  const since = (await d.getMeta("lastDigestAt")) || new Date(Date.now() - 86400000).toISOString();
  const text = buildDigest(await d.allJobs(), { since, followUpDays: s.followUpDays ?? 7, watchlist: s.watchlist || [], minScore: s.notifyMinScore || 0 });
  if (text) await out(text);
  else if (test) await out("tada is connected. Nothing new since the last digest; you'll get one each day when there is.");
  if (!test) await d.setMeta("lastDigestAt", new Date().toISOString());
  await d.setMeta("lastDigestError", null);
  return { sent: !!text || test };
}

async function registers(force = false) {
  const d = await db();
  const s = await getSettings(d);
  const report = await refreshRegisters(d, createHttp({ defaultDelay: 200 }), { force, home: s.home });
  if (Object.values(report).some((v) => /sponsors/.test(v))) await rescorePersonal(d);
  return report;
}

// Pages open during an update keep the old copy of tada's page scripts, which can't talk to the new one.
// Put a fresh copy in them, so an application you're in the middle of is still noticed.
async function refreshOpenPages() {
  for (const cs of chrome.runtime.getManifest().content_scripts) {
    for (const t of await chrome.tabs.query({ url: cs.matches })) {
      if (t.discarded) continue;                                       // asleep: it reloads with the new copy
      await chrome.scripting.executeScript({ target: { tabId: t.id, allFrames: !!cs.all_frames }, files: cs.js }).catch(() => {});
    }
  }
}

chrome.runtime.onInstalled.addListener(async ({ reason } = {}) => { await firstRunSetup(); await setupGmail().catch(() => {}); if (reason === "install" && await isNew()) chrome.tabs.create({ url: chrome.runtime.getURL("ui/welcome.html") });
  if (reason === "update") await refreshOpenPages().catch((e) => console.warn("open pages", e));
  if (reason === "update") await repairSaved(await db()).catch((e) => console.warn("repair", e));
  if (reason === "update") await rescoreAll(await db()).catch((e) => console.warn("rescore", e));  // new scoring rules reach roles already saved
  await resume(); await scheduleAlarms(); chrome.alarms.create("registers", { delayInMinutes: 1, periodInMinutes: 720 }); });
chrome.runtime.onStartup.addListener(async () => { setupGmail().catch(() => {}); await scheduleAlarms(); if (!(await chrome.alarms.get("registers"))) chrome.alarms.create("registers", { delayInMinutes: 2, periodInMinutes: 720 }); followUpNotice(await db(), await getSettings(await db())).catch(() => {}); await resume(); });
chrome.alarms.onAlarm.addListener(async (a) => {
  // the next one is worked out from the clock on the wall, so runs keep their time when daylight saving starts or ends
  if (a.name.startsWith("run@") || a.name === "digest") await rearm(a.name);
  if (a.name.startsWith("run@")) { if (!(await isNew())) await begin("schedule"); }
  else if (a.name === "tick") await step();
  else if (a.name === "gmail") await checkFeed();
  else if (a.name === "digest") await sendDigest().catch((e) => db().then((d) => d.setMeta("lastDigestError", String(e.message || e))));
  else if (a.name === "registers") await registers().catch((e) => console.warn("registers", e));
});
chrome.notifications.onClicked.addListener((id) => {
  const view = id.startsWith("watch|") ? "#watchlist" : id.startsWith("follow|") ? "#followup" : id.startsWith("run|") ? "#run" : "";
  openDashboard(view);
  chrome.notifications.clear(id);
});

// one dashboard: go to the open one rather than leaving old copies behind
async function openDashboard(view = "") {
  const url = chrome.runtime.getURL("ui/dashboard.html"), [tab] = await chrome.tabs.query({ url: `${url}*` }).catch(() => []);
  if (!tab) return chrome.tabs.create({ url: url + view });
  await chrome.tabs.update(tab.id, { active: true, ...(view ? { url: url + view } : {}) });
  await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
}

// once a day at most: roles sitting at Applied past the follow-up window
async function followUpNotice(d, s) {
  if (s.followUpDays === 0) return;
  const today = new Date().toISOString().slice(0, 10);
  if ((await d.getMeta("followUpNoticeDay")) === today) return;
  const due = (await d.allJobs()).filter((j) => followUpDue(j, Date.now(), s.followUpDays ?? 7) != null);
  if (!due.length) return;
  await d.setMeta("followUpNoticeDay", today);
  chrome.notifications.create(`follow|${today}`, { type: "basic", iconUrl: "icons/128.png", title: `${due.length} application${due.length > 1 ? "s" : ""} to follow up`,
    message: due.slice(0, 3).map((j) => `${j.company}: ${j.title}`).join("\n") });
}

// ---- automatic statuses: clicked when opened, applied when a confirmation page shows ----
// Tabs opened from the dashboard remember their role (and so do tabs they open, e.g. LinkedIn's
// "Apply" button opening the company site). Kept in session storage: the worker can restart.
const tabRoles = async () => (await chrome.storage.session.get("tabRoles")).tabRoles || {};
async function rememberTab(tabId, key) {
  const m = await tabRoles(); m[tabId] = key;
  await chrome.storage.session.set({ tabRoles: m });
}
chrome.tabs.onCreated.addListener(async (tab) => {
  if (tab.openerTabId == null) return;
  const m = await tabRoles();
  if (m[tab.openerTabId]) await rememberTab(tab.id, m[tab.openerTabId]);
});
chrome.tabs.onRemoved.addListener(async (tabId) => { const m = await tabRoles(); if (m[tabId]) { delete m[tabId]; await chrome.storage.session.set({ tabRoles: m }); } });

async function openRole(key, url) {
  const job = await (await db()).getJob(key);
  const tab = await chrome.tabs.create({ url: url || job?.url });
  await markOpened(key, tab.id, !url);   // a chosen listing (the LinkedIn button in the details) stays where you sent it
}
// the role's page is open in this tab, however it was opened
async function markOpened(key, tabId, skip = true) {
  const d = await db(), job = await d.getJob(key);
  await rememberTab(tabId, key);
  if (skip) { const s = (await chrome.storage.session.get("skipTabs")).skipTabs || []; await chrome.storage.session.set({ skipTabs: [...s, tabId].slice(-50) }); }
  if (job) {
    await d.updateJob(key, (j) => j && markClicked(j, new Date().toISOString()));
    const recent = ((await d.getMeta("recentClicks")) || []).filter((c) => c.key !== key && Date.now() - Date.parse(c.at) < 3 * 86400000);
    await d.setMeta("recentClicks", [{ key, at: new Date().toISOString() }, ...recent].slice(0, 100));
  }
}

// LinkedIn's Apply button, read on a job page you opened: keep the employer's address as the role's link,
// and if you came from tada, go straight there (once per tab)
async function onApplyLink({ id, url }, sender) {
  if (!/^https:\/\/www\.linkedin\.com\/jobs\/view\//.test(sender.url || "") || !/^\d+$/.test(id || "")) return { ok: false };
  const d = await db(), job = (await d.allJobs()).find((j) => j.listingIds?.includes(`linkedin:${id}`));
  if (!job) return { ok: false };
  const urls = new Map((await d.listingsFor(job.key)).map((x) => [x.id, x.url]));
  await d.updateJob(job.key, (j) => j && withApplyLink(j, url, urls));
  const tab = sender.tab?.id, skip = (await chrome.storage.session.get("skipTabs")).skipTabs || [];
  if (!skip.includes(tab)) return { ok: true };
  await chrome.storage.session.set({ skipTabs: skip.filter((t) => t !== tab) });
  return { ok: true, go: /^https?:\/\//.test(url) && (await getSettings(d)).skipLinkedin !== false && (await tabRoles())[tab] === job.key };
}

async function onApplied(msg, tabId) {
  const d = await db();
  if (await queueApplied(d, msg, tabId)) return;
  const s = await getSettings(d);
  if (s.autoApplied === false) return;
  const jobs = await d.allJobs();
  const key = matchApplied({ href: msg.href, title: msg.title, tabJobKey: (await tabRoles())[tabId] }, jobs, (await d.getMeta("recentClicks")) || []);
  if (!key) return;
  const job = jobs.find((j) => j.key === key);
  let next = null;
  await d.updateJob(key, (j) => (next = j && markApplied(j, new Date().toISOString())));
  if (!next) return;
  chrome.notifications.create(`applied|${key}`, { type: "basic", iconUrl: "icons/128.png", title: "Marked as applied",
    message: `${job.title} at ${job.company}`, buttons: [{ title: "Undo" }] });
  if (await sheets.isConnected()) sheets.sync(d).catch(() => {});
}

// ---- shortlist or pass while you're on the job's page: from the corner box, the popup or Alt+S / Alt+X ----
async function pageRole(d, tab) {
  if (!tab?.id) return null;
  return (await tabJob(d, tab.id)) || (tab.url ? (await d.allJobs()).find((j) => samePage(tab.url, j.url)) || null : null);
}
// your picks change the points of other roles. One pass at a time; picks made meanwhile get one more pass.
let learning = null, learnMore = false;
const relearn = (d) => { if (learning) { learnMore = true; return learning; } learning = (async () => { do { learnMore = false; await rescorePersonal(d); } while (learnMore); })().finally(() => { learning = null; }); return learning; };
async function decideRole(d, key, status) {
  if (!["shortlisted", "skip", "clicked"].includes(status)) return null;
  let changed = false;
  const job = await d.updateJob(key, (j) => { const n = decide(j, status); changed = !!n; return n; });
  if (changed && status !== "clicked" && (await getSettings(d)).learnLikes !== false) relearn(d).catch((e) => console.warn("rescore", e));
  return job;
}
const pageCard = (j) => j && { key: j.key, title: j.title, company: j.company, score: j.score, status: j.status };
chrome.commands?.onCommand.addListener(async (cmd, tab) => {
  const status = { "shortlist-role": "shortlisted", "skip-role": "skip" }[cmd];
  if (!status) return;
  tab ||= (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
  const d = await db(), role = await pageRole(d, tab), job = role && canDecide(role) ? await decideRole(d, role.key, status) : null;
  if (!tab?.id) return;
  if (job) chrome.tabs.sendMessage(tab.id, { type: "roleDecided", role: pageCard(job) }).catch(() => {});
  // the icon answers on every site, also where tada has no box on the page
  await chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: job ? "#22a06b" : "#8a8a8a" });
  await chrome.action.setBadgeText({ tabId: tab.id, text: job ? (status === "skip" ? "pass" : "✓") : "?" });
  await chrome.action.setTitle({ tabId: tab.id, title: job ? `${status === "skip" ? "Not for me" : "Shortlisted"}: ${job.title}` : role ? "You already applied to this one" : "This page isn't one of your tada roles" });
  setTimeout(() => { chrome.action.setBadgeText({ tabId: tab.id, text: "" }).catch(() => {}); }, 4000);
});

// ---- the apply queue: one role after another in one tab, each submitted by you ----
let queueStep = Promise.resolve();
const inQueue = (fn) => (queueStep = queueStep.catch(() => {}).then(fn));
// the queue's role in this tab (or in a tab opened from it), or null
async function queueFor(d, tabId) {
  const q = await d.getMeta("applyQueue"), it = currentItem(q);
  if (!it || tabId == null || (await tabRoles())[tabId] !== it.key) return null;
  return { key: it.key, title: it.title, company: it.company, at: q.pos + 1, of: q.items.length };
}
async function openCurrent(d, tabId) {
  const it = currentItem(await d.getMeta("applyQueue")), job = it && await d.getJob(it.key);
  if (!job) return;
  const url = formUrl(job.url);
  let tab = tabId != null && await chrome.tabs.get(tabId).catch(() => null);
  if (!tab) tab = await chrome.tabs.create({ url: "about:blank" });
  await chrome.storage.session.set({ queueTab: tab.id, offered: {} });
  // remember whose page this is before it loads, so the form knows its role
  await markOpened(it.key, tab.id, applyVia(job) === "linkedin");
  await chrome.tabs.update(tab.id, { url, active: true });
  await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
}
const queueTab = async () => (await chrome.storage.session.get("queueTab")).queueTab ?? null;
async function queueNext(d, key, result, tabId) {
  const q = await d.getMeta("applyQueue");
  if (currentItem(q)?.key !== key) return;
  if (result === "applied") await d.updateJob(key, (j) => j && markApplied(j, new Date().toISOString()));
  const done = await finishItem(d, key, result === "skipped" ? "skipped" : "applied");
  if (done.status === "active") { await openCurrent(d, tabId ?? await queueTab()); return; }
  await openDashboard("#queue");
  if (await sheets.isConnected()) sheets.sync(d).catch(() => {});
}
// a confirmation page in the queue's tab: mark it, and let the page count down to the next role
async function queueApplied(d, msg, tabId) {
  const now = await queueFor(d, tabId), { queueSent } = await chrome.storage.session.get("queueSent");
  // the same confirmation page reporting twice, or once more while the next role loads
  if (queueSent === msg.href) return true;
  if (!now) return false;
  await chrome.storage.session.set({ queueSent: msg.href });
  await d.updateJob(now.key, (j) => j && markApplied(j, new Date().toISOString()));
  const r = await chrome.tabs.sendMessage(tabId, { type: "queueApplied", key: now.key }).catch(() => null);
  if (!r?.ok) setTimeout(() => inQueue(() => queueNext(d, now.key, undefined, tabId)).catch((e) => console.warn("queue", e)), 5000);
  return true;
}

// ---- answers from application forms: saved only when you say so ----
async function jobOf(d, msg, tabId) {
  const key = matchApplied({ href: msg.href, title: msg.title, tabJobKey: (await tabRoles())[tabId] }, await d.allJobs(), (await d.getMeta("recentClicks")) || []);
  return key ? await d.getJob(key) : null;
}
async function tabJob(d, tabId) { const k = (await tabRoles())[tabId]; return k ? await d.getJob(k) : null; }
async function mayFill(sender) {
  const picked = (await chrome.storage.session.get("fillTabs")).fillTabs || [];
  return fillAllowed(sender.url || "", sender.tab?.id, picked);
}

// came from a LinkedIn role and arrived at the employer's own page: remember it as that role's link
async function onLanded(href, sender) {
  const key = (await tabRoles())[sender.tab?.id];
  if (!key || !ATS_HOST.test(new URL(sender.url).hostname) && !/myworkdayjobs\.com$|icims\.com$/.test(new URL(sender.url).hostname)) return;
  const d = await db(), job = await d.getJob(key);
  if (!job || job.apply === "easy" || job.applyUrl || !/^https:\/\/(www\.)?linkedin\.com\//.test(job.url || "")) return;
  await d.updateJob(key, (j) => j && { ...j, applyUrl: href, url: href });
}

// ---- Gmail replies (opt-in): the unread feed every 15 minutes, plus what's on screen when Gmail is open ----
const GMAIL = { origins: ["https://mail.google.com/*"] };
let mailQueue = Promise.resolve();
function onMails(mails) {
  const p = mailQueue.then(async () => {
    const d = await db();
    if (!(await getSettings(d)).gmail) return;
    const done = await applyMails(d, mails);
    for (const e of done) chrome.notifications.create(`mail|${e.id}`, { type: "basic", iconUrl: "icons/128.png", title: `${e.job.company}: ${{ applied: "application received", assessment: "assessment", interview: "interview", offer: "offer", rejected: "not this time" }[e.status]}`,
      message: `${e.job.title}\n“${e.quote}”`, buttons: [{ title: "Undo" }] });
    if (done.length) { await rescorePersonal(d); if (await sheets.isConnected()) sheets.sync(d).catch(() => {}); }
  });
  mailQueue = p.catch((e) => console.warn("gmail", e));
  return p;
}
async function checkFeed() {
  const d = await db();
  if (!(await getSettings(d)).gmail) return;
  const r = await pollFeed(fetch);
  await d.setMeta("gmailState", { ok: r.ok, at: new Date().toISOString() });
  if (r.ok) await onMails(r.mails);
}
async function setupGmail() {
  const on = !!(await getSettings(await db())).gmail && await chrome.permissions.contains(GMAIL);
  const have = (await chrome.scripting.getRegisteredContentScripts({ ids: ["gmail"] })).length > 0;
  if (!on) { await chrome.alarms.clear("gmail"); if (have) await chrome.scripting.unregisterContentScripts({ ids: ["gmail"] }); return; }
  if (!have) await chrome.scripting.registerContentScripts([{ id: "gmail", matches: GMAIL.origins, js: ["content/gmail.js"], runAt: "document_idle" }]);
  if (!(await chrome.alarms.get("gmail"))) chrome.alarms.create("gmail", { delayInMinutes: 15, periodInMinutes: 15 });
  for (const t of await chrome.tabs.query({ url: GMAIL.origins })) chrome.scripting.executeScript({ target: { tabId: t.id }, files: ["content/gmail.js"] }).catch(() => {});
  await checkFeed();
}
chrome.permissions.onRemoved.addListener(async (p) => {
  if (!p.origins?.includes(GMAIL.origins[0])) return;
  const d = await db(); await d.setMeta("settings", { ...(await d.getMeta("settings")), gmail: false }); await setupGmail();
});

chrome.notifications.onButtonClicked.addListener(async (id) => {
  const d = await db();
  if (id.startsWith("mail|")) { await undoMail(d, id.slice(5)); chrome.notifications.clear(id); return; }
  if (!id.startsWith("applied|")) return;
  await d.updateJob(id.slice(8), (j) => (j?.appliedAuto && j.status === "applied" ? { ...j, status: j.prevStatus || "clicked", statusAt: new Date().toISOString(), appliedAuto: false } : null));
  chrome.notifications.clear(id);
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  (async () => {
    // content scripts may only report confirmations; everything else comes from the extension's own pages
    if (_sender.tab && !_sender.url?.startsWith(chrome.runtime.getURL("")) && !["appliedDetected", "getFillData", "filledApplication", "landed", "mailSeen", "applyLink", "queueInfo", "queueNext", "queueStop", "findAnswers", "offerAnswers", "offeredAnswers", "saveAnswers", "pageRole", "decideRole"].includes(msg.type)) return { error: "not allowed" };
    const own = !_sender.tab || !!_sender.url?.startsWith(chrome.runtime.getURL("")), d = await db();
    switch (msg.type) {
      case "applyLink": return await onApplyLink(msg, _sender);
      case "landed": await onLanded(msg.href, _sender); return { ok: true };
      case "mailSeen": if (/^https:\/\/mail\.google\.com\//.test(_sender.url || "")) await onMails(msg.mails || []); return { ok: true };
      case "gmailChanged": await setupGmail(); return { ok: true };
      case "mailUndo": return { ok: await undoMail(d, msg.id) };
      case "roleOpened": await markOpened(msg.key, msg.tabId); return { ok: true };
      case "openRole": await openRole(msg.key, msg.url); return { ok: true };
      case "getFillData": {
        const picked = (await chrome.storage.session.get("fillTabs")).fillTabs || [];
        if (!fillAllowed(_sender.url || msg.href, _sender.tab?.id, picked)) return { error: "not allowed" };
        const profile = await d.getMeta("applicant");
        if (!profile) return { profile: null };
        const file = await d.getMeta("resumeFile");
        let b64 = null;
        if (file?.data) { const u = new Uint8Array(file.data); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); b64 = btoa(s); }
        const job = await jobOf(d, msg, _sender.tab?.id);
        return { profile, resume: b64 ? { name: file.name, type: file.type, b64 } : null, jobCountry: job ? job.visaCountry || countryIn(job.location || "") : null, job: job ? { title: job.title, company: job.company } : null };
      }
      case "filledApplication": return { ok: true };
      case "pageRole": {
        const tab = own ? await chrome.tabs.get(msg.tabId).catch(() => null) : _sender.tab;
        return { role: pageCard(await pageRole(d, tab && { id: tab.id, url: own ? msg.url || tab.url : _sender.tab.url })) };
      }
      case "decideRole": {
        // a page may only decide on its own role
        if (!own && (await pageRole(d, _sender.tab))?.key !== msg.key) return { error: "not allowed" };
        return { role: pageCard(await decideRole(d, msg.key, msg.status)) };
      }
      case "queueStart": { const q = await startQueue(d, msg.keys || [], Date.now()); if (q) await inQueue(() => openCurrent(d)); return { ok: !!q }; }
      case "queueOpen": await inQueue(async () => openCurrent(d, await queueTab())); return { ok: true };
      case "queueInfo": return { queue: await queueFor(d, _sender.tab?.id) };
      case "queueNext": {
        // a page may only move the queue it is part of
        if (own || (await queueFor(d, _sender.tab?.id))?.key === msg.key) await inQueue(() => queueNext(d, msg.key, msg.result, own ? null : _sender.tab.id));
        return { ok: true };
      }
      case "queueStop": if (own || await queueFor(d, _sender.tab?.id)) await stopQueue(d); return { ok: true };
      case "findAnswers": {
        if (!(await mayFill(_sender))) return { error: "not allowed" };
        const list = (await d.getMeta("answers")) || [], company = (await jobOf(d, msg, _sender.tab?.id))?.company;
        return { answers: (msg.questions || []).slice(0, 200).map((q) => findAnswer(list, q, { company })) };
      }
      case "offerAnswers": {
        if (!(await mayFill(_sender))) return { error: "not allowed" };
        const items = (msg.items || []).slice(0, 50).filter((x) => canRemember(x.q, x.a)), { offered = {} } = await chrome.storage.session.get("offered");
        await chrome.storage.session.set({ offered: { ...offered, [_sender.tab.id]: items } });
        return { items };
      }
      case "offeredAnswers": return { items: ((await chrome.storage.session.get("offered")).offered || {})[_sender.tab?.id] || [] };
      case "saveAnswers": {
        if (!(await mayFill(_sender))) return { error: "not allowed" };
        const { offered = {} } = await chrome.storage.session.get("offered"), was = offered[_sender.tab.id] || [];
        // only what this tab offered and you ticked
        const items = (msg.items || []).filter((x) => was.some((o) => o.q === x.q && o.a === x.a));
        await d.setMeta("answers", rememberAnswers(await d.getMeta("answers"), items, { company: (await tabJob(d, _sender.tab.id))?.company, now: new Date().toISOString() }));
        await chrome.storage.session.set({ offered: { ...offered, [_sender.tab.id]: [] } });
        return { saved: items.length };
      }
      case "allowFillTab": {
        const picked = (await chrome.storage.session.get("fillTabs")).fillTabs || [];
        await chrome.storage.session.set({ fillTabs: [...new Set([...picked, msg.tabId])].slice(-20) });
        return { ok: true };
      }
      case "appliedDetected": await onApplied(msg, _sender.tab?.id); return { ok: true };
      case "runNow": return await begin("manual", { onlyProfileId: msg.profileId, days: msg.days });
      case "cancelRun": await cancelRun(d); await chrome.alarms.clear("tick"); return { ok: true };
      case "learn": await relearn(d); return { ok: true };
      case "getStatus": {
        const active = await d.getMeta("activeRun");
        return { active: active ? await d.getRun(active) : null, last: (await d.getRuns(1))[0] || null, queued: active ? await d.queueCount(active) : 0 };
      }
      case "settingsChanged": await scheduleAlarms(); return { ok: true };
      case "syncNow": await sheets.sync(d); return { ok: true };
      case "openDashboard": await openDashboard(msg.view); return {};
      case "refreshRegisters": return { report: await registers(true) };
      case "telegramConnect": {
        const chat = await findChatId(fetch, msg.token.trim());
        const s = await getSettings(d);
        await d.setMeta("settings", { ...s, telegram: { token: msg.token.trim(), chatId: chat.id, name: chat.name } });
        await sendTelegram(fetch, msg.token.trim(), chat.id, "tada is connected. You'll get a daily summary of new matches and follow-ups here.");
        await scheduleAlarms();
        return { name: chat.name };
      }
      case "telegramTest": case "digestTest": return await sendDigest(true);
      case "whatsappConnect": {
        const phone = normPhone(msg.phone);
        await sendWhatsApp(fetch, phone, msg.apikey, "tada is connected. You'll get a daily summary of new matches and follow-ups here.");
        const s = await getSettings(d);
        await d.setMeta("settings", { ...s, whatsapp: { phone, apikey: String(msg.apikey).trim() } });
        await scheduleAlarms();
        return { phone };
      }
      case "whatsappDisconnect": { const s = await getSettings(d); const { whatsapp, ...rest } = s; await d.setMeta("settings", rest); await scheduleAlarms(); return { ok: true }; }
      case "telegramDisconnect": { const s = await getSettings(d); const { telegram, ...rest } = s; await d.setMeta("settings", rest); await scheduleAlarms(); return { ok: true }; }
      case "connectSheet": return { url: await sheets.connect(d) };
      case "disconnectSheet": await sheets.disconnect(d); return { ok: true };
      default: return { error: "unknown message" };
    }
  })().then(reply, (e) => reply({ error: String(e.message || e) }));
  return true;
});

// a tab picked for autofill stops being allowed once it closes
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const picked = (await chrome.storage.session.get("fillTabs")).fillTabs || [];
  if (picked.includes(tabId)) await chrome.storage.session.set({ fillTabs: picked.filter((t) => t !== tabId) });
});

// the worker just woke up (after a reload, an update, or Chrome stopping it): pick up any run in progress
resume().catch((e) => console.warn("resume", e));
