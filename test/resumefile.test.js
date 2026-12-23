import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { openDb } from "../extension/src/store/db.js";
import { resumeText, saveResume, removeResume } from "../extension/src/resume.js";

const fix = (n) => { const b = readFileSync(new URL(`./fixtures/${n}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const F = (name, type, buf = fix(name)) => ({ name, type, arrayBuffer: async () => buf });

test("reading a PDF leaves the file intact, so it can still be saved", async () => {
  const buf = fix("resume.pdf"), size = buf.byteLength;
  assert.match(await resumeText(buf, "resume.pdf"), /Data Analyst/);
  assert.equal(buf.byteLength, size); structuredClone(buf);
});
test("an upload saves both the text and the file to attach", async () => {
  const db = await openDb("rf1");
  for (const [n, t] of [["resume.pdf", "application/pdf"], ["resume.docx", ""]]) {
    assert.ok((await saveResume(db, F(n, t))).text);
    const f = await db.getMeta("resumeFile");
    assert.equal(f.name, n); assert.equal(f.data.byteLength, fix(n).byteLength); assert.equal((await db.getMeta("resume")).name, n);
  }
  assert.match((await db.getMeta("resumeFile")).type, /wordprocessingml/);
  await removeResume(db); assert.equal(await db.getMeta("resume"), null); assert.equal(await db.getMeta("resumeFile"), null, "removed means no longer attached");
});
test("a scan with no readable text is still attached", async () => {
  const db = await openDb("rf2");
  assert.equal((await saveResume(db, F("scan.txt", "text/plain", new ArrayBuffer(0)))).text, "");
  assert.equal((await db.getMeta("resumeFile")).name, "scan.txt"); assert.equal(await db.getMeta("resume"), null);
});
