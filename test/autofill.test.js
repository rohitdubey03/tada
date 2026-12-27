import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const ctx = { URL }; ctx.globalThis = ctx;
vm.runInNewContext(readFileSync("extension/content/autofill.js", "utf8"), ctx);
const { classify, answer, chooseOption, essay } = ctx.__jfFill;

test("field labels from Greenhouse, Lever, Ashby and Workable forms", () => {
  const cases = { "First Name*": "first_name", "Last Name *": "last_name", "Full name": "full_name", "Email": "email", "Phone": "phone", "LinkedIn Profile": "linkedin",
    "Website": "website", "Current company": "current_company", "Location (City)": "city", "Will you now or in the future require sponsorship for employment visa status (e.g. H-1B)?": "sponsorship",
    "Are you legally authorized to work in the United Kingdom?": "authorized", "Are you open to relocation?": "relocate", "How did you hear about this job?": "heard_from",
    "What is your notice period?": "notice", "Salary expectations": "salary", "Gender": "eeo_gender", "Are you Hispanic/Latino?": "eeo_race", "Veteran Status": "eeo_veteran",
    "Disability Status": "eeo_disability", "Years of relevant experience": "years", "Why do you want to work at Bolt?": null, "Country": "country" };
  for (const [l, k] of Object.entries(cases)) assert.equal(classify(l, {}), k, l);
  assert.equal(classify("Attach", { type: "file" }), "resume");
  assert.equal(classify("Cover Letter", { type: "file" }), "cover_letter");
  assert.equal(classify("x", { autocomplete: "given-name" }), "first_name");
});

const P = { firstName: "Asha", lastName: "Rao", email: "r@example.com", phone: "+91 90000 00000", city: "Visakhapatnam", country: "India", linkedin: "https://linkedin.com/in/x", needsSponsorship: true };

test("sponsorship and work-permit answers depend on the job's country", () => {
  assert.equal(answer("sponsorship", P, { jobCountry: "United Kingdom" }), "Yes");
  assert.equal(answer("authorized", P, { jobCountry: "United Kingdom" }), "No");
  assert.equal(answer("sponsorship", P, { jobCountry: "India" }), "No");
  assert.equal(answer("authorized", P, { jobCountry: "India" }), "Yes");
  assert.equal(answer("sponsorship", P, {}), null);      // unknown country: left for the user
  assert.equal(answer("authorized", P, {}), null);       // unknown country: left for the user
  assert.equal(answer("full_name", P), "Asha Rao");
  assert.equal(answer("city", P), "Visakhapatnam, India");
  assert.equal(answer("website", P), "https://linkedin.com/in/x");
});

test("option picking", () => {
  assert.equal(chooseOption(["Select...", "Yes", "No"], "No"), 2);
  assert.equal(chooseOption(["--", "Yes, I will require sponsorship", "No, I will not"], "Yes"), 1);
  assert.equal(chooseOption(["Male", "Female", "Non-binary", "I don't wish to answer"], "__decline__"), 3);
  assert.equal(chooseOption(["Male", "Female"], "__decline__"), -1);
  assert.equal(chooseOption(["Please select", "Germany", "India", "Indonesia"], "India"), 2);
  assert.equal(chooseOption(["LinkedIn", "Indeed", "Referral"], "LinkedIn"), 0);
  assert.equal(chooseOption(["A", "B"], null), -1);
});

test("a long question that mentions a city or a phone isn't asking for yours", () => {
  assert.equal(essay("city", "TEXTAREA", "Tell us about a time you opened a new office location and what you would do differently"), null); assert.equal(essay("city", "INPUT", "Location (City)"), "city"); assert.equal(essay("city", "TEXTAREA", "City"), "city"); assert.equal(essay("notice", "TEXTAREA", "x".repeat(90)), "notice");
});
