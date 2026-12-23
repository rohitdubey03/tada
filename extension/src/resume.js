// Turns an uploaded resume (PDF, Word or text) into plain text, inside the browser.
import * as XLSX from "../vendor/xlsx.mjs";

async function pdfText(bytes) {
  const pdfjs = await import("../vendor/pdf.min.mjs");
  {
    pdfjs.GlobalWorkerOptions.workerSrc = globalThis.chrome?.runtime?.getURL ? chrome.runtime.getURL("vendor/pdf.worker.min.mjs") : new URL("../vendor/pdf.worker.min.mjs", import.meta.url).href;
  }
  // pdf.js takes over the memory it is given, so hand it a copy
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes).slice(), isEvalSupported: false, useSystemFonts: true }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const c = await (await doc.getPage(i)).getTextContent();
    pages.push(c.items.map((it) => it.str + (it.hasEOL ? "\n" : " ")).join(""));
  }
  await doc.destroy();
  return pages.join("\n");
}

function docxText(bytes) {
  const zip = XLSX.CFB.read(new Uint8Array(bytes), { type: "array" });
  const entry = XLSX.CFB.find(zip, "word/document.xml") || XLSX.CFB.find(zip, "/word/document.xml");
  if (!entry) throw new Error("This Word file has no document text");
  const xml = new TextDecoder().decode(entry.content);
  return xml.replace(/<w:tab\/>/g, " ").replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").trim();
}

export async function resumeText(bytes, filename) {
  const ext = (filename.match(/\.([a-z0-9]+)$/i)?.[1] || "").toLowerCase();
  let text;
  if (ext === "pdf") text = await pdfText(bytes);
  else if (ext === "docx") text = docxText(bytes);
  else if (ext === "txt" || ext === "md") text = new TextDecoder().decode(bytes);
  else throw new Error("Upload a PDF, Word (.docx) or text file");
  return text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

const TYPES = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", txt: "text/plain", md: "text/markdown" };
// Saves the file (attached to applications) and its text (resume fit). Text is empty for a scan: the file still counts.
export async function saveResume(db, file) {
  const data = await file.arrayBuffer(), ext = (file.name.match(/\.([a-z0-9]+)$/i)?.[1] || "").toLowerCase();
  const text = await resumeText(data, file.name);
  await db.setMeta("resumeFile", { name: file.name, type: file.type || TYPES[ext], data });
  if (text) await db.setMeta("resume", { name: file.name, text, uploadedAt: new Date().toISOString() });
  return { text };
}
export async function removeResume(db) { await db.setMeta("resume", null); await db.setMeta("resumeFile", null); }
