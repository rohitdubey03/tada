// Applies job emails to roles. Keeps a short log (sender, one sentence, what changed) and a fingerprint
// of each email already looked at, never the emails themselves. Nothing leaves this browser.
import { decide, mailId, parseAtom } from "../core/mail.js";
import { withHistory } from "../core/insights.js";

const FEED = "https://mail.google.com/mail/feed/atom";
export function fingerprintOf(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  return ((b >>> 0).toString(36) + (a >>> 0).toString(36));
}

// mails: [{from,email,subject,text,at,full?}] -> what changed
export async function applyMails(db, mails, nowIso = new Date().toISOString()) {
  const seen = (await db.getMeta("mailSeen")) || {}, log = (await db.getMeta("mailLog")) || [];
  const jobs = await db.allJobs(), done = [];
  let dirty = false;
  for (const m of mails) {
    const id = fingerprintOf(mailId(m)), level = m.full ? 2 : 1;
    if ((seen[id] || 0) >= level) continue;
    seen[id] = level; dirty = true;
    const old = log.find((x) => x.id === id);
    if (old && !old.pending) continue;                  // already acted on, or you answered it
    const d = decide(m, jobs);
    if (!d) { continue; }
    if (old) log.splice(log.indexOf(old), 1);           // the opened email says more than the preview did
    const entry = { id, at: m.at, seenAt: nowIso, from: m.from || m.email, quote: d.quote, status: d.status };
    if (d.action === "set") {
      const i = jobs.findIndex((j) => j.key === d.key), job = jobs[i];
      jobs[i] = await db.updateJob(d.key, (j) => j && { ...withHistory(j, d.status, m.at), prevStatus: j.status });
      Object.assign(entry, { key: d.key, prev: job.status });
      done.push({ ...entry, job: jobs[i] });
    } else Object.assign(entry, { keys: d.keys, pending: true });
    log.unshift(entry);
  }
  if (dirty) {
    const keep = Object.entries(seen).slice(-3000);
    await db.setMeta("mailSeen", Object.fromEntries(keep));
    await db.setMeta("mailLog", log.slice(0, 200));
  }
  return done;
}

export async function undoMail(db, id) {
  const log = (await db.getMeta("mailLog")) || [], e = log.find((x) => x.id === id);
  if (!e || e.pending || e.undone) return false;
  await db.updateJob(e.key, (job) => (job && job.status === e.status ? { ...job, status: e.prev, statusAt: new Date().toISOString(), history: (job.history || []).filter((h) => !(h.status === e.status && h.at === e.at)) } : null));
  e.undone = true; await db.setMeta("mailLog", log);
  return true;
}

// your answer to an email tada wasn't sure about; status null = ignore
export async function answerMail(db, id, key, status) {
  const log = (await db.getMeta("mailLog")) || [], e = log.find((x) => x.id === id);
  if (!e?.pending) return false;
  e.pending = false;
  if (status) {
    const job = await db.getJob(key);
    if (job) { Object.assign(e, { key, status, prev: job.status }); await db.updateJob(key, (j) => j && withHistory(j, status, e.at)); }
  } else e.ignored = true;
  await db.setMeta("mailLog", log);
  return true;
}

export async function pollFeed(fetchImpl) {
  let r;
  try { r = await fetchImpl(FEED, { credentials: "include", cache: "no-store" }); } catch { return { ok: false }; }
  const mails = r.status === 200 ? parseAtom(await r.text()) : null;
  return mails ? { ok: true, mails } : { ok: false };
}
