// Turns an uploaded resume (PDF, Word or text) into plain text, inside the browser.
import * as XLSX from "../vendor/xlsx.mjs";

async function pdfText(bytes) {
  const pdfjs = await import("../vendor/pdf.min.mjs");
  {
    pdfjs.GlobalWorkerOptions.workerSrc = globalThis.chrome?.runtime?.getURL ? chrome.runtime.getURL("vendor/pdf.worker.min.mjs") : new URL("../vendor/pdf.worker.min.mjs", import.meta.url).href;
  }
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, useSystemFonts: true }).promise;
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
