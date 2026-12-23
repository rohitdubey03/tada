// Backup to/from one JSON file, and reading a past-applications tracker (xlsx or csv).
import * as XLSX from "../vendor/xlsx.mjs";
import { outcomeOf } from "./core/personal.js";

const LISTS = ["profiles", "boards", "applied", "jobs", "listings", "runs"];

export async function exportBackup(db) {
  const all = await db.exportAll();
  const meta = Object.fromEntries(all.meta.map((m) => [m.k, m.v]));
  return { version: 1, exportedAt: new Date().toISOString(), settings: meta.settings || null,
    profiles: all.profiles, boards: all.boards, applied: all.applied, jobs: all.jobs, listings: all.listings, runs: all.runs, checkpoints: all.checkpoints };
}

export function validateBackup(o) {
  if (!o || typeof o !== "object" || o.version === undefined) return ["This file is not a tada backup"];
  if (o.version !== 1) return [`Backup version ${o.version} is not supported`];
  const errs = [];
  for (const k of LISTS) if (o[k] !== undefined && !Array.isArray(o[k])) errs.push(`${k} must be a list`);
  if (o.settings != null && typeof o.settings !== "object") errs.push("settings must be an object");
  return errs;
}

export async function importBackup(db, o) {
  const errs = validateBackup(o);
  if (errs.length) throw new Error(errs.join("; "));
  await db.importAll({ profiles: o.profiles || [], boards: o.boards || [], applied: o.applied || [], jobs: o.jobs || [], listings: o.listings || [],
    runs: o.runs || [], checkpoints: o.checkpoints || [], meta: o.settings ? [{ k: "settings", v: o.settings.gmail ? { ...o.settings, gmail: false } : o.settings }] : [] });
}

const COMPANY = /^(company|company name|employer|organisation|organization)$/;
const ROLE = /^(role|title|job title|position|job|role title|job role)$/;
const PLACE = /^(location|country|job location|city|region)$/;
const OUTCOME = /^(status|outcome|result|stage|response|application status|current status)$/;
const RANK = { positive: 2, negative: 1, pending: 0 };

export function parseTracker(data, filename) {
  const wb = /\.csv$/i.test(filename) && typeof data === "string" ? XLSX.read(data, { type: "string" }) : XLSX.read(data, { type: "array" });
  const out = new Map();
  let found = false;
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: "" });
    const hi = rows.findIndex((r) => r.some((c) => COMPANY.test(String(c).trim().toLowerCase())) && r.some((c) => ROLE.test(String(c).trim().toLowerCase())));
    if (hi < 0) continue;
    found = true;
    const h = rows[hi].map((c) => String(c).trim().toLowerCase());
    const ci = h.findIndex((c) => COMPANY.test(c)), ri = h.findIndex((c) => ROLE.test(c)), oi = h.findIndex((c) => OUTCOME.test(c)), pi = h.findIndex((c) => PLACE.test(c));
    for (const r of rows.slice(hi + 1)) {
      const company = String(r[ci] || "").trim(), role = String(r[ri] || "").trim();
      if (!company || !role) continue;
      const k = `${company.toLowerCase()}|${role.toLowerCase()}`;
      const outcome = oi >= 0 ? outcomeOf(r[oi]) : "pending";
      const prev = out.get(k);
      if (!prev || RANK[outcome] > RANK[prev.outcome]) out.set(k, { company: prev?.company || company, role: prev?.role || role, outcome, ...(pi >= 0 && String(r[pi] || "").trim() ? { location: String(r[pi]).trim() } : prev?.location ? { location: prev.location } : {}) });
    }
  }
  if (!found) throw new Error("Couldn't find a Company column and a Role (or Title / Position) column in this file");
  return [...out.values()];
}
