// Digest to WhatsApp through CallMeBot, a free service for sending messages to your own number.
// The user activates it from their phone and gets a personal key; tada sends to that number only.
const API = "https://api.callmebot.com/whatsapp.php";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const normPhone = (p) => {
  const d = String(p || "").replace(/[^\d+]/g, "");
  return d.startsWith("+") ? d : d ? `+${d}` : "";
};

async function sendOne(fetchImpl, phone, apikey, text) {
  const url = `${API}?${new URLSearchParams({ phone: normPhone(phone), apikey: String(apikey).trim(), text, source: "tada" })}`;
  let r;
  try { r = await fetchImpl(url, { credentials: "omit" }); } catch { throw new Error("Couldn't reach CallMeBot. Check your internet connection and try again."); }
  const body = (await r.text().catch(() => "")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (r.status === 200 && /queued|sent|will be delivered/i.test(body)) return;
  if (/apikey|api key/i.test(body) && /invalid|wrong|not valid|incorrect/i.test(body)) throw new Error("CallMeBot didn't accept that phone number and key. Check both, or request a new key.");
  throw new Error(`CallMeBot: ${body.slice(0, 160) || `HTTP ${r.status}`}`);
}

export async function sendWhatsApp(fetchImpl, phone, apikey, text, { pause = 3000, wait = sleep } = {}) {
  const chunks = text.match(/[\s\S]{1,1400}(\n|$)/g) || [text];
  for (let i = 0; i < chunks.length; i++) {
    if (i) await wait(pause);   // a free shared service: one message at a time
    await sendOne(fetchImpl, phone, apikey, chunks[i].trim());
  }
}
