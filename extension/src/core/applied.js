// Automatic status changes: "clicked" when a role's link is opened, "applied" when an
// application confirmation page is detected for it.
import { normTitle } from "./filters.js";
import { withHistory } from "./insights.js";

const BEFORE_APPLIED = new Set(["new", "clicked", "shortlisted"]);

export function markClicked(job, nowIso) {
  if (job.status !== "new") return null;
  return withHistory(job, "clicked", nowIso);
}

export function markApplied(job, nowIso) {
  if (!BEFORE_APPLIED.has(job.status)) return null;
  return { ...withHistory(job, "applied", nowIso), prevStatus: job.status, appliedAuto: true };
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const idIn = (id, href) => id.length >= 4 && new RegExp(`(^|[^A-Za-z0-9])${esc(id)}($|[^A-Za-z0-9])`).test(href);

export function matchApplied({ href = "", title = "", tabJobKey } = {}, jobs, recentClicks = []) {
  const byKey = new Map(jobs.map((j) => [j.key, j]));
  if (tabJobKey && byKey.has(tabJobKey)) return tabJobKey;
  for (const j of jobs) {
    for (const lid of j.listingIds || []) {
      const id = lid.slice(lid.indexOf(":") + 1);
      if (!id.includes("/") && idIn(id, href)) return j.key;
    }
  }
  const words = (s) => String(s).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const LEGAL = new Set(["inc", "ltd", "llc", "gmbh", "ag", "bv", "sa", "plc", "pvt", "private", "limited", "corp", "co", "oü", "ou", "as", "ab", "srl", "sas"]);
  const hay = ` ${words(`${href} ${title}`).join(" ")} `;
  const cands = recentClicks.map((c) => byKey.get(c.key)).filter(Boolean)
    .filter((j) => { const c = words(j.company).filter((w) => !LEGAL.has(w)).join(" "); return c.length >= 2 && hay.includes(` ${c} `); });
  if (cands.length === 1) return cands[0].key;
  const t = normTitle(title);
  const byTitle = cands.filter((j) => t.includes(normTitle(j.title)));
  return byTitle.length === 1 ? byTitle[0].key : null;
}
