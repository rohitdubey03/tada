import { placeOk } from "../core/places.js";
// fetch wrapper: per-host pacing, no cookies, 429 -> wait 5 s and retry, then 15 s and retry.
// LinkedIn refuses the odd request at random and answers the same one seconds later.
const WAITS = [5000, 15000];
export class RateLimited extends Error {}

export function createHttp({ fetchImpl = globalThis.fetch?.bind(globalThis), now = () => Date.now(),
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)), delays = { "linkedin.com": 3000 }, defaultDelay = 300 } = {}) {
  const last = new Map();
  async function pace(host) {
    const gap = Object.entries(delays).find(([h]) => host.endsWith(h))?.[1] ?? defaultDelay;
    if (last.has(host)) {
      const wait = gap - (now() - last.get(host));
      if (wait > 0) await sleep(wait);
    }
    last.set(host, now());
  }
  async function request(method, url, body) {
    const host = new URL(url).hostname;
    for (let attempt = 0; attempt <= WAITS.length; attempt++) {
      await pace(host);
      const opts = { method, credentials: "omit", headers: { Accept: "application/json, text/html;q=0.9" } };
      if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers["Content-Type"] = "application/json"; }
      const r = await fetchImpl(url, opts);
      if (r.status !== 429) {
        const text = await r.text();
        return { status: r.status, text, json: () => JSON.parse(text) };
      }
      if (attempt < WAITS.length) await sleep(WAITS[attempt]);
    }
    throw new RateLimited(`429 from ${host}`);
  }
  return { get: (u) => request("GET", u), post: (u, b) => request("POST", u, b), setDelay: (h, ms) => { delays[h] = ms; } };
}

export function stripHtml(s) {
  const ENT = { mdash: "—", ndash: "–", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", hellip: "…", bull: "•", middot: "·", euro: "€", pound: "£", yen: "¥", eacute: "é", egrave: "è", agrave: "à", ccedil: "ç", uuml: "ü", ouml: "ö", auml: "ä", Uuml: "Ü", Ouml: "Ö", Auml: "Ä", szlig: "ß", oacute: "ó", aacute: "á", iacute: "í", ntilde: "ñ", apos: "'" };
  const decode = (t) => t.replace(/&#(\d{2,6});/g, (_, n) => String.fromCodePoint(Math.min(+n, 0x10ffff))).replace(/&#x([0-9a-f]{2,5});/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&(\w+);/g, (m, n) => ENT[n] ?? m).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
  let t = decode(decode(String(s || "")));
  t = t.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<(br|\/p|\/li|\/div|\/h\d)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ");
  return t.replace(/[ \t]+/g, " ").replace(/\n\s*/g, "\n").trim();
}

export const locationOk = (text, remote, profile) => placeOk(text, remote, profile.locations);

export const isoDate = (v) => {
  if (v == null || v === "") return "";
  const d = typeof v === "number" ? new Date(v) : new Date(String(v));
  return isNaN(d) ? "" : d.toISOString().slice(0, 10);
};

export async function safeRun(source, fn) {
  try { return await fn(); }
  catch (e) {
    const msg = e instanceof RateLimited ? "429 (rate limited)" : `${e.name || "Error"}: ${e.message}`;
    return { listings: [], next: [], failure: `${source}: ${msg}` };
  }
}
