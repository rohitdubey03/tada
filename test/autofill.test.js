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
  assert.equal(answer("website", { ...P, website: "https://x.example" }), "https://x.example");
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

// found on live forms on 27 Dec 2026
test("fields that only look like something tada knows are left alone", () => {
  const { classify, essay, answer } = ctx.__jfFill;
  assert.equal(classify("Legal Name (if different than above)"), null);
  assert.equal(classify("Portfolio & Password*"), null);
  assert.equal(classify("What country are you based in?"), "country");
  assert.equal(classify("Passport Country"), null);
  assert.equal(answer("website", { linkedin: "https://l" }), undefined);   // a LinkedIn link isn't a portfolio
  // "No" is not an answer to "which document do you hold"
  assert.equal(essay("authorized", "INPUT", "Please confirm the current right to work document you hold, eg. British passport"), null);
  assert.equal(essay("authorized", "INPUT", "Do you have the right to work in the UK?"), "authorized");
  assert.equal(essay("sponsorship", "TEXTAREA", "* Will you need sponsorship?"), "sponsorship");
});
test("the resume goes only into the resume box", () => {
  const { resumeBoxes } = ctx.__jfFill;
  assert.deepEqual([...resumeBoxes(["Attach resume", "Attach cover_letter", "Attach question_123"])], [0]);
  assert.deepEqual([...resumeBoxes(["Autofill from resume", "Resume _systemfield_resume"])], [1]);
  assert.deepEqual([...resumeBoxes([" ", "Resume _systemfield_resume"])], [1]);
  assert.deepEqual([...resumeBoxes(["input_files_input_x"])], [0]);
  assert.deepEqual([...resumeBoxes(["Cover letter"])], []);
  assert.deepEqual([...resumeBoxes(["Photo", "Certificates"])], []);
});
test("a city dropdown is matched on city and country", () => {
  const { chooseCity } = ctx.__jfFill;
  assert.equal(chooseCity(["Pune, Maharashtra, India", "Pune, Bihar, India"], "Pune, India"), 0);
  assert.equal(chooseCity(["Punes, France", "Pune, West Timor, Indonesia"], "Pune, India"), -1);
  assert.equal(chooseCity(["Loading..."], "Pune, India"), -1);
});
test("country and city lists pick the real place", () => {
  const { chooseCity } = ctx.__jfFill;
  assert.equal(chooseOption(["British Indian Ocean Territory +246", "India +91"], "India"), 1);
  assert.equal(chooseOption(["Nigeria", "Niger"], "Niger"), 1);
  assert.equal(chooseOption(["Yes, Netherlands Highly Skilled Migrant Visa", "No"], "Yes"), 0);
  assert.equal(chooseCity(["Pune, Maharashtra, IND", "Pune, Phungyar, Kamjong, Manipur, IND"], "Pune, India"), 0);
  assert.equal(chooseCity(["Berlin, Connecticut, USA", "Berlin, DEU"], "Berlin, Germany"), 1);
});
test("several different yes options are the person's choice, and a lone star is not a question", () => {
  const { firstLine } = ctx.__jfFill;
  assert.equal(chooseOption(["Yes, Highly Skilled Migrant Visa", "Yes, another visa", "No"], "Yes"), -1);
  assert.equal(chooseOption(["Yes", "Yes, but I will need it later", "No"], "Yes"), 0);
  assert.equal(firstLine("*\nDo you need sponsorship?\nYES\nNO"), "Do you need sponsorship?");
  assert.equal(firstLine("How many years of SQL?*\nhelp text"), "How many years of SQL?*");
  assert.equal(firstLine("*"), "");
});
test("work rights and sponsorship in one question", () => {
  assert.equal(classify("Do you have the right to work in the UK without requiring sponsorship?"), "authorized");
  assert.equal(classify("Can you work in Germany without the need for visa sponsorship?"), "authorized");
  assert.equal(classify("Will you require sponsorship to obtain work authorization in the US?"), "sponsorship");
  assert.equal(classify("Will you now, or in the future, require sponsorship to work in the UK?"), "sponsorship");
  assert.equal(classify("Are you legally authorized to work in the US, or do you need sponsorship?"), null);   // yes to which?
  assert.equal(classify("I confirm I do not require sponsorship"), null);
});
test("a question that names a country is answered for that country", () => {
  const { countryAsked } = ctx.__jfFill;
  assert.equal(countryAsked("Are you legally authorized to work in the US?"), "United States");
  assert.equal(countryAsked("Do you have the right to work in the U.K.?"), "United Kingdom");
  assert.equal(countryAsked("Will you need sponsorship to work in Germany?"), "Germany");
  assert.equal(countryAsked("Do you need sponsorship to work with us?"), null);
  assert.equal(countryAsked("Can you work in Germany or the Netherlands?"), null);
});
