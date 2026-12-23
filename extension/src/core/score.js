const SENIOR = /\b(senior|sr|lead|staff|principal|head)\b/i;
const WORK_RIGHTS = /right to work|eligib\w* to work|authori[sz]\w* to work|work permit|citizen|permanent resident|security clearance/i;

export function scoreJob(job, a, profile, match, W) {
  const breakdown = [];
  const hardFail = [];
  const add = (signal, points, evidence = "") => breakdown.push({ signal, points, evidence });

  if (match === "exact") add("title matches a keyword", W.titleExact, job.title);
  else if (match === "partial") add("title partly matches a keyword", W.titlePartial, job.title);

  const want = profile.workMode;
  const remoteOk = a.workMode === "remote_eligible" || (a.workMode === "remote_region" && profile.acceptRegionRemote);
  const refused = a.sponsorship === "refused" && !a.local;   // a job in your own country needs no visa
  if (a.local && (want === "any" || want === "onsite_local")) add("in your country", W.modeMatch, job.location || "");
  else if (want === "visa_or_relocation") {
    if (a.sponsorship === "confirmed") add("visa/relocation support stated", W.modeMatch, a.evidence.sponsorship);
    else if (refused) add("sponsorship refused", W.noSponsorship, a.evidence.sponsorship);
  } else if (want === "remote") {
    if (remoteOk) add("remote", W.modeMatch, a.evidence.remote);
    else if (a.workMode === "remote_region") add("remote, limited to other regions", W.regionRemote, a.evidence.remote);
  } else if (want === "any") {
    if (a.sponsorship === "confirmed") add("visa/relocation support stated", W.modeMatch, a.evidence.sponsorship);
    else if (remoteOk) add("remote", W.modeMatch, a.evidence.remote);
    if (refused) add("sponsorship refused", 0, a.evidence.sponsorship);
  }
  if (refused && profile.hardFilters.noSponsorship) hardFail.push("sponsorship refused");

  if (a.boosts.length) add(`boost words: ${a.boosts.join(", ")}`, Math.min(a.boosts.length * W.boostEach, W.boostMax));
  if (profile.seniority === "senior_plus" && SENIOR.test(job.title)) add("senior title", W.senior, job.title);

  if (profile.salaryFloor && a.salary && profile.salaryCurrency && a.salary.currency === profile.salaryCurrency
      && a.salary.min < profile.salaryFloor) {
    add("salary below floor", W.belowSalary, a.salary.text);
    if (profile.hardFilters.belowSalary) hardFail.push("salary below floor");
  }
  const desc = String(job.description || "").toLowerCase();
  for (const phrase of profile.excludeRequirements || []) {
    if (phrase && desc.includes(phrase.toLowerCase()) && !(a.local && WORK_RIGHTS.test(phrase))) add(`requires: ${phrase}`, W.excludePhrase);
  }
  for (const lang of a.languages) {
    add(`${lang} required`, W.language);
    if (profile.hardFilters.language) hardFail.push(`language: ${lang}`);
  }
  const total = breakdown.reduce((s, b) => s + b.points, 0);
  return { total, breakdown, hardFail };
}
