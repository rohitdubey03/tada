// Company logos: picked up from job sources that include one, remembered per company so every role
// at that company shows it, with a coloured monogram when there's none.
import { normCompany } from "./filters.js";

export function logoUrl(...candidates) {
  for (const c of candidates) {
    const s = String(c || "").trim().replace(/&amp;/g, "&");
    if (/^https:\/\/[^\s"'<>]+$/i.test(s)) return s;
  }
  return null;
}

// returns true when the map changed
export function rememberLogos(map, listings) {
  let changed = false;
  for (const l of listings || []) {
    const c = normCompany(l.company), u = logoUrl(l.logo);
    if (c && u && map[c] !== u) { map[c] = u; changed = true; }
  }
  return changed;
}

const SKIP = new Set(["the", "a", "an", "and", "&", "of"]);
export function monogram(company) {
  const words = String(company || "").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w && !SKIP.has(w.toLowerCase()));
  const text = words.length ? (words.length > 1 ? words[0][0] + words[1][0] : words[0][0]).toUpperCase() : "?";
  let h = 0;
  for (const ch of normCompany(company)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { text, hue: h % 360 };
}
