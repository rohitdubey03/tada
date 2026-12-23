// node site/build.mjs            reads the boards and registers, writes site/dist
// SITE_URL=https://you.github.io/tada/ adds canonical links and a sitemap
import { mkdirSync, writeFileSync, copyFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createHttp } from "../extension/src/sources/http.js";
import { KINDS } from "../extension/src/sources/boards.js";
import { SEED_BOARDS } from "../extension/src/core/seed_boards.js";
import { FETCH } from "../extension/src/sync/registers.js";
import { buildIndex } from "../extension/src/core/sponsors.js";
import { visaRoles, buildPages } from "./pages.mjs";

const here = dirname(fileURLToPath(import.meta.url));
// browsers keep style.css and filter.js for a while, so their address changes whenever they do
export function stamp(html) {
  return html.replace(/((?:href|src)="(?:\.\.\/)*(style\.css|filter\.js))"/g, (_, a, f) => `${a}?v=${createHash("sha256").update(readFileSync(join(here, f))).digest("hex").slice(0, 8)}"`);
}
export function write(files, dir) {
  rmSync(dir, { recursive: true, force: true });
  for (const [p, body] of Object.entries(files)) { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), p.endsWith(".html") ? stamp(body) : body); }
  for (const f of ["style.css", "filter.js"]) copyFileSync(join(here, f), join(dir, f));
  copyFileSync(join(here, "../extension/fonts/geist-variable.woff2"), join(dir, "geist-variable.woff2"));
}

// Throws rather than publishing something half-empty: the last good site then stays up.
export async function collect(http, boards = SEED_BOARDS, log = console.log) {
  const indexes = {};
  for (const id of ["uk", "nl"]) indexes[id] = buildIndex((await FETCH[id](http)).entries);
  const listings = []; let ok = 0;
  const lanes = Object.values(Object.groupBy(boards, (b) => b.kind));
  await Promise.all(lanes.map(async (lane) => { for (const b of lane) try { listings.push(...(await KINDS[b.kind](http, b)).map(([l]) => l)); ok++; } catch (e) { log(`skipped ${b.name}: ${e.message}`); } }));
  if (ok < boards.length / 4) throw new Error(`only ${ok} of ${boards.length} career boards answered`);
  return { listings, indexes };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const base = process.env.SITE_URL ? process.env.SITE_URL.replace(/\/*$/, "/") : "", now = Date.now();
  const { listings, indexes } = await collect(createHttp());
  const roles = visaRoles(listings, indexes, now);
  if (!roles.length) throw new Error("no roles passed the checks");
  write(buildPages(roles, { now, base }), join(here, "dist"));
  console.log(`${roles.length} roles from ${listings.length} listings`);
}
