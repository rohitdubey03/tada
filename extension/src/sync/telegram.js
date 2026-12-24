// Daily digest to the user's phone through their own Telegram bot. The bot token and chat id stay in
// this browser; messages go straight from the browser to Telegram.
import { hideOff } from "../core/closed.js";
import { followUpDue, isWatched } from "../core/personal.js";

export function buildDigest(jobs, { since, now = Date.now(), followUpDays = 7, watchlist = [], max = 10, minScore = 0 } = {}) {
  const fresh = jobs.filter((j) => j.firstSeen > since && !j.hardFail?.length && !j.closedAt && !hideOff(j) && !["skip", "archived"].includes(j.status) && j.score >= minScore)
    .sort((a, b) => b.score - a.score);
  const watched = fresh.filter((j) => isWatched(j, watchlist));
  const follow = jobs.filter((j) => followUpDue(j, now, followUpDays) != null);
  if (!fresh.length && !follow.length) return null;
  const line = (j) => `• ${j.title} at ${j.company}${j.location ? ` (${j.location})` : ""}, score ${j.score}\n  ${j.url}`;
  const parts = [`tada: ${fresh.length} new role${fresh.length === 1 ? "" : "s"}${follow.length ? `, ${follow.length} to follow up` : ""}`];
  if (watched.length) parts.push(`On your watchlist:\n${watched.slice(0, 5).map(line).join("\n")}`);
  const top = fresh.filter((j) => !watched.includes(j)).slice(0, max);
  if (top.length) parts.push(`Best new matches:\n${top.map(line).join("\n")}`);
  if (fresh.length > top.length + watched.length) parts.push(`+${fresh.length - top.length - watched.length} more in the dashboard`);
  if (follow.length) parts.push(`Follow up:\n${follow.slice(0, 5).map((j) => `• ${j.company}: ${j.title}, applied ${followUpDue(j, now, followUpDays)} days ago`).join("\n")}`);
  return parts.join("\n\n");
}

const API = (token, method) => `https://api.telegram.org/bot${encodeURIComponent(token)}/${method}`;

async function call(fetchImpl, token, method, body) {
  let r;
  try { r = await fetchImpl(API(token, method), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}), credentials: "omit" }); }
  catch { throw new Error("Couldn't reach Telegram. Check your internet connection and try again."); }
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(r.status === 401 || r.status === 404 ? "Telegram didn't accept that bot token" : `Telegram error: ${j.description || r.status}`);
  return j.result;
}

// After the user messages their bot once, its chat shows up in getUpdates.
export async function findChatId(fetchImpl, token) {
  const updates = await call(fetchImpl, token, "getUpdates", { limit: 20 });
  const chats = updates.map((u) => (u.message || u.channel_post || u.my_chat_member)?.chat).filter(Boolean);
  if (!chats.length) throw new Error("No message found yet. Open your bot in Telegram, press Start or send it any message, then try again.");
  const c = chats.at(-1);
  return { id: c.id, name: c.first_name || c.title || c.username || String(c.id) };
}

export async function sendTelegram(fetchImpl, token, chatId, text) {
  const chunks = text.match(/[\s\S]{1,3900}(\n|$)/g) || [text];
  for (const t of chunks) await call(fetchImpl, token, "sendMessage", { chat_id: chatId, text: t, disable_web_page_preview: true });
}
