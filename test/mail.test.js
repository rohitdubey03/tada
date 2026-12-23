import { test } from "node:test";
import assert from "node:assert/strict";
import { classify, matchMail, decide, parseAtom, mailId } from "../extension/src/core/mail.js";

const M = (from, email, subject, text = "", at = "2026-12-22T10:00:00Z") => ({ from, email, subject, text, at });
const J = (key, company, title, status = "applied", o = {}) => ({ key, company, title, status, statusAt: "2026-12-10T00:00:00Z", history: [{ status: "applied", at: "2026-12-10T00:00:00Z" }], ...o });
const kind = (s, t = "") => classify(M("N26", "no-reply@greenhouse-mail.io", s, t)).kind;

test("what an email says", () => {
  assert.equal(kind("Your application to N26", "Unfortunately, we won't be moving forward with your application"), "rejected");
  assert.equal(kind("Update on your application", "After careful consideration we have decided to proceed with other candidates"), "rejected");
  assert.equal(kind("Interview invitation: Senior Fraud Analyst", "Please pick a time"), "interview");
  assert.equal(kind("Next steps with N26", "We'd love to schedule a call with you this week"), "interview");
  assert.equal(kind("Your HackerRank test", "You have been invited to complete an online assessment"), "assessment");
  assert.equal(kind("Your offer from N26", "We are delighted to offer you the position"), "offer");
  assert.equal(kind("Thank you for applying to N26", "We received your application and will review it"), "applied");
  assert.equal(kind("Update on your application to N26", "Hi Asha, thanks for your interest in"), "unclear");
  assert.equal(kind("Lunch on Friday?", "Are you free"), null);
});

test("words that look like news but aren't", () => {
  assert.equal(kind("Thank you for applying", "If selected, we will invite you to an interview. Unfortunately we can't reply to everyone."), "applied");
  assert.equal(kind("How to ace your next interview", "10 tips"), null);
  assert.equal(classify(M("LinkedIn Job Alerts", "jobalerts-noreply@linkedin.com", "Fraud analyst: 12 new jobs", "N26 is hiring")).kind, null);
  assert.equal(kind("Special offer: 50% off", "Offer ends soon"), null);
  assert.equal(kind("Interview rescheduled", "your interview has been moved to Monday"), "interview");
});

test("which role an email is about", () => {
  const jobs = [J("a", "N26 GmbH", "Senior Fraud Analyst"), J("b", "Wise", "Data Analyst"), J("c", "Wise", "Product Analyst"), J("d", "Bolt", "Analyst", "new")];
  const key = (m) => matchMail(m, jobs).map((j) => j.key);
  assert.deepEqual(key(M("N26 Recruiting", "no-reply@greenhouse-mail.io", "Update")), ["a"]);
  assert.deepEqual(key(M("Jane", "jane@n26.com", "Hello")), ["a"], "company's own address");
  assert.deepEqual(key(M("Wise", "x@wise.com", "Your Product Analyst application")), ["c"]);
  assert.deepEqual(key(M("Wise", "x@wise.com", "Your application")).sort(), ["b", "c"], "can't tell which");
  assert.deepEqual(key(M("Bolt", "x@bolt.eu", "Ride receipt")), [], "never applied there");
  assert.deepEqual(key(M("Otherwise Ltd", "x@otherwise.com", "Your application")), []);
});

test("sure changes happen, unsure ones are asked, old and backwards news is ignored", () => {
  const jobs = [J("a", "N26", "Senior Fraud Analyst"), J("b", "Wise", "Data Analyst"), J("c", "Wise", "Product Analyst")];
  const no = "Unfortunately, we will not be moving forward with your application.";
  assert.deepEqual(decide(M("N26", "x@n26.com", "Your application", no), jobs), { action: "set", key: "a", status: "rejected", quote: no });
  const ask = decide(M("Wise", "x@wise.com", "Your application", no), jobs);
  assert.equal(ask.action, "ask"); assert.deepEqual(ask.keys, ["b", "c"]); assert.equal(ask.status, "rejected");
  assert.equal(decide(M("N26", "x@n26.com", "Update on your application", "Hi Asha"), jobs).action, "ask");
  assert.equal(decide(M("N26", "x@n26.com", "Your application", no, "2026-12-01T00:00:00Z"), jobs), null, "before you applied");
  assert.equal(decide(M("N26", "x@n26.com", "Thanks for applying", "We received your application"), jobs), null, "already applied");
  assert.equal(decide(M("N26", "x@n26.com", "Online assessment", "complete the assessment"), [J("a", "N26", "X", "interview")]), null, "never backwards");
  assert.equal(decide(M("N26", "x@n26.com", "Application", no), [J("a", "N26", "X", "offer")]).action, "ask", "a rejection after an offer is worth a look");
  assert.equal(decide(M("N26", "x@n26.com", "Application", no), [J("a", "N26", "X", "interview", { statusAt: "2026-12-23T00:00:00Z" })]), null, "you changed it after that email");
});

test("a confirmation moves an opened role to applied", () => {
  const r = decide(M("N26", "x@greenhouse-mail.io", "Thank you for applying to N26", "We received your application"), [J("a", "N26", "Fraud Analyst", "clicked", { history: [], statusAt: "2026-12-22T09:00:00Z" })]);
  assert.deepEqual([r.action, r.status], ["set", "applied"]);
});

test("Gmail's unread feed", () => {
  const xml = `<?xml version="1.0"?><feed><entry><title>Your application &amp; next steps</title><summary>Unfortunately, we won&#39;t</summary><link href="https://mail.google.com/x"/><issued>2026-12-22T10:00:00Z</issued><id>tag:gmail.google.com,2004:1</id><author><name>N26</name><email>x@n26.com</email></author></entry></feed>`;
  assert.deepEqual(parseAtom(xml), [{ from: "N26", email: "x@n26.com", subject: "Your application & next steps", text: "Unfortunately, we won't", at: "2026-12-22T10:00:00Z" }]);
  assert.deepEqual(parseAtom("<html>Sign in</html>"), null);
  assert.equal(mailId(M("a", "x@n26.com", "S", "one", "2026-12-22T10:00:00Z")), mailId(M("b", "x@n26.com", "S", "two", "2026-12-22T10:00:59Z")), "feed and screen agree on what's the same email");
});
