// Is a role still open? Only two things count as proof that it's gone: it's missing from the employer's own
// full job board, or LinkedIn says that posting is closed. Other job sites only list recent roles, so a role
// missing there proves nothing.
export const OWN_BOARD = new Set(["greenhouse", "ashby", "lever"]); // these return every open role in one answer

export function isClosed(listings) {
  const own = listings.filter((l) => OWN_BOARD.has(l.source));
  if (own.length) return own.every((l) => l.goneAt);
  return listings.length > 0 && listings.every((l) => l.source === "linkedin" && l.goneAt);
}

// closed roles stay visible when you've acted on them
const WORKING = new Set(["shortlisted", "applied", "assessment", "interview", "offer", "rejected"]);
export const hideClosed = (job) => !!job.closedAt && !WORKING.has(job.status);

// untouched roles that no longer fit any of your searches (you changed keywords or locations)
export const hideOff = (job) => !!job.offTarget && job.status === "new";

// LinkedIn-only roles worth a check this run: shortlisted first, then the ones checked longest ago
export function linkedinChecks(jobs, listings, now, { max = 20, restDays = 2 } = {}) {
  const out = [];
  for (const j of jobs) {
    if (j.closedAt || hideOff(j) || !["new", "clicked", "shortlisted"].includes(j.status) || (j.score < 5 && j.status !== "shortlisted")) continue;
    if (!j.listingIds?.length || !j.listingIds.every((id) => id.startsWith("linkedin:"))) continue;
    for (const id of j.listingIds) {
      const l = listings.get(id);
      if (!l || l.goneAt) continue;
      const last = [l.lastSeen, l.checkedAt].filter(Boolean).sort().at(-1) || "";
      if (last && now - Date.parse(last) < restDays * 864e5) continue;
      out.push({ id: l.sourceId, first: j.status === "shortlisted" ? 0 : 1, last });
    }
  }
  return out.sort((a, b) => a.first - b.first || a.last.localeCompare(b.last)).slice(0, max).map((x) => x.id);
}
