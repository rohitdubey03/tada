// Downloads the official sponsor registers in the user's browser about once a week and keeps them
// in IndexedDB. A register that fails keeps its last good copy and records the error.
import { REGISTERS, parseUk, parseNl, parseUs, buildIndex } from "../core/sponsors.js";

const WEEK = 7 * 86400000;
const abs = (u, base) => new URL(u.replace(/&amp;/g, "&"), base).href;

async function text(http, url) {
  const r = await http.get(url);
  if (r.status !== 200) throw new Error(`HTTP ${r.status} from ${new URL(url).hostname}`);
  return r.text;
}

export const FETCH = {
  async uk(http) {
    const page = await text(http, REGISTERS.uk.page);
    const m = page.match(/https:\/\/assets\.publishing\.service\.gov\.uk\/[^"'\s]+?\.csv/i);
    if (!m) throw new Error("couldn't find the register file on the gov.uk page");
    return { entries: parseUk(await text(http, m[0])), source: m[0] };
  },
  async nl(http) {
    return { entries: parseNl(await text(http, REGISTERS.nl.page)), source: REGISTERS.nl.page };
  },
  async us(http) {
    let url = "https://www.uscis.gov/sites/default/files/document/data/h1b_datahubexport-2023.csv";
    try {
      const page = await text(http, REGISTERS.us.page);
      const links = [...page.matchAll(/href="([^"]*h1b_datahubexport-(\d{4})\.csv)"/gi)].sort((a, b) => Number(b[2]) - Number(a[2]));
      if (links.length) url = abs(links[0][1], REGISTERS.us.page);
    } catch { /* the archive page moves around; fall back to the last known file */ }
    return { entries: parseUs(await text(http, url)), source: url };
  },
};

export async function refreshRegisters(db, http, { force = false, home = null, now = Date.now() } = {}) {
  const report = {};
  for (const id of Object.keys(REGISTERS)) {
    const key = `register.${id}`;
    const old = (await db.getMeta(key)) || null;
    if (home?.country === REGISTERS[id].country) { report[id] = "skipped (your own country)"; continue; }
    if (!force && old?.updatedAt && now - Date.parse(old.updatedAt) < WEEK) { report[id] = "fresh"; continue; }
    try {
      const { entries, source } = await FETCH[id](http);
      await db.setMeta(key, { updatedAt: new Date(now).toISOString(), count: entries.length, entries, source, error: null });
      report[id] = `${entries.length} sponsors`;
    } catch (e) {
      await db.setMeta(key, { ...(old || {}), error: String(e.message || e), triedAt: new Date(now).toISOString() });
      report[id] = `error: ${e.message || e}`;
    }
  }
  indexCache.clear();
  return report;
}

const indexCache = new Map();
export async function loadIndexes(db) {
  const out = {};
  for (const id of Object.keys(REGISTERS)) {
    const r = await db.getMeta(`register.${id}`);
    if (!r?.entries?.length) continue;
    const c = indexCache.get(id);
    if (c && c.updatedAt === r.updatedAt) { out[id] = c.index; continue; }
    const index = buildIndex(r.entries);
    indexCache.set(id, { updatedAt: r.updatedAt, index });
    out[id] = index;
  }
  return out;
}

export async function registerStatus(db) {
  const out = {};
  for (const id of Object.keys(REGISTERS)) {
    const r = await db.getMeta(`register.${id}`);
    out[id] = r ? { updatedAt: r.updatedAt, count: r.count, error: r.error, source: r.source } : null;
  }
  return out;
}
