// node scripts/check-boards.mjs   Checks every built-in career board and looks for a new address for dead ones.
// Prints one line per company. Nothing is changed: a person reviews the list, because a guessed address can belong to another company.
import { createHttp } from "../extension/src/sources/http.js";
import { KINDS } from "../extension/src/sources/boards.js";
import { SEED_BOARDS } from "../extension/src/core/seed_boards.js";
import { slugs } from "../extension/src/core/direct.js";

const ALSO = { Miro: ["realtimeboardglobal"], Checkout: ["checkoutcom", "checkout.com"], Starlingbank: ["starling-bank", "starling"], Dbt: ["dbtlabsinc", "dbt-labs"], Mistral: ["mistralai", "mistral-ai"], Clay: ["claylabs"], Statsig: ["statsig"],
  Scalable: ["scalablecapital", "scalable-capital", "scalablegmbh"], Hubspot: ["hubspotjobs"], Klarna: ["klarnabank"], Vinted: ["vintedgroup"], Hashicorp: ["hashicorp"], Kraken: ["kraken.com", "krakendigital"], Cursor: ["anysphere"], "1Password": ["agilebits"],
  Canva: ["canvacareers"], Revolut: ["revolutltd"], Papaya: ["papayaglobal"], Multiplier: ["usemultiplier"], Pitch: ["pitch-software"], Craft: ["craftdocs"], Oysterhr: ["oyster"], Zepz: ["worldremit"], Personio: ["personiogroup"], Mollie: ["molliebv"], Anthropic: ["anthropic"] };
const MORE = (process.env.EXTRA || "").split(",").map((s) => s.trim()).filter(Boolean);
const http = createHttp(), kinds = Object.keys(KINDS), known = new Set(SEED_BOARDS.map((b) => b.name.toLowerCase()));
const describe = (l) => `${l.length} roles; ${l.slice(0, 3).map(([x]) => `${x.title} @ ${x.location}`).join(" / ")}`;
const probe = async (kind, slug, name) => { try { const l = await KINDS[kind](http, { name, kind, slug }); return l.length ? l : null; } catch { return null; } };

const todo = [...SEED_BOARDS, ...MORE.filter((n) => !known.has(n.toLowerCase())).map((name) => ({ name }))];
await Promise.all(Array.from({ length: 12 }, async () => {
  for (let b; (b = todo.shift());) {
    if (b.kind) { const l = await probe(b.kind, b.slug, b.name); if (l) { console.log(`OK|${b.name}|${b.kind}|${b.slug}|${l.length}`); continue; } }
    let found = false;
    for (const slug of [...new Set([...slugs(b.name), ...(ALSO[b.name] || [])])]) for (const kind of kinds) {
      const l = kind === b.kind && slug === b.slug ? null : await probe(kind, slug, b.name);
      if (l) { console.log(`FOUND|${b.name}|${kind}|${slug}|${describe(l)}`); found = true; }
    }
    if (!found) console.log(`NONE|${b.name}`);
  }
}));
