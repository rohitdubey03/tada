// node scripts/audit.mjs   Runs tada's rules on every job on every built-in board and prints samples of each decision, to review by eye.
import { createHttp } from "../extension/src/sources/http.js";
import { KINDS } from "../extension/src/sources/boards.js";
import { SEED_BOARDS } from "../extension/src/core/seed_boards.js";
import { analyze } from "../extension/src/core/analyze.js";
import { placeOk, countriesIn, regionNamed, WORLDWIDE } from "../extension/src/core/places.js";
import { titleMatch } from "../extension/src/core/filters.js";
const WANT = "United Kingdom,Germany,Netherlands,Ireland,Spain,Portugal,Poland,Estonia,Cyprus,United Arab Emirates,Singapore,Thailand,Australia,Remote worldwide,Remote India,Remote Europe".split(",");
const KW = { keywords: "product analyst,data analyst,senior data analyst,lead data analyst,analytics engineer,fraud analyst,risk analytics,decision scientist,growth analyst,business intelligence analyst,data scientist,data engineer".split(","), excludeTitle: ["intern", "internship", "junior", "graduate", "trainee", "working student", "werkstudent"] };
const home = { country: "India", city: "Visakhapatnam" }, http = createHttp(), all = [], every = [], todo = [...SEED_BOARDS];
await Promise.all(Array.from({ length: 10 }, async () => { for (let b; (b = todo.shift());) try { for (const [l, r] of await KINDS[b.kind](http, b)) every.push({ ...l, r }) && placeOk(l.location, r, WANT) && all.push({ ...l, r }); } catch {} }));
console.log("TOTAL", all.length, "of", every.length);
const odd = {}; for (const l of every) if (l.location && !countriesIn(l.location).length && !regionNamed(l.location) && !/^\s*(fully )?remote\s*$/i.test(l.location)) odd[l.location] = (odd[l.location] || 0) + 1;
console.log("### places tada doesn't know:", Object.values(odd).reduce((a, b) => a + b, 0)); const list = Object.entries(odd).sort((a, b) => b[1] - a[1]); for (let i = 0; i < 700; i += 25) console.log(list.slice(i, i + 25).map(([k, n]) => `${k.slice(0, 60)} (${n})`).join(" ~ "));
const one = (s, n = 170) => String(s || "").replace(/\s+/g, " ").slice(0, n), seen = new Set();
const show = (tag, list, f, max = 28) => { console.log(`\n### ${tag}: ${list.length}`); let n = 0; for (const x of list) { const s = one(f(x)); const k = tag + s.slice(-60); if (seen.has(k)) continue; seen.add(k); console.log(`- ${s}`); if (++n >= max) break; } };
const pick = (l) => l.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
for (const l of all) l.a = analyze(`${l.title}\n${l.description}`, l.location, ["product", "fraud", "relocation"], home, { remote: l.remote });
const m = pick(all);
show("remote only from the text", m.filter((l) => !l.r && !/remote/i.test(l.location) && /^remote/.test(l.a.workMode)), (l) => `${l.a.workMode} | ${l.location} | ${l.a.evidence.remote}`);
show("confirmed", m.filter((l) => l.a.sponsorship === "confirmed"), (l) => l.a.evidence.sponsorship, 35);
show("refused", m.filter((l) => l.a.sponsorship === "refused"), (l) => l.a.evidence.sponsorship, 35);
show("mentions visa or sponsor but not decided", m.filter((l) => l.a.sponsorship === "not_mentioned" && /\bvisas?\b|sponsorship|relocat/i.test(l.description)), (l) => l.description.match(/.{0,80}(\bvisas?\b|sponsorship|relocat).{0,80}/i)[0], 35);
const LR = /[^.\n]{0,70}\b(German|Spanish|French|Dutch|Polish|Portuguese|Italian|Swedish|Danish|Thai|Arabic|Mandarin|Japanese|Korean|Czech)\b[^.\n]{0,70}/;
show("language required", m.filter((l) => l.a.languages.length), (l) => `${l.a.languages} | ${l.location} | ${(l.description.match(new RegExp(`.{0,70}\\b${l.a.languages[0]}\\b.{0,70}`, "is")) || [])[0]}`, 40);
show("language named, not required", m.filter((l) => !l.a.languages.length && LR.test(l.description)), (l) => l.description.match(LR)[0], 25);
show("ad not in English", m.filter((l) => /\b(und|wir|nicht|oder|für)\b.*\b(und|wir|nicht|oder|für)\b/is.test(l.description) || /\b(nous|vous|avec|pour|une)\b.*\b(nous|vous|avec|pour)\b/is.test(l.description) || /\b(para|nuestro|con|una)\b.*\b(para|nuestro|experiencia)\b/is.test(l.description)), (l) => `${l.a.languages.join("+") || "NONE"} | ${l.title} | ${l.location} | ${l.description.slice(0, 60)}`, 25);
show("years", m.filter((l) => l.a.years), (l) => { const t = l.description.match(new RegExp(`.{0,50}\\b${l.a.years}\\s*(?:\\+|plus)?[^.]{0,8}years.{0,40}`, "is")); return `${l.a.years} | ${t?.[0]}`; }, 30);
show("salary odd", m.filter((l) => l.a.salary && (l.a.salary.min < 15000 || l.a.salary.min > 400000)), (l) => `${l.a.salary.text} -> ${l.a.salary.min} | ${l.location} | ${(l.description.match(new RegExp(".{0,50}" + l.a.salary.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ".{0,40}", "s")) || [])[0]}`, 30);
show("salary dollar outside US", m.filter((l) => l.a.salary?.currency === "USD" && l.a.salary.min >= 15000), (l) => `${l.a.salary.text} | ${l.location} | ${(l.description.match(new RegExp(".{0,40}" + l.a.salary.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ".{0,40}", "s")) || [])[0]}`, 25);
show("money in the ad but no salary found", m.filter((l) => !l.a.salary && /[£€]\s?\d{2,3}[.,]?\d{0,3}k?/i.test(l.description)), (l) => l.description.match(/.{0,60}[£€]\s?\d{2,3}.{0,60}/s)[0], 25);
show("title kept", m.filter((l) => titleMatch(l.title, KW)), (l) => `${titleMatch(l.title, KW)} | ${l.title}`, 60);
show("title close but dropped", m.filter((l) => !titleMatch(l.title, KW) && /analy|data|scientist|\bBI\b/i.test(l.title)), (l) => l.title, 70);
const by = new Map(); for (const l of all) { const k = `${l.company}|${l.title.toLowerCase().trim()}`; by.set(k, [...(by.get(k) || []), l.location]); }
show("same title, several places", [...by].filter(([, v]) => new Set(v).size > 1), ([k, v]) => `${k} => ${[...new Set(v)].slice(0, 4).join(" ## ")}`, 15);
let old = 0, gh = 0; const ages = []; todo.push(...SEED_BOARDS.filter((b) => b.kind === "greenhouse").slice(0, 40));
await Promise.all(Array.from({ length: 6 }, async () => { for (let b; (b = todo.shift());) try { const j = (await http.get(`https://boards-api.greenhouse.io/v1/boards/${b.slug}/jobs`)).json(); for (const x of j.jobs) { gh++; const d = (Date.parse(x.updated_at) - Date.parse(x.first_published || x.updated_at)) / 864e5; ages.push(d); if (d > 14) old++; } } catch {} }));
ages.sort((a, b) => a - b); console.log(`\n### greenhouse updated vs first published: ${gh} jobs, ${old} are over 14 days older than shown; median ${Math.round(ages[ages.length >> 1])} d, 90% ${Math.round(ages[(ages.length * 0.9) | 0])} d`);
for (const [n, u] of [["remotive cats", "https://remotive.com/api/remote-jobs/categories"], ["wwr", "https://weworkremotely.com/remote-job-rss-feed"]]) try { const r = await http.get(u); console.log(`\n### ${n} ${r.status}: ${one([...new Set(r.text.match(/"slug":\s*"[^"]+"|categories\/remote-[a-z-]+/g) || [])].join(" "), 900)}`); } catch (e) { console.log(n, e.message); }
for (const c of ["remote-programming-jobs", "remote-full-stack-programming-jobs", "remote-back-end-programming-jobs", "remote-front-end-programming-jobs", "remote-design-jobs", "remote-devops-sysadmin-jobs", "remote-sales-and-marketing-jobs", "remote-customer-support-jobs", "remote-product-jobs", "remote-management-and-finance-jobs", "all-other-remote-jobs"]) try { const r = await http.get(`https://weworkremotely.com/categories/${c}.rss`); console.log("wwr", c, r.status, (r.text.match(/<item>/g) || []).length); } catch (e) { console.log("wwr", c, e.message); }
