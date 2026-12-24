// node scripts/check-places.mjs   Reads every built-in board and prints which places the location rule keeps or drops, to review by eye.
import { createHttp } from "../extension/src/sources/http.js";
import { KINDS } from "../extension/src/sources/boards.js";
import { SEED_BOARDS } from "../extension/src/core/seed_boards.js";
import { placeOk, countriesIn } from "../extension/src/core/places.js";
const WANT = (process.env.WANT || "United Kingdom,Germany,Netherlands,Ireland,Spain,Portugal,Poland,Estonia,Cyprus,United Arab Emirates,Singapore,Thailand,Australia,Remote worldwide,Remote India,Remote Europe").split(",");
const old = (t, r) => WANT.some((l) => { l = l.toLowerCase(); return l.startsWith("remote") ? r || /remote|anywhere/i.test(t) : t.toLowerCase().includes(l); });
const http = createHttp(), n = { kept: {}, dropped: {}, added: {} }, sum = { kept: 0, dropped: 0, added: 0 }, todo = [...SEED_BOARDS];
await Promise.all(Array.from({ length: 10 }, async () => { for (let b; (b = todo.shift());) try { for (const [l, r] of await KINDS[b.kind](http, b)) {
  const a = old(l.location, r), z = placeOk(l.location, r, WANT), k = a && z ? "kept" : a ? "dropped" : z ? "added" : null; if (!k) continue; sum[k]++; const key = `${l.location.slice(0, 70)}${r ? " [remote]" : ""}`; n[k][key] = (n[k][key] || 0) + 1; } } catch {} }));
console.log("SUM", JSON.stringify(sum));
for (const k of Object.keys(n)) for (const [t, c] of Object.entries(n[k]).sort((a, b) => b[1] - a[1]).slice(0, 45)) console.log(`${k}|${c}|${t}|${countriesIn(t).join("+") || "-"}`);
