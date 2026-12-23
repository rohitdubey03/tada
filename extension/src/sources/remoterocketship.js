import { stripHtml, safeRun } from "./http.js";

const BASE = "https://www.remoterocketship.com";
const CARD = /<a href="(\/publicjobs\/company\/[^"]+\/jobs\/[^"]+)"[^>]*>([\s\S]*?)<\/a>([\s\S]*?)Company size/g;
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

export function parsePosted(text, nowMs) {
  const t = text.trim().toLowerCase();
  const day = 86400000;
  let m = t.match(/^(\d+)\s+(minute|hour|day|week)s?\s+ago/);
  if (m) return new Date(nowMs - Number(m[1]) * { minute: 0, hour: 0, day, week: 7 * day }[m[2]]).toISOString().slice(0, 10);
  m = t.match(/^([a-z]+)\s+(\d{1,2})$/);
  if (m && MONTHS.includes(m[1])) {
    const now = new Date(nowMs);
    let d = new Date(Date.UTC(now.getUTCFullYear(), MONTHS.indexOf(m[1]), Number(m[2])));
    if (d.getTime() > nowMs) d = new Date(Date.UTC(now.getUTCFullYear() - 1, MONTHS.indexOf(m[1]), Number(m[2])));
    return d.toISOString().slice(0, 10);
  }
  return "";
}

export function parsePage(html, nowMs, region = "") {
  const out = [];
  for (const [, href, title, rest] of html.matchAll(CARD)) {
    const text = stripHtml(rest).replace(/\s+/g, " ");
    const dm = text.match(/Posted: 🕒 (.*?)\s*Posted: 🕒 \1\s*(.*)$/);
    if (!dm) continue;
    const where = region === "worldwide" || href.includes("worldwide") ? "Remote (Worldwide)" : region ? `Remote (${region.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ")})` : "Remote";
    out.push({ source: "remoterocketship", sourceId: href, title: stripHtml(title), company: dm[2].trim(), location: where,
      url: BASE + href, postedDate: parsePosted(dm[1], nowMs), description: "" });
  }
  return out;
}

const item = (pid, region, slug, page) => ({ id: `remoterocketship|${pid}|${region}|${slug}|${page}`, profileId: pid, source: "remoterocketship", kind: "search", params: { region, slug, page } });

export const remoterocketship = {
  id: "remoterocketship",
  label: "Remote Rocketship",
  plan(profile) {
    const locs = profile.locations.map((l) => l.toLowerCase().trim());
    const regions = [];
    for (const l of locs) { const m = l.match(/^remote (.+)$/); if (m && !["worldwide", "europe", "anywhere"].includes(m[1])) regions.push(m[1].replace(/[^a-z0-9]+/g, "-")); }
    if (locs.some((l) => l === "remote worldwide" || l === "remote")) regions.push("worldwide");
    const slugs = [...new Set(profile.keywords.map((k) => k.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")))];
    return regions.flatMap((r) => slugs.map((s) => item(profile.id, r, s, 1)));
  },
  async run(it, http, ctx) {
    return safeRun("remoterocketship", async () => {
      const r = await http.get(`${BASE}/country/${it.params.region}/jobs/${it.params.slug}/?page=${it.params.page}&sort=DateAdded`);
      if (r.status === 404) return { listings: [], next: [] };
      if (r.status !== 200) return { listings: [], next: [], failure: `remoterocketship: HTTP ${r.status} on '${it.params.slug}'` };
      const since = new Date(ctx.since).toISOString().slice(0, 10);
      const all = parsePage(r.text, ctx.now, it.params.region);
      const listings = all.filter((l) => !l.postedDate || l.postedDate >= since);
      const next = all.length && listings.length === all.length && it.params.page < 2 ? [item(it.profileId, it.params.region, it.params.slug, it.params.page + 1)] : [];
      return { listings, next };
    });
  },
  async describe(listing, http) {
    try { const r = await http.get(listing.url); return r.status === 200 ? stripHtml(r.text).slice(0, 20000) : ""; } catch { return ""; }
  },
};
