import { OWN_BOARD } from "../core/closed.js";
import { slugs, sameRole } from "../core/direct.js";
import { stripHtml, locationOk, isoDate, safeRun } from "./http.js";

async function getJson(http, url, post) {
  const r = post ? await http.post(url, post) : await http.get(url);
  if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// remote: what the board itself says, left out when it doesn't say
const flag = (remote) => (remote === undefined ? {} : { remote });
// each entry is [listing, remote, last updated (when that differs from the posting date)]
export const KINDS = {
  async greenhouse(http, b) {
    const j = await getJson(http, `https://boards-api.greenhouse.io/v1/boards/${b.slug}/jobs?content=true`);
    return (j.jobs || []).map((x) => { const loc = x.location?.name || ""; return [{ source: "greenhouse", sourceId: String(x.id), title: x.title, company: b.name, location: loc, url: x.absolute_url, postedDate: isoDate(x.first_published || x.updated_at), description: stripHtml(x.content) }, /remote/i.test(loc), isoDate(x.updated_at)]; });
  },
  async ashby(http, b) {
    const j = await getJson(http, `https://api.ashbyhq.com/posting-api/job-board/${b.slug}?includeCompensation=true`);
    return (j.jobs || []).map((x) => { const loc = [x.location, ...(x.secondaryLocations || []).map((s) => s.location)].filter(Boolean).join(" "); return [{ source: "ashby", ...flag(/^remote$/i.test(x.workplaceType) ? true : /site|hybrid/i.test(x.workplaceType || "") ? false : undefined), sourceId: String(x.id), title: x.title, company: b.name, location: loc, url: x.jobUrl, postedDate: isoDate(x.publishedAt), description: [x.descriptionPlain, x.compensation?.compensationTierSummary && `Pay: ${x.compensation.compensationTierSummary}`].filter(Boolean).join("\n") }, !!x.isRemote]; });
  },
  async lever(http, b) {
    const j = await getJson(http, `https://api.lever.co/v0/postings/${b.slug}?mode=json`);
    return (j || []).map((x) => [{ source: "lever", ...flag(x.workplaceType === "remote" ? true : /site|hybrid/.test(x.workplaceType || "") ? false : undefined), sourceId: String(x.id), title: x.text, company: b.name, location: x.categories?.location || "", url: x.hostedUrl, postedDate: isoDate(x.createdAt), description: `${x.descriptionPlain || ""}\n${x.additionalPlain || ""}`.trim() }, x.workplaceType === "remote"]);
  },
  async workable(http, b) {
    const j = await getJson(http, `https://apply.workable.com/api/v3/accounts/${b.slug}/jobs`, { query: "", location: [], department: [], worktype: [], remote: [] });
    return (j.results || []).map((x) => { const l = x.location || {}; return [{ source: "workable", ...flag(x.remote === true ? true : undefined), sourceId: x.shortcode, title: x.title, company: b.name, location: [l.city, l.country].filter(Boolean).join(", "), url: `https://apply.workable.com/${b.slug}/j/${x.shortcode}/`, postedDate: isoDate(x.published), description: "" }, !!x.remote]; });
  },
};

// the same role on the employer's own board: { board, listing } or none; sure = every board answered
async function findDirect(job, known, http) {
  let sure = true;
  const guesses = known.length ? known.map((b) => [b.kind, b.slug, b.name]) : ["greenhouse", "ashby", "lever"].flatMap((k) => slugs(job.company).map((s) => [k, s, job.company]));
  for (const [kind, slug, name] of guesses) {
    try {
      const board = { name, kind, slug, enabled: true };
      const hit = (await KINDS[kind](http, board)).find(([l]) => l.url && sameRole(job, l));
      if (hit) return { board, listing: hit[0], sure: true };
    } catch (e) { if (!/HTTP 4\d\d/.test(e.message)) sure = false; }
  }
  return { sure };
}

export const boards = {
  id: "boards",
  label: "Company career boards",
  plan(profile, ctx) {
    // take turns between the job-board hosts, so no single one sets the pace
    const byKind = {};
    for (const b of ctx.boards || []) if (b.enabled !== false && KINDS[b.kind]) (byKind[b.kind] ||= []).push(b);
    const lists = Object.values(byKind), mixed = [];
    for (let i = 0; i < Math.max(0, ...lists.map((l) => l.length)); i++) for (const l of lists) if (l[i]) mixed.push(l[i]);
    return mixed.map((b) => ({ id: `boards|${profile.id}|${b.kind}|${b.slug}`, profileId: profile.id, source: "boards", kind: "search", params: { board: b } }));
  },
  async run(it, http, ctx) {
    if (it.kind === "direct") return { listings: [], next: [], direct: { jobKey: it.params.job.key, miss: it.params.miss, ...(await findDirect(it.params.job, it.params.known, http)) } };
    const b = it.params.board;
    const r = await safeRun("boards", async () => {
      const since = new Date(ctx.since).toISOString().slice(0, 10);
      const every = await KINDS[b.kind](http, b);
      const listings = every
        .filter(([l, remote, updated]) => (!l.postedDate || (updated || l.postedDate) >= since) && locationOk(l.location, remote, ctx.profile))
        .map(([l]) => l);
      // the full list of open roles, so ones that vanished can be marked closed. An empty answer is treated as unknown.
      const board = OWN_BOARD.has(b.kind) && every.length ? { source: b.kind, company: b.name, ids: every.map(([l]) => l.sourceId) } : null;
      return { listings, next: [], board };
    });
    if (r.failure) r.failure = `boards: ${b.name} (${b.kind}/${b.slug}): ${r.failure.replace(/^boards: /, "")}`;
    return r;
  },
  async describe(listing) { return listing.description || ""; },
};
