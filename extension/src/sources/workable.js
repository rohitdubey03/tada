import { logoUrl } from "../core/logos.js";
import { stripHtml, locationOk, isoDate, safeRun } from "./http.js";

const item = (profile, kw, token) => ({ id: `workable|${profile.id}|${kw}|${token || ""}`, profileId: profile.id, source: "workable", kind: "search", params: { kw, token } });

export const workable = {
  id: "workable",
  label: "Workable job search",
  plan(profile) { return profile.keywords.map((kw) => item(profile, kw, "")); },
  async run(it, http, ctx) {
    return safeRun("workable", async () => {
      const days = Math.max(1, Math.ceil((ctx.now - ctx.since) / 86400000));
      const dayRange = [1, 7, 14, 30, 3650].find((d) => d >= days);
      const q = new URLSearchParams({ query: it.params.kw, day_range: String(dayRange) });
      if (it.params.token) q.set("pageToken", it.params.token);
      const r = await http.get(`https://jobs.workable.com/api/v1/jobs?${q}`);
      if (r.status !== 200) return { listings: [], next: [], failure: `workable: HTTP ${r.status} on '${it.params.kw}'` };
      const j = r.json();
      const since = new Date(ctx.since).toISOString().slice(0, 10);
      const listings = (j.jobs || []).map((x) => {
        const l = x.location || {};
        const loc = [l.city, l.countryName].filter(Boolean).join(", ");
        return [{ source: "workable", ...(x.workplace ? { remote: x.workplace === "remote" } : {}), sourceId: String(x.id), title: x.title, company: x.company?.title || "", logo: logoUrl(x.company?.logo, x.company?.image), location: loc,
          url: x.url || "", postedDate: isoDate(x.created), description: stripHtml(x.description || "") }, x.workplace === "remote"];
      }).filter(([l, remote]) => (!l.postedDate || l.postedDate >= since) && locationOk(l.location, remote, ctx.profile)).map(([l]) => l);
      const next = j.nextPageToken ? [item({ id: it.profileId }, it.params.kw, j.nextPageToken)] : [];
      return { listings, next };
    });
  },
  async describe(listing) { return listing.description || ""; },
};
