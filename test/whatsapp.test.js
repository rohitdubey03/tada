import { test } from "node:test";
import assert from "node:assert/strict";
import { sendWhatsApp, normPhone } from "../extension/src/sync/whatsapp.js";

test("phone numbers are sent in international format", () => {
  assert.equal(normPhone("+91 90000 00000"), "+919000000000");
  assert.equal(normPhone("91-9000000000"), "+919000000000");
});

test("send: success, long text split, bad key explained", async () => {
  const urls = [];
  const ok = async (u) => { urls.push(new URL(u)); return { status: 200, text: async () => "<p>Message queued. You will receive it in a few seconds.</p>" }; };
  await sendWhatsApp(ok, "+91 90000 00000", " 123456 ", "hello");
  assert.equal(urls[0].searchParams.get("phone"), "+919000000000");
  assert.equal(urls[0].searchParams.get("apikey"), "123456");
  assert.equal(urls[0].searchParams.get("text"), "hello");
  urls.length = 0;
  await sendWhatsApp(ok, "+1", "k", ("line of text\n").repeat(300), { wait: async () => {} });
  assert.ok(urls.length >= 3);
  const bad = async () => ({ status: 200, text: async () => "APIKey is invalid. Please check" });
  await assert.rejects(sendWhatsApp(bad, "+1", "k", "x"), /didn't accept/);
  const down = async () => ({ status: 503, text: async () => "" });
  await assert.rejects(sendWhatsApp(down, "+1", "k", "x"), /HTTP 503/);
});
