import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDigest, findChatId, sendTelegram } from "../extension/src/sync/telegram.js";

const now = Date.parse("2026-12-22T09:00:00Z");
const J = (o) => ({ title: "Analyst", company: "C", location: "Berlin", url: "https://x/1", score: 5, status: "new", hardFail: [], firstSeen: "2026-12-22T06:00:00Z", ...o });

test("digest lists watchlist first, then best matches, then follow-ups; nothing to say means no message", () => {
  const jobs = [J({ title: "Senior Fraud Analyst", company: "Bolt", score: 9 }), J({ title: "Data Analyst", company: "Wise", score: 6 }), J({ title: "Old", firstSeen: "2026-12-10T00:00:00Z" }),
    J({ title: "Flagged", score: 9, hardFail: ["language: German"] }), J({ title: "Lead Analyst", company: "Monzo", status: "applied", statusAt: "2026-12-10T00:00:00Z", firstSeen: "2026-12-01T00:00:00Z" })];
  const t = buildDigest(jobs, { since: "2026-12-21T09:00:00Z", now, watchlist: ["Wise"] });
  assert.match(t, /^tada: 2 new roles, 1 to follow up/);
  assert.ok(t.indexOf("Wise") < t.indexOf("Bolt"));
  assert.match(t, /Monzo: Lead Analyst, applied 12 days ago/);
  assert.ok(!t.includes("Flagged") && !t.includes("Old"));
  assert.equal(buildDigest([J({ firstSeen: "2026-12-01T00:00:00Z" })], { since: "2026-12-21T00:00:00Z", now }), null);
});

test("telegram calls: chat id from updates, bad token explained", async () => {
  const calls = [];
  const ok = async (url, o) => { calls.push([url, JSON.parse(o.body)]); return { status: 200, json: async () => ({ ok: true, result: url.endsWith("getUpdates") ? [{ message: { chat: { id: 42, first_name: "Asha" } } }] : {} }) }; };
  assert.deepEqual(await findChatId(ok, "123:abc"), { id: 42, name: "Asha" });
  await sendTelegram(ok, "123:abc", 42, "hello");
  assert.deepEqual(calls.at(-1)[1], { chat_id: 42, text: "hello", disable_web_page_preview: true });
  const bad = async () => ({ status: 401, json: async () => ({ ok: false, description: "Unauthorized" }) });
  await assert.rejects(findChatId(bad, "x"), /didn't accept/);
  const empty = async () => ({ status: 200, json: async () => ({ ok: true, result: [] }) });
  await assert.rejects(findChatId(empty, "x"), /send it any message/);
});
