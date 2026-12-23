import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeHttp, P } from "./helpers.js";
import { remotive, himalayas, remoteok, jobicy } from "../extension/src/sources/feeds.js";
import { parseCards } from "../extension/src/sources/linkedin.js";
import { logoUrl, monogram, rememberLogos } from "../extension/src/core/logos.js";

const NOW = Date.parse("2026-12-22T12:00:00Z");
const ctx = { profile: P({ keywords: ["fraud analyst"], locations: ["Remote worldwide"] }), since: Date.parse("2026-12-15T00:00:00Z"), now: NOW, boards: [] };
const first = async (src, host, body) => {
  const { http } = fakeHttp([[host, [[200, JSON.stringify(body)]]]]);
  const [it] = src.plan(ctx.profile, ctx);
  return (await src.run(it, http, ctx)).listings[0];
};

test("logo URLs: only https images are kept", () => {
  assert.equal(logoUrl("https://cdn.x.com/a.png"), "https://cdn.x.com/a.png");
  assert.equal(logoUrl("http://cdn.x.com/a.png"), null);
  assert.equal(logoUrl("javascript:alert(1)"), null);
  assert.equal(logoUrl(""), null);
  assert.equal(logoUrl("https://media.licdn.com/a?e=1&amp;v=beta"), "https://media.licdn.com/a?e=1&v=beta");
});

test("feeds pass on the company logo when they have one", async () => {
  const d = "2026-12-21T10:00:00Z";
  assert.equal((await first(remotive, "remotive.com", { jobs: [{ id: 1, title: "Fraud Analyst", company_name: "Deel", company_logo: "https://remotive.com/logo/deel.png", url: "u", publication_date: d, description: "" }] })).logo, "https://remotive.com/logo/deel.png");
  assert.equal((await first(himalayas, "himalayas.app", { jobs: [{ guid: "g", title: "Fraud Analyst", companyName: "Deel", companyLogo: "https://cdn.himalayas.app/deel.png", pubDate: NOW / 1000 - 3600 }] })).logo, "https://cdn.himalayas.app/deel.png");
  assert.equal((await first(remoteok, "remoteok.com", [{ legal: 1 }, { id: 5, position: "Fraud Analyst", company: "Deel", company_logo: "https://remoteok.com/l.png", url: "u", date: d }])).logo, "https://remoteok.com/l.png");
  assert.equal((await first(jobicy, "jobicy.com", { jobs: [{ id: 7, jobTitle: "Fraud Analyst", companyName: "Deel", companyLogo: "https://jobicy.com/l.png", url: "u", pubDate: d }] })).logo, "https://jobicy.com/l.png");
});

test("LinkedIn cards carry the company logo", () => {
  const html = `<ul><li><div data-entity-urn="urn:li:jobPosting:123"><img class="artdeco-entity-image" data-delayed-url="https://media.licdn.com/dms/image/C4D/company-logo_100_100/x?e=2147483647&amp;v=beta&amp;t=abc" alt="Monzo">
    <h3 class="base-search-card__title">Fraud Analyst</h3><h4 class="base-search-card__subtitle">Monzo</h4><span class="job-search-card__location">London</span><time datetime="2026-12-21"></time></div></li></ul>`;
  const [c] = parseCards(html);
  assert.equal(c.logo, "https://media.licdn.com/dms/image/C4D/company-logo_100_100/x?e=2147483647&v=beta&t=abc");
});

test("logos are remembered per company, newest wins, other roles of that company share it", () => {
  const map = {};
  assert.equal(rememberLogos(map, [{ company: "Monzo Ltd", logo: "https://a/1.png" }, { company: "N26", logo: null }]), true);
  assert.deepEqual(map, { monzo: "https://a/1.png" });
  assert.equal(rememberLogos(map, [{ company: "Monzo", logo: "https://a/1.png" }]), false, "nothing changed");
  rememberLogos(map, [{ company: "MONZO", logo: "https://a/2.png" }]);
  assert.equal(map.monzo, "https://a/2.png");
});

test("monogram: initials and a steady colour per company", () => {
  assert.equal(monogram("Monzo").text, "M");
  assert.equal(monogram("The Trade Desk").text, "TD");
  assert.equal(monogram("n26").text, "N");
  assert.equal(monogram("").text, "?");
  assert.equal(monogram("Wise").hue, monogram("Wise").hue);
  assert.notEqual(monogram("Wise").hue, monogram("Bolt").hue);
});
