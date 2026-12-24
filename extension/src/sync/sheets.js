// Two-way sync with one Google Sheet the extension creates (drive.file scope).
import { STATUSES } from "../core/defaults.js";

export const HEADERS = ["Score", "Status", "Title", "Company", "Location", "Work mode", "Sponsorship", "Salary", "Years", "Flags", "Sources",
  "Posted", "First seen", "Last seen", "Link", "Notes", "_key", "_statusAt", "_notesAt"];
const I = Object.fromEntries(HEADERS.map((h, i) => [h, i]));
const MODE = { visa_or_relocation: "Visa / relocation", remote_eligible: "Remote (open to you)", remote_region: "Remote (region only)", local: "In your country", unclear: "Unclear" };
const SPONS = { confirmed: "Confirmed", refused: "Refused", not_mentioned: "Not mentioned" };
const safe = (v) => (typeof v === "string" && /^[=+\-@]/.test(v) ? `'${v}` : v ?? "");
const day = (s) => (s ? String(s).slice(0, 10) : "");

export function toRow(j) {
  const a = j.analysis || {};
  const r = new Array(HEADERS.length).fill("");
  Object.assign(r, {
    [I.Score]: j.score, [I.Status]: j.status, [I.Title]: safe(j.title), [I.Company]: safe(j.company), [I.Location]: safe(j.location),
    [I["Work mode"]]: MODE[a.workMode] || "", [I.Sponsorship]: SPONS[a.sponsorship] || "", [I.Salary]: safe(a.salary?.text || ""),
    [I.Years]: a.years ?? "", [I.Flags]: (j.hardFail || []).join("; "), [I.Sources]: [...new Set((j.listingIds || []).map((x) => x.split(":")[0]))].join(", "),
    [I.Posted]: day(j.postedDate), [I["First seen"]]: day(j.firstSeen), [I["Last seen"]]: day(j.lastSeen), [I.Link]: j.url || "",
    [I.Notes]: safe(j.notes || ""), [I._key]: j.key, [I._statusAt]: j.statusAt || "", [I._notesAt]: j.notesAt || "",
  });
  return r;
}

export function fromRow(r) {
  const s = (k) => (r[I[k]] ?? "").toString();
  return { key: s("_key"), status: s("Status").trim().toLowerCase(), notes: s("Notes").replace(/^'/, "") };
}

// sync.status / sync.notes hold the values last written to (or read from) the sheet.
// A sheet value that differs from that is a sheet edit, stamped with the sync time.
export function mergeFieldLevel(local, sheet, nowIso) {
  const job = { ...local, sync: { ...(local.sync || {}) } };
  let changed = false;
  const field = (name, valid) => {
    const at = `${name}At`;
    const last = job.sync[name];
    const sheetVal = sheet[name];
    const sheetEdited = last !== undefined && sheetVal !== last && valid(sheetVal);
    const localEdited = last === undefined || job[name] !== last;
    if (sheetEdited && (!localEdited || nowIso >= job[at])) {
      if (job[name] !== sheetVal) {
        if (name === "status") job.history = [...(job.history || []), { status: sheetVal, at: nowIso }];
        job[name] = sheetVal; job[at] = nowIso; changed = true;
      }
    }
    job.sync[name] = job[name];
  };
  field("status", (v) => STATUSES.includes(v));
  field("notes", () => true);
  return { job, changed };
}

// merged: old key -> key of the role it was merged into
export function planWrites(jobs, rows, merged = {}) {
  const at = new Map();
  rows.forEach((r, i) => { if (i > 0 && r[I._key]) at.set(r[I._key], i + 1); });
  const updates = [], appends = [];
  for (const j of jobs) {
    const row = toRow(j);
    const idx = at.get(j.key);
    if (!idx) appends.push(row);
    else if (JSON.stringify(rows[idx - 1].map(String)) !== JSON.stringify(row.map(String))) updates.push({ rowIndex: idx, values: row });
  }
  const clears = [...at].filter(([k]) => merged[k]).map(([, i]) => i);
  return { updates, appends, clears };
}

// ---- Google APIs (run only inside Chrome) ----
const API = "https://sheets.googleapis.com/v4/spreadsheets";
const token = (interactive) => new Promise((res, rej) => chrome.identity.getAuthToken({ interactive }, (t) => (chrome.runtime.lastError || !t ? rej(new Error(chrome.runtime.lastError?.message || "Not signed in")) : res(typeof t === "string" ? t : t.token))));

async function call(method, url, body, interactive = false) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const t = await token(interactive);
    const r = await fetch(url, { method, headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 401) { await new Promise((res) => chrome.identity.removeCachedAuthToken({ token: t }, res)); continue; }
    if (r.status === 429 || r.status >= 500) { await new Promise((res) => setTimeout(res, 1000 * 2 ** attempt)); continue; }
    if (!r.ok) throw new Error(`Google Sheets error ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return r.status === 204 ? null : r.json();
  }
  throw new Error("Google Sheets kept failing; will retry next run");
}

export async function isConnected() {
  const { sheetId } = await chrome.storage.local.get("sheetId");
  return !!sheetId;
}

export async function connect() {
  const s = await call("POST", API, { properties: { title: "tada results" }, sheets: [{ properties: { title: "Results", gridProperties: { frozenRowCount: 1 } } }, { properties: { title: "Runs" } }] }, true);
  const resultsId = s.sheets[0].properties.sheetId;
  await call("POST", `${API}/${s.spreadsheetId}:batchUpdate`, { requests: [
    { updateDimensionProperties: { range: { sheetId: resultsId, dimension: "COLUMNS", startIndex: HEADERS.length - 3, endIndex: HEADERS.length }, properties: { hiddenByUser: true }, fields: "hiddenByUser" } },
    { setDataValidation: { range: { sheetId: resultsId, startRowIndex: 1, startColumnIndex: 1, endColumnIndex: 2 }, rule: { condition: { type: "ONE_OF_LIST", values: STATUSES.map((v) => ({ userEnteredValue: v })) }, showCustomUi: true, strict: false } } },
  ] });
  await call("PUT", `${API}/${s.spreadsheetId}/values/Results!A1?valueInputOption=RAW`, { values: [HEADERS] });
  await chrome.storage.local.set({ sheetId: s.spreadsheetId, sheetUrl: s.spreadsheetUrl });
  return s.spreadsheetUrl;
}

export async function disconnect() {
  const t = await token(false).catch(() => null);
  if (t) await new Promise((res) => chrome.identity.removeCachedAuthToken({ token: t }, res));
  await chrome.storage.local.remove(["sheetId", "sheetUrl"]);
}

export async function sync(db) {
  const { sheetId } = await chrome.storage.local.get("sheetId");
  if (!sheetId) return;
  const got = await call("GET", `${API}/${sheetId}/values/Results!A1:${String.fromCharCode(64 + HEADERS.length)}`);
  const rows = got.values || [HEADERS];
  const byKey = new Map(rows.slice(1).map((r) => [r[I._key], fromRow(r)]));
  const now = new Date().toISOString(), merged = (await db.getMeta("merged")) || {};
  // a status or note you typed on a duplicate's row belongs to the role it was merged into
  for (const [old, key] of Object.entries(merged)) {
    const row = byKey.get(old), keep = byKey.get(key);
    if (row && (STATUSES.includes(row.status) && row.status !== "new" || row.notes)) await db.updateJob(key, (j) => j && j.status === "new" && !j.notes && (!keep || keep.status === "new") ? { ...j, status: STATUSES.includes(row.status) ? row.status : j.status, statusAt: now, notes: row.notes, notesAt: now } : null);
  }
  const jobs = [];
  for (let j of await db.allJobs()) {
    const sheet = byKey.get(j.key);
    if (sheet) j = mergeFieldLevel(j, sheet, now).job;
    else j = { ...j, sync: { ...(j.sync || {}), status: j.status, notes: j.notes } };
    jobs.push(j);
  }
  await db.patchJobs(jobs.map((j) => [j.key, { sync: j.sync, status: j.status, statusAt: j.statusAt, history: j.history, notes: j.notes, notesAt: j.notesAt }]));
  jobs.sort((a, b) => b.score - a.score);
  const { updates, appends, clears } = planWrites(jobs, rows, merged);
  const L = String.fromCharCode(64 + HEADERS.length);
  for (let i = 0; i < updates.length; i += 500) {
    await call("POST", `${API}/${sheetId}/values:batchUpdate`, { valueInputOption: "RAW", data: updates.slice(i, i + 500).map((u) => ({ range: `Results!A${u.rowIndex}:${L}${u.rowIndex}`, values: [u.values] })) });
  }
  if (clears.length) await call("POST", `${API}/${sheetId}/values:batchClear`, { ranges: clears.map((i) => `Results!A${i}:${L}${i}`) });
  for (let i = 0; i < appends.length; i += 1000) {
    await call("POST", `${API}/${sheetId}/values/Results!A1:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values: appends.slice(i, i + 1000) });
  }
  const runs = await db.getRuns(50);
  await call("PUT", `${API}/${sheetId}/values/Runs!A1?valueInputOption=RAW`, { values: [["Started", "Finished", "Trigger", "New roles", "Problems"],
    ...runs.map((r) => [r.startedAt, r.finishedAt || "", r.trigger || "", r.summary?.newJobs ?? "", (r.summary?.failures || []).join(" | ")])] });
  await db.setMeta("lastSyncAt", now);
  await db.setMeta("lastSyncError", null);
}
