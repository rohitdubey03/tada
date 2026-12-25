// A run is a persisted queue of small work items, processed in bounded batches so Chrome can stop
// the background worker at any time without losing progress.
import { DEFAULT_SETTINGS } from "../core/defaults.js";
import { validateProfile, profileSearchHash } from "../core/profile.js";
import { elsewhere } from "../core/places.js";
import { titleMatch, alreadyApplied, notReal } from "../core/filters.js";
import { analyze, READER } from "../core/analyze.js";
import { scoreJob, scoreSaved } from "../core/score.js";
import { jobKey, roleId, upsert, listingId } from "../core/dedupe.js";
import { extractSkills } from "../core/skills.js";
import { historyStats, applyPersonal } from "../core/personal.js";
import { topTerms, seedsFrom } from "../core/likeness.js";
import { rememberLogos } from "../core/logos.js";
import { bestUrl, wantsDirect, knownBoards, missKey } from "../core/direct.js";
import { normCompany } from "../core/filters.js";
import { isClosed, hideOff, linkedinChecks } from "../core/closed.js";
import { loadIndexes } from "../sync/registers.js";

// job feeds first: one request returns many roles, so the first matches show up early
const SOURCE_ORDER = ["arbeitnow", "relocateme", "remotive", "himalayas", "remoteok", "jobicy", "weworkremotely", "workingnomads", "hnhiring", "boards", "workable", "remoterocketship", "linkedin"];

const DAY = 86400000;
const MAX_BACK_DAYS = 30;
const iso = (ms) => new Date(ms).toISOString();

export async function getSettings(db) {
  const s = (await db.getMeta("settings")) || {};
  return { ...DEFAULT_SETTINGS, ...s, schedule: { ...DEFAULT_SETTINGS.schedule, ...(s.schedule || {}) }, weights: { ...DEFAULT_SETTINGS.weights, ...(s.weights || {}) } };
}

export async function startRun(db, deps, { onlyProfileId, days } = {}) {
  const active = await db.getMeta("activeRun");
  if (active) { const r = await db.getRun(active); if (r && r.status === "running") return active; }
  const now = deps.now();
  const boards = (await db.getBoards()).filter((b) => b.enabled !== false);
  const profiles = (await db.getProfiles()).map((p) => validateProfile(p)).filter((r) => r.ok && r.profile.active)
    .map((r) => r.profile).filter((p) => !onlyProfileId || p.id === onlyProfileId);
  const runId = `run-${iso(now)}`;
  await db.clearOtherRuns(runId);
  // runs still marked running that aren't the active one were lost (two starts at once, a crash)
  for (const old of await db.getRuns(20)) if (old.status === "running" && old.id !== runId) {
    await db.putRun({ ...old, status: "interrupted", finishedAt: old.finishedAt || iso(now), summary: old.summary || { newJobs: old.newJobKeys?.length || 0, failures: [] } });
  }
  const run = { id: runId, startedAt: iso(now), status: "running", trigger: deps.trigger || "manual", profiles: {}, perSource: {}, describeCount: {}, newJobKeys: [] };
  for (const profile of profiles) { run.profiles[profile.id] = profile; run.describeCount[profile.id] = 0; }
  // fast sources first, so the first roles appear within a couple of minutes
  const ordered = Object.entries(deps.sources).sort(([a], [b]) => (SOURCE_ORDER.indexOf(a) + 1 || 99) - (SOURCE_ORDER.indexOf(b) + 1 || 99));
  for (const [sid, source] of ordered) {
    for (const profile of profiles) {
      const hash = profileSearchHash(profile);
      const cp = await db.getCheckpoint(profile.id, sid);
      // after a long break, one run looks back at most 30 days: older roles are mostly filled, and it keeps the run short
      const since = days != null ? now - days * DAY : cp && cp.hash === hash ? Math.max(Date.parse(cp.at), now - MAX_BACK_DAYS * DAY) : now - profile.lookbackDays * DAY;
      const items = source.plan(profile, { profile, since, now, boards }).map((it) => ({ ...it, runId }));
      await db.enqueue(runId, items);
      run.perSource[`${profile.id}|${sid}`] = { profileId: profile.id, profileName: profile.name, source: sid, since, hash, queued: items.length, done: 0, failures: [], listings: 0, newJobs: 0 };
    }
  }
  // last: are the LinkedIn-only roles you might still apply to open?
  const checker = deps.sources.linkedin && profiles[0];
  if (checker) {
    const ids = linkedinChecks(await db.allJobs(), new Map((await db.allListings()).map((l) => [l.id, l])), now);
    await db.enqueue(runId, ids.map((sourceId) => ({ id: `linkedin|check|${sourceId}`, profileId: checker.id, source: "linkedin", kind: "check", params: { sourceId }, runId })));
  }
  // roles whose description was never read (over the limit, or the page didn't load), or was read by older rules
  const reads = await toRead(db, deps.sources);
  if (reads.length && profiles[0]) await db.enqueue(runId, reads.map((l) => ({ id: `${l.source}|read|${l.sourceId}`, profileId: profiles[0].id, source: l.source, kind: "read", params: { id: l.id }, runId })));
  // roles already saved whose LinkedIn page is still in the way
  if (deps.sources.boards && profiles[0]) {
    const misses = (await db.getMeta("directMiss")) || {};
    const want = (await db.allJobs()).filter((j) => wantsDirect(j, boards, misses, now)).sort((a, b) => b.score - a.score).slice(0, 20);
    for (const j of want) await queueDirect(db, run, j, profiles[0].id, boards);
  }
  await db.putRun(run);
  await db.setMeta("activeRun", runId);
  return runId;
}

const MAX_READS = 60, READ_TRIES = 3; // descriptions caught up on per run, and tries before giving up on one
const ONE_BY_ONE = new Set(["linkedin", "relocateme", "remoterocketship"]); // the others send descriptions along with the list
async function toRead(db, sources) {
  const jobs = new Map((await db.allJobs()).map((j) => [j.key, j]));
  return (await db.allListings()).filter((l) => ONE_BY_ONE.has(l.source) && sources[l.source] && !l.goneAt && (l.readTries || 0) < READ_TRIES)
    .map((l) => [l, jobs.get(l.jobKey)])
    .filter(([l, j]) => j && !j.closedAt && !hideOff(j) && ["new", "clicked", "shortlisted"].includes(j.status) && (l.thin ? !j.analysis?.read : !(j.analysis?.v >= READER)))
    .sort((a, b) => (b[1].status === "shortlisted") - (a[1].status === "shortlisted") || b[1].score - a[1].score).slice(0, MAX_READS).map(([l]) => l);
}

const MAX_DIRECT = 40; // employer-board lookups per run
async function queueDirect(db, run, job, profileId, boards) {
  const c = normCompany(job.company), ps = run.perSource[`${profileId}|boards`];
  run.direct ||= [];
  if (!ps || run.direct.includes(job.key) || run.direct.length >= MAX_DIRECT) return;
  run.direct.push(job.key);
  await db.enqueue(run.id, [{ id: `boards|direct|${c}|${job.key}`, profileId, source: "boards", kind: "direct", params: { job: { key: job.key, title: job.title, company: job.company, location: job.location }, known: knownBoards(job, boards).filter((b) => b.kind !== "workable"), miss: missKey(job, boards) }, runId: run.id }]);
}

// Record which listings are gone or back, then settle whether each touched role is closed.
async function applyPresence(db, run, changes, now) {
  const keys = new Set();
  for (const { listing, gone } of changes) {
    await db.putListing({ ...listing, goneAt: gone ? listing.goneAt || iso(now) : null, checkedAt: iso(now) });
    keys.add(listing.jobKey);
  }
  for (const key of keys) {
    const job = await db.getJob(key);
    if (!job) continue;
    const closed = isClosed(await db.listingsFor(key));
    if (closed === !!job.closedAt) continue;
    await db.patchJobs([[key, { closedAt: closed ? iso(now) : null }]]);
    if (closed) run.closed = (run.closed || 0) + 1;
  }
}

// what tada makes of one listing: the ad's text judged by the rules, plus the points that come from you
function judge(deps, settings, applied, now, l, desc, profile, match) {
  const analysis = { ...analyze(`${l.title}\n${desc}`, l.location, profile.boostWords, settings.home, { remote: l.remote }), read: !!desc };
  if (desc) { analysis.skills = extractSkills(`${l.title}\n${desc}`, settings.extraSkills || []); analysis.terms = topTerms(`${l.title}\n${desc}`); }
  return personal(deps, settings, applied, now, l, { ...scoreJob({ title: l.title, location: l.location, description: desc }, analysis, profile, match, settings.weights), analysis }, profile);
}
function personal(deps, settings, applied, now, l, scored, profile) {
  deps._stats[profile.id] ||= historyStats(applied, profile);
  const p = applyPersonal({ company: l.company, title: l.title, location: l.location, score: scored.total, breakdown: scored.breakdown, analysis: scored.analysis, key: l.jobKey }, { stats: deps._stats[profile.id], watchlist: settings.watchlist || [], profile, sponsors: deps._sponsors, home: settings.home, age: settings.visaAge, now, likes: deps._likes }, settings.weights);
  return { ...scored, total: p.score, breakdown: p.breakdown, visaCountry: p.visaCountry };
}

async function readOne(db, deps, run, item, settings, source, now) {
  const l = await db.getListing(item.params.id), job = l && await db.getJob(l.jobKey);
  if (!job) return;
  const desc = (await source.describe(l, deps.http)) || "";
  if (!desc) { await db.putListing({ ...l, readTries: (l.readTries || 0) + 1 }); return; }
  const mine = Object.values(run.profiles).filter((p) => titleMatch(job.title, p)).sort((a, b) => job.profileIds.includes(b.id) - job.profileIds.includes(a.id))[0];
  if (!mine) return;
  const s = judge(deps, settings, deps._applied, now, l, desc, mine, titleMatch(job.title, mine));
  await db.updateJob(job.key, (j) => j && { ...j, ...(l.apply ? { apply: l.apply } : {}), score: s.total, breakdown: s.breakdown, hardFail: s.hardFail, analysis: s.analysis, visaCountry: s.visaCountry });
  const { thin, readTries, ...rest } = l;
  await db.putListing(rest);
}

const RETRIES = 2; // extra tries for a failed search, at the end of the run
async function processItem(db, deps, run, item, settings, boards) {
  const key = `${item.profileId}|${item.source}`;
  const ps = run.perSource[key];
  const profile = run.profiles[item.profileId];
  const source = deps.sources[item.source];
  if (!ps || !profile || !source) return;
  // link lookups and "still open?" checks are extras: they don't decide whether the source finished its searches
  const extra = ["direct", "check", "read"].includes(item.kind);
  if (ps.stopped) { if (!extra) ps.done++; return; }
  const now = deps.now();
  if (item.kind === "read") return readOne(db, deps, run, item, settings, source, now);
  const ctx = { profile, since: ps.since, now, boards };
  const res = await source.run(item, deps.http, ctx);
  res.listings ||= [];
  // the company has no page at this address any more: note it, but nothing was missed, so it isn't a problem with the run
  if (res.failure && item.source === "boards" && !extra && /HTTP (404|410)$/.test(res.failure) && item.params?.board) {
    const b = item.params.board; run.goneBoards ||= {}; run.goneBoards[`${b.kind}|${b.slug}`] = b.name;
    res.failure = null;
  } else if (item.source === "boards" && !extra && !res.failure && item.params?.board?.misses) (run.backBoards ||= []).push(`${item.params.board.kind}|${item.params.board.slug}`);
  if (res.failure) {
    // the streak counts different searches, so one bad search retried isn't taken for a block
    const base = item.id.replace(/\|again\d$/, "");
    if (base !== ps.lastBad) ps.streak = (ps.streak || 0) + 1;
    ps.lastBad = base;
    // a one-off hiccup: put the search at the back of the queue and only report it if it keeps failing
    if (!extra && (item.tries || 0) < RETRIES && ps.streak < 3 && item.source !== "boards") {
      const tries = (item.tries || 0) + 1;
      await db.enqueue(run.id, [{ ...item, id: `${base}|again${tries}`, tries }]);
      ps.retried = (ps.retried || 0) + (tries === 1);
      return;
    }
    if (!ps.failures.includes(res.failure)) ps.failures.push(res.failure);
    if (ps.streak >= 3 && item.source !== "boards") { ps.stopped = true; ps.failures.push(`${item.source}: stopped after 3 errors in a row for ${profile.name}; will retry next run`); }
  } else { ps.streak = 0; ps.lastBad = null; }
  if (res.next?.length) { await db.enqueue(run.id, res.next.map((n) => ({ ...n, runId: run.id }))); ps.queued += res.next.length; }
  ps.listings += res.listings.length;
  if (rememberLogos(deps._logos, res.listings)) await db.setMeta("logos", deps._logos);
  const applied = deps._applied;
  for (const l of res.listings) {
    const match = titleMatch(l.title, profile);
    if (!match || notReal(l.company) || elsewhere(l.location, profile.locations) || alreadyApplied(l.company, l.title, applied, { location: l.location, now })) continue;
    const rid = roleId(l.company, l.title, l.location), known = await db.getListing(listingId(l));
    // the role as saved, even if another site wrote its place differently
    const key2 = (known && await db.getJob(known.jobKey) ? known.jobKey : null) || (rid && deps._roles.get(rid)) || (rid ? jobKey(l.company, l.title, l.location) : `${listingId(l)}|${jobKey(l.company, l.title, l.location)}`);
    const existing = await db.getJob(key2);
    let scored, thin = false;
    if (known && existing && !known.thin && (existing.analysis?.v >= READER || !existing.analysis)) {
      scored = existing.profileIds.includes(profile.id) ? { total: existing.score, breakdown: existing.breakdown, hardFail: existing.hardFail, analysis: existing.analysis }
        : personal(deps, settings, applied, now, { ...l, jobKey: key2 }, scoreSaved(existing, profile, settings), profile);
    } else {
      let desc = l.description || "";
      if (!desc && run.describeCount[profile.id] < settings.maxDescribe) {
        run.describeCount[profile.id]++;
        desc = (await source.describe(l, deps.http)) || "";
      }
      thin = !desc;
      scored = judge(deps, settings, applied, now, { ...l, jobKey: key2 }, desc, profile, match);
    }
    // read the role again only now: you may have changed it while the ad was loading
    let isNew = false;
    const job = await db.updateJob(key2, (cur) => { const r = upsert(cur, l, scored, profile.id, iso(now)); isNew = r.isNew; const { offTarget, ...j } = r.job; return { ...j, key: key2 }; });
    if (rid) deps._roles.set(rid, key2);
    const { description, ...rest } = l;
    await db.putListing({ ...rest, id: listingId(l), jobKey: key2, firstSeen: known?.firstSeen || iso(now), lastSeen: iso(now), ...(thin ? { thin: true, readTries: known?.readTries || 0 } : {}) });
    // the link that opens: the employer's page where there is one, LinkedIn for Easy Apply
    if (l.apply) job.apply = l.apply;
    const all = await db.listingsFor(job.key), url = bestUrl(job, new Map(all.map((x) => [x.id, x.url])));
    // listed again: a closed role may be open after all
    await db.patchJobs([[job.key, { url, ...(l.apply ? { apply: l.apply } : {}), ...(job.closedAt && !isClosed(all) ? { closedAt: null } : {}) }]]);
    if (wantsDirect({ ...job, url }, boards, deps._misses, now)) await queueDirect(db, run, job, profile.id, boards);
    if (isNew && !run.newJobKeys.includes(job.key)) { run.newJobKeys.push(job.key); ps.newJobs++; }
  }
  if (res.board) {
    const open = new Set(res.board.ids);
    // two boards under one name: can't tell whose role went missing, so leave them alone
    const twins = boards.filter((b) => b.enabled !== false && b.kind === res.board.source && b.name === res.board.company).length > 1;
    const mine = twins ? [] : deps._listings.get(`${res.board.source}|${res.board.company}`) || [];
    await applyPresence(db, run, mine.filter((l) => !open.has(l.sourceId) !== !!l.goneAt).map((l) => ({ listing: l, gone: !open.has(l.sourceId) })), now);
  }
  if (res.direct) {
    const { jobKey, miss, board, listing, sure } = res.direct, job = await db.getJob(jobKey);
    if (listing && job) {
      const id = listingId(listing), { description, ...rest } = listing;
      await db.putListing({ ...rest, id, jobKey, firstSeen: iso(now), lastSeen: iso(now) });
      const next = { ...job, listingIds: [...new Set([...job.listingIds, id])] };
      const urls = new Map((await db.listingsFor(jobKey)).map((x) => [x.id, x.url]));
      await db.updateJob(jobKey, (j) => j && { ...j, listingIds: next.listingIds, url: bestUrl({ ...j, listingIds: next.listingIds }, urls) });
      // that company's board is worth searching from now on
      const all = await db.getBoards();
      if (!all.some((b) => b.kind === board.kind && (b.slug === board.slug || b.name === board.name))) { const b = { ...board, found: true }; await db.replaceBoards([...all, b]); boards.push(b); }
    } else if (sure) { deps._misses[miss] = iso(now); await db.setMeta("directMiss", deps._misses); }
  }
  if (res.check) {
    const l = await db.getListing(res.check.id);
    if (l && res.check.apply) { await db.updateJob(l.jobKey, (j) => (j && !j.apply ? { ...j, apply: res.check.apply } : null)); }
    if (l) await applyPresence(db, run, [{ listing: l, gone: res.check.gone }], now);
  }
  if (!extra) ps.done++;
}

const MAX_MISSES = 3; // runs in a row without a page before a board is switched off
async function settleBoards(db, run, now) {
  const gone = run.goneBoards || {}, back = new Set(run.backBoards || []);
  if (!Object.keys(gone).length && !back.size) return;
  const id = (b) => `${b.kind}|${b.slug}`;
  await db.replaceBoards((await db.getBoards()).map((b) => {
    if (back.has(id(b))) { const { misses, ...rest } = b; return rest; }
    if (!(id(b) in gone)) return b;
    const misses = (b.misses || 0) + 1;
    return misses >= MAX_MISSES ? { ...b, misses, enabled: false, goneAt: iso(now) } : { ...b, misses };
  }));
}

async function finish(db, run, now) {
  await settleBoards(db, run, now);
  const failures = [];
  for (const ps of Object.values(run.perSource)) {
    // searches that never ran mean this window wasn't covered: keep the old 'since' so the next run covers it
    if (ps.done < ps.queued && !ps.stopped) ps.failures.push(`${ps.source}: ${ps.queued - ps.done} of ${ps.queued} searches didn't finish; the next run will cover them`);
    failures.push(...ps.failures);
    if (!ps.failures.length) await db.setCheckpoint(ps.profileId, ps.source, run.startedAt, ps.hash);
  }
  run.status = "done";
  run.finishedAt = iso(now);
  run.summary = { newJobs: run.newJobKeys.length, failures, closed: run.closed || 0 };
  await db.putRun(run);
  await db.setMeta("activeRun", null);
  return { done: true, summary: run.summary, run };
}

export async function tick(db, deps, budgetMs = 20000) {
  const runId = await db.getMeta("activeRun");
  if (!runId) return { done: true, idle: true };
  const run = await db.getRun(runId);
  if (!run || run.status !== "running") { await db.setMeta("activeRun", null); return { done: true, idle: true }; }
  const settings = await getSettings(db);
  const boards = await db.getBoards();
  deps._applied = await db.getApplied();
  deps._stats = {};
  deps._roles = new Map();
  for (const j of await db.allJobs()) { const id = roleId(j.company, j.title, j.location); if (id && !deps._roles.has(id)) deps._roles.set(id, j.key); }
  deps._misses = (await db.getMeta("directMiss")) || {};
  deps._listings = new Map();
  for (const l of await db.allListings()) { const k = `${l.source}|${l.company}`; if (!deps._listings.has(k)) deps._listings.set(k, []); deps._listings.get(k).push(l); }
  deps._sponsors = await loadIndexes(db);
  deps._logos = (await db.getMeta("logos")) || {};
  deps._likes = (settings.likes?.length || settings.learnLikes !== false) ? seedsFrom(settings, settings.learnLikes === false ? [] : await db.allJobs()) : [];
  const start = deps.clock();
  for (;;) {
    const [item] = await db.takeBatch(runId, 1);
    if (!item) return finish(db, run, deps.now());
    await processItem(db, deps, run, item, settings, boards);
    // stopped while this item was running: leave the run as cancelled, save nothing more
    if ((await db.getMeta("activeRun")) !== runId) return { done: true, stopped: true, run: await db.getRun(runId) };
    await db.complete(item.id);
    run.touchedAt = iso(deps.now());
    await db.putRun(run);
    if (deps.clock() - start >= budgetMs) return { done: false, run };
  }
}

// A run cut off hours ago (the computer slept or Chrome was closed) isn't continued: its roles would look like they
// came from now. It ends where it stopped, sources it finished keep their progress, and a new run covers the rest.
const STALLED = 60 * 60000;
export async function endStalled(db, now) {
  const runId = await db.getMeta("activeRun"), run = runId && await db.getRun(runId);
  if (run?.status !== "running" || now - Date.parse(run.touchedAt || run.startedAt) <= STALLED) return null;
  await db.clearQueue(runId);
  for (const ps of Object.values(run.perSource)) if (ps.done >= ps.queued && !ps.failures.length && !ps.stopped) await db.setCheckpoint(ps.profileId, ps.source, run.startedAt, ps.hash);
  Object.assign(run, { status: "interrupted", finishedAt: run.touchedAt || run.startedAt, summary: { newJobs: run.newJobKeys.length, failures: [], closed: run.closed || 0 } });
  await db.putRun(run);
  await db.setMeta("activeRun", null);
  return run;
}

// Start a run, or say what's already happening. A wider or single-profile search asked for during a
// run is remembered and started when the current one ends, instead of being silently dropped.
export async function requestRun(db, deps, opts = {}) {
  await endStalled(db, deps.now());
  const active = await db.getMeta("activeRun");
  const cur = active ? await db.getRun(active) : null;
  if (cur?.status === "running") {
    if (opts.days != null || opts.onlyProfileId) { await db.setMeta("pendingRun", { ...(opts.days != null ? { days: opts.days } : {}), ...(opts.onlyProfileId ? { onlyProfileId: opts.onlyProfileId } : {}) }); return { runId: active, queued: true }; }
    return { runId: active, running: true };
  }
  return { runId: await startRun(db, deps, opts), started: true };
}
export async function takePendingRun(db) {
  const p = await db.getMeta("pendingRun");
  if (p) await db.setMeta("pendingRun", null);
  return p || null;
}

export async function cancelRun(db) {
  const runId = await db.getMeta("activeRun");
  if (!runId) return;
  const run = await db.getRun(runId);
  await db.clearQueue(runId);
  await db.setMeta("activeRun", null);
  await db.setMeta("pendingRun", null);
  // sources that finished cleanly before Stop keep their progress
  if (run) for (const ps of Object.values(run.perSource)) if (ps.done >= ps.queued && !ps.failures.length && !ps.stopped) await db.setCheckpoint(ps.profileId, ps.source, run.startedAt, ps.hash);
  if (run) { run.status = "cancelled"; run.finishedAt = new Date().toISOString(); run.summary = { newJobs: run.newJobKeys.length, failures: [], stopped: true }; await db.putRun(run); }
}
