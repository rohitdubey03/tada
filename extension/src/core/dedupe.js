import { normCompany, normTitle } from "./filters.js";
import { countriesIn, regionNamed, WORLDWIDE } from "./places.js";

const GENDER = /\((?:[mfwdxh]\s*\/\s*){1,3}[mfwdxh]\)|\b[mfwdx]\/[mfwdx]\/[mfwdx]\b/gi;

export function jobKey(company, title, location) {
  const parts = String(location || "").split(",").map((s) => s.trim()).filter(Boolean);
  const country = (parts[parts.length - 1] || "").toLowerCase().replace(/[^a-z]/g, "");
  return `${normCompany(company)}|${normTitle(String(title || "").replace(GENDER, " "))}|${country}`;
}

// What makes two listings the same role: company, title and country, however the site writes the place
// ("London", "London, UK" and "London, England, United Kingdom" are one). null = can't tell.
export function roleId(company, title, location) {
  const c = normCompany(company), t = normTitle(String(title || "").replace(GENDER, " "));
  if (!c || !t) return null;
  const l = String(location || ""), all = countriesIn(l).sort();
  const where = all.length ? all.join("+") : (WORLDWIDE.test(l) || /\bremote\b/i.test(l)) && !regionNamed(l) ? "remote" : l.split(",").at(-1).toLowerCase().replace(/[^\p{L}]/gu, "");
  return `${c}|${t}|${where}`;
}

export const listingId = (l) => `${l.source}:${l.sourceId}`;

// Which reading of a role to keep. A copy whose description was read beats one that wasn't, newer rules beat
// older ones, and a copy that says "no sponsorship" isn't replaced by one that just doesn't mention it.
function better(next, old) {
  const a = next.analysis || {}, b = old.analysis || {}, read = (x) => x.read ?? !!(x.terms?.length || x.skills?.length);
  if (a !== b && a.v) {
    if (read(a) !== read(b)) return read(a);
    if ((a.v || 0) > (b.v || 0)) return true;
    if (b.sponsorship === "refused" && a.sponsorship === "not_mentioned") return false;
  }
  return next.total >= (old.score ?? -Infinity);
}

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
  if (better(scored, existing)) {
    Object.assign(job, { score: scored.total, breakdown: scored.breakdown, hardFail: scored.hardFail, analysis: scored.analysis });
  }
  return { isNew: false, job };
}
