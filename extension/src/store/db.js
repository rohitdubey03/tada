// IndexedDB store: the extension's source of truth.
const VERSION = 1;
const STORES = {
  jobs: { keyPath: "key" },
  listings: { keyPath: "id", index: ["jobKey", "jobKey"] },
  runs: { keyPath: "id", index: ["startedAt", "startedAt"] },
  queue: { keyPath: "id", index: ["runId", "runId"] },
  checkpoints: { keyPath: "id" },
  profiles: { keyPath: "id" },
  boards: { keyPath: "id" },
  applied: { keyPath: "id", autoIncrement: true },
  meta: { keyPath: "k" },
};
const EXPORTABLE = ["jobs", "listings", "runs", "checkpoints", "profiles", "boards", "applied", "meta"];

const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const done = (tx) => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });

export async function openDb(name = "jobfinder") {
  const open = indexedDB.open(name, VERSION);
  open.onupgradeneeded = () => {
    const d = open.result;
    for (const [s, o] of Object.entries(STORES)) {
      if (d.objectStoreNames.contains(s)) continue;
      const st = d.createObjectStore(s, { keyPath: o.keyPath, autoIncrement: !!o.autoIncrement });
      if (o.index) st.createIndex(o.index[0], o.index[1]);
    }
  };
  const d = await req(open);
  let seq = Date.now() * 1000;
  const store = (s, mode = "readonly") => d.transaction(s, mode).objectStore(s);
  const all = (s) => req(store(s).getAll());
  const get = async (s, k) => (await req(store(s).get(k))) ?? null;
  const put = async (s, v) => { const tx = d.transaction(s, "readwrite"); tx.objectStore(s).put(v); await done(tx); };
  const putMany = async (s, vs) => { const tx = d.transaction(s, "readwrite"); vs.forEach((v) => tx.objectStore(s).put(v)); await done(tx); };
  const replace = async (s, vs) => { const tx = d.transaction(s, "readwrite"); const o = tx.objectStore(s); o.clear(); vs.forEach((v) => o.put(v)); await done(tx); };

  const api = {
    raw: d,
    getJob: (k) => get("jobs", k),
    putJob: (j) => put("jobs", j),
    putJobs: (js) => putMany("jobs", js),
    // change a role as it is now, in one step, so two parts of tada can't undo each other's changes. fn returns the new role, or nothing to leave it.
    async updateJob(key, fn) {
      const tx = d.transaction("jobs", "readwrite"), o = tx.objectStore("jobs"), cur = (await req(o.get(key))) ?? null, next = fn(cur);
      if (next) o.put(next);
      await done(tx);
      return next || cur;
    },
    // the same for several roles in one step
    async updateJobs(keys, fn) {
      const tx = d.transaction("jobs", "readwrite"), o = tx.objectStore("jobs");
      await Promise.all(keys.map(async (k) => { const next = fn((await req(o.get(k))) ?? null); if (next) o.put(next); }));
      await done(tx);
    },
    getJobs: (keys) => { const o = store("jobs"); return Promise.all(keys.map((k) => req(o.get(k)))); },
    hasMeta: async (k) => (await req(store("meta").count(k))) > 0,
    async patchJobs(patches) {
      const tx = d.transaction("jobs", "readwrite"), o = tx.objectStore("jobs");
      for (const [key, p] of patches) { const cur = await req(o.get(key)); if (cur) o.put({ ...cur, ...p }); }
      await done(tx);
    },
    async deleteJobs(keys) { const tx = d.transaction("jobs", "readwrite"); keys.forEach((k) => tx.objectStore("jobs").delete(k)); await done(tx); },
    allJobs: () => all("jobs"),
    putListing: (l) => put("listings", l),
    getListing: (id) => get("listings", id),
    allListings: () => all("listings"),
    listingsFor: (jobKey) => req(store("listings").index("jobKey").getAll(jobKey)),

    async enqueue(runId, items) {
      const tx = d.transaction("queue", "readwrite");
      const o = tx.objectStore("queue");
      for (const it of items) {
        const id = it.id;
        const existing = await req(o.get(id));
        // the same search twice in one run runs once; a leftover from another run is replaced
        if (!existing || existing.runId !== runId) o.put({ ...it, runId, seq: seq++ });
      }
      await done(tx);
    },
    async takeBatch(runId, n) {
      const items = await req(store("queue").index("runId").getAll(runId));
      return items.sort((a, b) => a.seq - b.seq).slice(0, n);
    },
    async complete(id) { const tx = d.transaction("queue", "readwrite"); tx.objectStore("queue").delete(id); await done(tx); },
    async queueCount(runId, profileId, source) {
      const items = await req(store("queue").index("runId").getAll(runId));
      return items.filter((i) => (!profileId || i.profileId === profileId) && (!source || i.source === source)).length;
    },
    // searches left behind by runs that ended without finishing (worker stopped, extension reloaded)
    clearOtherRuns: async (runId) => { for (const i of await req(store("queue").getAll())) if (i.runId !== runId) { const tx = d.transaction("queue", "readwrite"); tx.objectStore("queue").delete(i.id); await done(tx); } },
    clearQueue: async (runId) => { for (const i of await req(store("queue").index("runId").getAll(runId))) { const tx = d.transaction("queue", "readwrite"); tx.objectStore("queue").delete(i.id); await done(tx); } },

    getCheckpoint: (profileId, source) => get("checkpoints", `${profileId}|${source}`),
    setCheckpoint: (profileId, source, at, hash) => put("checkpoints", { id: `${profileId}|${source}`, at, hash }),
    clearCheckpoints: async (profileId) => { for (const c of await all("checkpoints")) if (c.id.startsWith(`${profileId}|`)) { const tx = d.transaction("checkpoints", "readwrite"); tx.objectStore("checkpoints").delete(c.id); await done(tx); } },

    putRun: (r) => put("runs", r),
    getRun: (id) => get("runs", id),
    async getRuns(limit = 50) { return (await all("runs")).sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1)).slice(0, limit); },

    getProfiles: () => all("profiles"),
    putProfile: (p) => put("profiles", p),
    async deleteProfile(id) { const tx = d.transaction("profiles", "readwrite"); tx.objectStore("profiles").delete(id); await done(tx); },

    getBoards: () => all("boards"),
    replaceBoards: (bs) => replace("boards", bs.map((b) => ({ ...b, id: `${b.kind}|${b.slug}` }))),
    getApplied: () => all("applied"),
    replaceApplied: (as) => replace("applied", as.map(({ id, ...a }) => a)),

    getMeta: async (k) => (await get("meta", k))?.v ?? null,
    setMeta: (k, v) => put("meta", { k, v }),

    async exportAll() {
      const out = {};
      for (const s of EXPORTABLE) out[s] = await all(s);
      return out;
    },
    async importAll(data) {
      for (const s of EXPORTABLE) await replace(s, data[s] || []);
    },
  };
  return announcing(api);
}

// Tell tada's other pages what changed, so an open dashboard re-reads only that instead of everything every few seconds.
const ROLES = { putJob: (j) => [j.key], putJobs: (js) => js.map((j) => j.key), updateJob: (k) => [k], updateJobs: (ks) => ks, patchJobs: (ps) => ps.map(([k]) => k), deleteJobs: (ks) => ks };
const QUIET = /^(get|has|all|export|listings|take|queueCount|putListing|enqueue|complete|clear|setCheckpoint)/;
let channel = null;
const line = () => (channel ??= globalThis.chrome?.runtime?.id ? new BroadcastChannel("tada-db") : false);
export function onDbChange(fn) { if (line()) channel.onmessage = (e) => fn(e.data); }
function announcing(api) {
  api.announce = (c) => { if (line()) channel.postMessage(c); };
  for (const [name, fn] of Object.entries(api)) {
    if (typeof fn !== "function" || name === "announce" || QUIET.test(name)) continue;
    api[name] = async (...args) => {
      const out = await fn(...args);
      const keys = ROLES[name]?.(...args);
      if (name === "importAll") api.announce({ all: true }); else if (!keys) api.announce({ rest: true }); else if (keys.length) api.announce({ jobs: keys });
      return out;
    };
  }
  return api;
}
