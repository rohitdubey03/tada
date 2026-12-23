import { readFileSync, existsSync } from "node:fs";
import { createHttp } from "../extension/src/sources/http.js";
import { validateProfile } from "../extension/src/core/profile.js";

const FIX = new URL("./fixtures/", import.meta.url);

export function fakeFetch(routes) {
  const calls = [];
  const fn = async (url, opts = {}) => {
    calls.push({ url, opts });
    for (const [sub, queue] of routes) {
      if (url.includes(sub)) {
        const item = queue.length > 1 ? queue.shift() : queue[0];
        const [status, body] = Array.isArray(item) ? item : [item, ""];
        const f = new URL(body || "x__none", FIX);
        const text = body && existsSync(f) ? readFileSync(f, "utf8") : body;
        return { status, ok: status >= 200 && status < 300, text: async () => text };
      }
    }
    return { status: 200, ok: true, text: async () => "" };
  };
  fn.calls = calls;
  return fn;
}

export function fakeHttp(routes) {
  const clock = { t: 0, slept: [] };
  const fetchImpl = fakeFetch(routes);
  const http = createHttp({ fetchImpl, now: () => clock.t, sleep: async (ms) => { clock.slept.push(ms); clock.t += ms; } });
  return { http, clock, fetchImpl };
}

export const P = (o = {}) => validateProfile({ name: "P", keywords: ["analyst"], locations: ["Germany"], ...o }).profile;
