export { SEED_BOARDS } from "./seed_boards.js";

export const DEFAULT_WEIGHTS = {
  titleExact: 3, titlePartial: 1, modeMatch: 3, boostEach: 1, boostMax: 4, senior: 1,
  noSponsorship: -5, language: -5, excludePhrase: -5, belowSalary: -3, regionRemote: -2,
  repliedBefore: 2, coldCompany: -1, strongTitle: 1, deadTitle: -1, watchlist: 2, licensedSponsor: 2, visaPayClears: 1, visaPayBelow: -2, likeSeed: 3, likeShortlisted: 2,
};

export const DEFAULT_SETTINGS = {
  schedule: { times: ["12:00", "20:00"], tz: "Asia/Kolkata", paused: false },
  linkedinDelaySec: 3,
  maxDescribe: 250,
  notifyMinScore: 0,
  weights: DEFAULT_WEIGHTS,
};

export const STATUSES = ["new", "clicked", "shortlisted", "applied", "assessment", "interview", "offer", "rejected", "archived", "skip"];

export const STARTER_PROFILE = {
  name: "Analytics roles",
  active: true,
  keywords: ["product analyst", "senior data analyst", "lead data analyst", "analytics engineer", "fraud analyst",
    "risk analytics", "decision scientist", "growth analyst", "business intelligence analyst"],
  excludeTitle: ["intern", "internship", "junior", "graduate", "trainee", "working student", "werkstudent", "apprentice"],
  locations: ["United Kingdom", "Germany", "Netherlands", "Ireland", "Spain", "Portugal", "Poland", "Estonia", "Cyprus",
    "United Arab Emirates", "Singapore", "Thailand", "Australia", "Remote worldwide", "Remote India", "Remote Europe"],
  workMode: "any",
  acceptRegionRemote: false,
  seniority: "senior_plus",
  salaryFloor: 50000,
  salaryCurrency: "USD",
  excludeRequirements: ["right to work in", "security clearance"],
  boostWords: ["relocation", "visa sponsorship", "work from anywhere", "fraud", "product"],
  hardFilters: { language: false, noSponsorship: false, belowSalary: false },
  lookbackDays: 7,
};

// the starter profile, with the remote search pointed at the user's own country
export function starterFor(home) {
  const c = home?.country;
  const locs = STARTER_PROFILE.locations.filter((l) => l !== "Remote India");
  const add = c ? [c, `Remote ${c}`] : [];
  return { ...STARTER_PROFILE, name: "My search", locations: [...new Set([...locs, ...add])] };
}
