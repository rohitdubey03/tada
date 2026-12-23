// Static checks on the unpacked extension: referenced files exist, every relative import resolves,
// no inline scripts (MV3 CSP), and a warning if the Google client ID is still the placeholder.
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
const root = resolve(process.argv[2] || "extension");
const m = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
const errs = [], warns = [];
const must = [m.background.service_worker, m.action.default_popup, m.options_page, ...Object.values(m.icons)];
for (const f of must) if (!existsSync(join(root, f))) errs.push(`missing ${f}`);
const seen = new Set();
function walk(file) {
  if (seen.has(file)) return; seen.add(file);
  if (!existsSync(file)) { errs.push(`import not found: ${file.replace(root + "/", "")}`); return; }
  const src = readFileSync(file, "utf8");
  for (const [, spec] of src.matchAll(/(?:import|export)\s[^'"]*?from\s*["'](\.[^"']+)["']|import\(\s*["'](\.[^"']+)["']\s*\)/g).map((x) => [x[0], x[1] || x[2]]))
    walk(resolve(dirname(file), spec));
}
walk(join(root, m.background.service_worker));
for (const html of ["ui/popup.html", "ui/dashboard.html", "ui/settings.html"]) {
  const src = readFileSync(join(root, html), "utf8");
  if (/<script(?![^>]*\bsrc=)[^>]*>/.test(src)) errs.push(`inline script in ${html}`);
  if (/\son[a-z]+=/.test(src)) errs.push(`inline handler in ${html}`);
  for (const [, s] of src.matchAll(/src="([^"]+)"/g)) walk(resolve(dirname(join(root, html)), s));
}
if (m.oauth2?.client_id?.startsWith("REPLACE")) warns.push("Google client ID not set: the Google Sheet option will not work until it is (see INSTALL.md). Everything else works.");
console.log(`checked ${seen.size} modules`);
warns.forEach((w) => console.log("WARN", w));
errs.forEach((e) => console.log("ERROR", e));
process.exit(errs.length ? 1 : 0);
