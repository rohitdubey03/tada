// The guided first run: a few answers become a working search profile.
import { titleVariants } from "./likeness.js";
import { validateProfile } from "./profile.js";
import { findCountry } from "./places.js";

const JUNIOR = ["intern", "internship", "junior", "graduate", "trainee", "working student", "werkstudent", "apprentice"];
const SENIOR = ["senior", "sr", "lead", "principal", "staff", "head", "director", "vp"];
const tidy = (s) => s.trim().replace(/\s+/g, " ").replace(/(^|\s)\p{Ll}/gu, (c) => c.toUpperCase());

export function profileFromAnswers({ roles, level = "any", home, remote, local, abroad, countries = [] }, base = {}) {
  const wanted = String(roles || "").split(/[,\n]/).map((r) => r.trim()).filter(Boolean);
  if (!wanted.length) throw new Error("Tell tada which role you're looking for.");
  if (!remote && !local && !abroad) throw new Error("Pick where you'd like to work.");
  const away = abroad ? countries.filter((c) => c !== home) : [];
  if (abroad && !away.length) throw new Error("Pick at least one country you'd move to.");
  if ((remote || local) && !home) throw new Error("Tell tada where you live.");
  const europe = findCountry(home)?.regions?.some((r) => /^europe/i.test(r));
  const locations = [...(remote ? [`Remote ${home}`, ...(europe ? ["Remote Europe"] : []), "Remote worldwide"] : []), ...(local ? [home] : []), ...away];
  const kinds = [remote, local, abroad].filter(Boolean).length;
  const r = validateProfile({
    ...base, name: tidy(wanted.join(", ")).slice(0, 60), active: true,
    keywords: [...new Set(wanted.flatMap((w) => { const v = titleVariants(w); return v.length ? v : [w.toLowerCase()]; }))].slice(0, 12),
    excludeTitle: level === "early" ? SENIOR : level === "senior_plus" || level === "mid" ? JUNIOR : ["intern", "internship"],
    locations: [...new Set(locations)],
    workMode: kinds > 1 ? "any" : remote ? "remote" : abroad ? "visa_or_relocation" : "onsite_local",
    seniority: level === "early" ? "any" : level,
    salaryFloor: null, excludeRequirements: abroad ? ["right to work in", "security clearance"] : [],
    boostWords: abroad ? ["relocation", "visa sponsorship"] : [], lookbackDays: 7,
  });
  if (!r.ok) throw new Error(r.errors[0]);
  return r.profile;
}

const TITLES = ["product analyst", "business intelligence analyst", "bi analyst", "fraud analyst", "risk analyst", "credit risk analyst", "marketing analyst", "growth analyst",
  "operations analyst", "financial analyst", "business analyst", "data analyst", "analytics engineer", "data engineer", "data scientist", "decision scientist", "machine learning engineer",
  "product manager", "project manager", "program manager", "product designer", "ux designer", "graphic designer", "software engineer", "software developer", "frontend engineer", "backend engineer",
  "full stack developer", "devops engineer", "qa engineer", "marketing manager", "content writer", "account executive", "account manager", "sales manager", "customer success manager",
  "recruiter", "accountant", "consultant", "teacher", "nurse", "pharmacist", "mechanical engineer", "civil engineer", "electrical engineer"];
export const POPULAR = ["Data Analyst", "Product Manager", "Software Engineer", "Product Designer", "Marketing Manager", "Customer Success Manager"];
export function guessRole(text) {
  const t = String(text || "").toLowerCase();
  let best = null;
  for (const title of TITLES) {
    const i = t.search(new RegExp(`\\b${title.replace(/ /g, "\\s+")}\\b`));
    if (i >= 0 && (!best || i < best.i || (i === best.i && title.length > best.title.length))) best = { i, title };
  }
  return best ? tidy(best.title) : "";
}

export const needsWelcome = ({ welcomed, runs, reviewed }) => !welcomed && !runs && !reviewed;
