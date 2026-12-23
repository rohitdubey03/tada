import { normCompany, normTitle } from "./filters.js";

const GENDER = /\((?:[mfwdxh]\s*\/\s*){1,3}[mfwdxh]\)|\b[mfwdx]\/[mfwdx]\/[mfwdx]\b/gi;

export function jobKey(company, title, location) {
  const parts = String(location || "").split(",").map((s) => s.trim()).filter(Boolean);
  const country = (parts[parts.length - 1] || "").toLowerCase().replace(/[^a-z]/g, "");
  return `${normCompany(company)}|${normTitle(String(title || "").replace(GENDER, " "))}|${country}`;
}

export const listingId = (l) => `${l.source}:${l.sourceId}`;

// Merge one source listing into its canonical job. Status/notes and their timestamps are never touched here.
export function upsert(existing, listing, scored, profileId, now) {
  const id = listingId(listing);
  if (!existing) {
    return {
      isNew: true,
      job: {
        key: jobKey(listing.company, listing.title, listing.location),
        profileIds: [profileId], title: listing.title, company: listing.company, location: listing.location,
        url: listing.url, postedDate: listing.postedDate || "", score: scored.total, breakdown: scored.breakdown,
        hardFail: scored.hardFail, analysis: scored.analysis, firstSeen: now, lastSeen: now,
        status: "new", statusAt: now, notes: "", notesAt: "", listingIds: [id], sync: {},
      },
    };
  }
  const job = { ...existing, lastSeen: now };
  if (!job.listingIds.includes(id)) job.listingIds = [...job.listingIds, id];
  if (!job.profileIds.includes(profileId)) job.profileIds = [...job.profileIds, profileId];
  if (scored.total >= (existing.score ?? -Infinity)) {
    Object.assign(job, { score: scored.total, breakdown: scored.breakdown, hardFail: scored.hardFail, analysis: scored.analysis });
  }
  return { isNew: false, job };
}
