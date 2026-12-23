const WORK_MODES = ["any", "remote", "visa_or_relocation", "onsite_local"];
const SENIORITIES = ["any", "mid", "senior_plus"];

const list = (v) => (Array.isArray(v) ? v : String(v ?? "").split(","))
  .map((s) => String(s).trim()).filter(Boolean);

const newId = () => (globalThis.crypto?.randomUUID?.() ?? `p${Date.now()}${Math.random().toString(16).slice(2)}`);

export function validateProfile(input) {
  const p = input || {};
  const errors = [];
  const profile = {
    id: p.id || newId(),
    name: String(p.name ?? "").trim(),
    active: p.active !== false,
    keywords: list(p.keywords),
    excludeTitle: list(p.excludeTitle),
    locations: list(p.locations),
    workMode: p.workMode || "any",
    acceptRegionRemote: !!p.acceptRegionRemote,
    seniority: p.seniority || "any",
    salaryFloor: p.salaryFloor === "" || p.salaryFloor == null ? null : Number(p.salaryFloor),
    salaryCurrency: p.salaryCurrency ? String(p.salaryCurrency).toUpperCase().trim() : null,
    excludeRequirements: list(p.excludeRequirements),
    boostWords: list(p.boostWords),
    hardFilters: { language: false, noSponsorship: false, belowSalary: false, ...(p.hardFilters || {}) },
    lookbackDays: p.lookbackDays === "" || p.lookbackDays == null ? 7 : Number(p.lookbackDays),
    sources: { linkedin: true, boards: true, workable: true, remoterocketship: true, ...(p.sources || {}) },
    updatedAt: p.updatedAt || new Date().toISOString(),
  };
  if (!profile.name) errors.push("Name is required");
  if (!profile.keywords.length) errors.push("Role keywords: add at least one");
  if (!profile.locations.length) errors.push("Locations: add at least one");
  if (!WORK_MODES.includes(profile.workMode)) errors.push(`Work mode must be one of ${WORK_MODES.join(", ")}`);
  if (!SENIORITIES.includes(profile.seniority)) errors.push(`Seniority must be one of ${SENIORITIES.join(", ")}`);
  if (profile.salaryFloor !== null && !Number.isFinite(profile.salaryFloor)) errors.push("Salary floor must be a number");
  if (!Number.isInteger(profile.lookbackDays) || profile.lookbackDays < 1) errors.push("Look-back days must be a whole number of 1 or more");
  return { ok: errors.length === 0, errors, profile };
}

export function profileSearchHash(p) {
  const s = JSON.stringify([p.keywords, p.locations, p.excludeTitle].map((a) => [...(a || [])].map((x) => x.toLowerCase()).sort()));
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}
