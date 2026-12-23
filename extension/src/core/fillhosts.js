// Which pages may receive the applicant details for autofill: the application sites tada knows,
// or a tab the user explicitly picked with "Fill this page" in the popup.
export const ATS_HOST = /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters\.com|bamboohr\.com|recruitee\.com|personio\.(de|com)|teamtailor\.com)$/;
export function fillAllowed(url, tabId, allowedTabs) {
  let host = "";
  try { host = new URL(url).hostname; } catch { return false; }
  return ATS_HOST.test(host) || (tabId != null && (allowedTabs || []).includes(tabId));
}
