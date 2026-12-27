// node scripts/form-check.mjs   Opens a few live application forms through the apply queue in a real browser, with made-up
// details and no resume, and prints how tada read each question. It never submits.
import { chromium } from "playwright";
import { SEED_BOARDS } from "../extension/src/core/seed_boards.js";
import { formUrl } from "../extension/src/core/applyqueue.js";
import { resolve } from "node:path";
const ext = resolve("extension"), json = async (u) => { try { const r = await fetch(u); return r.ok ? await r.json() : null; } catch { return null; } };
const FIRST = { greenhouse: async (s) => (await json(`https://boards-api.greenhouse.io/v1/boards/${s}/jobs`))?.jobs?.map((j) => j.absolute_url).filter((u) => /greenhouse\.io/.test(u))[0], lever: async (s) => (await json(`https://api.lever.co/v0/postings/${s}?mode=json`))?.[0]?.hostedUrl,
  ashby: async (s) => (await json(`https://api.ashbyhq.com/posting-api/job-board/${s}`))?.jobs?.[0]?.jobUrl, workable: async (s) => { const j = (await json(`https://apply.workable.com/api/v1/widget/accounts/${s}`))?.jobs?.[0]; return j && `https://apply.workable.com/${s}/j/${j.shortcode}/`; } };
const urls = [];
for (const kind of Object.keys(FIRST)) { let n = 0; for (const b of SEED_BOARDS.filter((b) => b.kind === kind)) { if (n >= 4) break; const u = await FIRST[kind](b.slug); if (u) { urls.push([kind, b.name, u]); n++; } } }
const ctx = await chromium.launchPersistentContext("", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 }, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent("serviceworker"); const id = sw.url().split("/")[2], p = await ctx.newPage(); await p.goto(`chrome-extension://${id}/ui/settings.html`); await p.waitForTimeout(1500);
await p.evaluate(async (urls) => { const { openDb } = await import("../src/store/db.js"); const d = await openDb(); await d.setMeta("welcomed", true); await d.setMeta("settings", { ...(await d.getMeta("settings")), home: { country: "India", city: "Pune" }, schedule: { times: ["12:00"], paused: true, tz: "Asia/Kolkata" } });
  await d.setMeta("applicant", { firstName: "Test", lastName: "Only", email: "test@example.com", phone: "+91 90000 00000", city: "Pune", country: "India", linkedin: "https://www.linkedin.com/in/example", notice: "30 days", years: "6", needsSponsorship: true });
  const { rememberAnswers } = await import("../src/core/answers.js"); await d.setMeta("answers", rememberAnswers([], [{ q: "How many years of SQL do you have?", a: "6" }], {})); const t = new Date().toISOString();
  await d.putJobs(urls.map(([k, c, u], i) => ({ key: `k${i}`, profileIds: [], title: "Check", company: c, location: "London", url: u, score: 5, breakdown: [], hardFail: [], firstSeen: t, lastSeen: t, status: "shortlisted", listingIds: [], history: [], sync: {}, notes: "" })));
  chrome.runtime.sendMessage({ type: "queueStart", keys: urls.map((_, i) => `k${i}`) }); }, urls);
await p.waitForTimeout(1500);
for (const [i, [kind, name, u]] of urls.entries()) {
  const t = ctx.pages().find((x) => /^http/.test(x.url())); if (!t) { console.log(`\n=== ${kind} ${name}: no form tab; tabs: ${ctx.pages().map((x) => x.url())}`); continue; } await t.waitForTimeout(11000);
  console.log(`\n=== ${kind} ${name} ${formUrl(u)}\n    now at ${t.url()}`);
  for (const f of t.frames()) { const r = await f.evaluate(() => [...document.querySelectorAll("input:not([type=hidden]),select,textarea")].filter((e) => e.type !== "submit" && (e.type === "file" || e.getBoundingClientRect().height > 0)).slice(0, 60).map((e) => { const l = (e.labels?.[0]?.innerText || e.getAttribute("aria-label") || e.placeholder || e.name || e.id || "").replace(/\s+/g, " ").slice(0, 80); const box = e.closest("[data-tada]"), sv = e.getAttribute("role") === "combobox" ? e.closest("[class*=control]")?.querySelector("[class*=single-value],[class*=singleValue]")?.innerText || "" : "";
    return `  ${(box?.dataset.tada || "-").padEnd(6)} ${(e.getAttribute("role") || e.type || e.tagName).slice(0, 9).padEnd(9)} ${e.type === "radio" ? `[${(() => { let b = e.parentElement, n = 0; const opts = [...document.getElementsByName(e.name)].map((r) => (r.labels?.[0]?.innerText || "").trim()); while (b && n++ < 9) { const x = b.innerText.split("\n").map((y) => y.trim()).filter((y) => /[a-z]{2}/i.test(y) && !opts.includes(y))[0]; if (x) return x.slice(0, 110); b = b.parentElement; } return ""; })()}] ` : ""}${l} => ${e.type === "radio" || e.type === "checkbox" ? (e.checked ? "ON" : "") : sv || String(e.value).slice(0, 40)}`; })).catch(() => []); if (r.length) console.log(`  frame ${f.url().slice(0, 70)}\n${r.join("\n")}`);
    for (const c of await f.$$("[role=combobox][data-tada=review], input[name=location][data-tada=review]")) { const w = await c.evaluate((e) => e.labels?.[0]?.innerText || e.name); const loc = /location|city/i.test(w), ctry = /country/i.test(w); await c.click({ timeout: 2000 }).catch(() => {}); if (loc) await t.keyboard.type("Pune", { delay: 60 }); if (ctry) await t.keyboard.type("India", { delay: 60 }); await t.waitForTimeout(loc ? 3000 : 500);
      console.log(`    ${w.slice(0, 40)} choices:`, await f.evaluate(() => [...document.querySelectorAll("[role=option], .dropdown-location, [class*=dropdown-results] > *")].filter((o) => !/iti__/.test(o.className) && o.getBoundingClientRect().height > 0).slice(0, 6).map((x) => x.innerText.slice(0, 60)).join(" | "))); await t.keyboard.press("Escape"); } }
  await p.evaluate((k) => chrome.runtime.sendMessage({ type: "queueNext", key: k, result: "skipped" }), `k${i}`); await p.waitForTimeout(1500);
}
await ctx.close();
