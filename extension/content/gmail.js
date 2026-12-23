// Runs in Gmail only after you turn on "Track replies from Gmail". Reads the emails on screen and hands
// them to tada on this computer. Never clicks, changes or sends anything.
(() => {
  const iso = (t) => { const d = new Date(String(t || "").replace(/[\u202f\u00a0]/g, " ").replace(/ at /, " ")); return isNaN(d) ? null : d.toISOString(); };
  const txt = (el) => (el ? (el.innerText ?? el.textContent ?? "").replace(/\s+/g, " ").trim() : "");
  function readRows(doc) {
    return [...doc.querySelectorAll("tr.zA, tr[role=row]")].map((r) => {
      const who = r.querySelector("[email]");
      const time = [...r.querySelectorAll("span[title]")].map((s) => iso(s.getAttribute("title"))).find(Boolean);
      const subject = txt(r.querySelector(".bog, [data-thread-id]"));
      if (!who || !time || !subject) return null;
      return { from: who.getAttribute("name") || txt(who), email: who.getAttribute("email"), subject, text: txt(r.querySelector(".y2")).replace(/^[\s\-–—]+/, ""), at: time };
    }).filter(Boolean);
  }
  function readOpen(doc) {
    const subject = txt(doc.querySelector("h2.hP, h2[data-thread-perm-id]"));
    if (!subject) return [];
    return [...doc.querySelectorAll(".a3s")].map((b) => {
      const box = b.closest(".gs, .adn, [data-message-id]") || doc, who = box.querySelector(".gD[email], [email]");
      const time = [...box.querySelectorAll(".g3[title], span[title]")].map((s) => iso(s.getAttribute("title"))).find(Boolean);
      const raw = (b.innerText ?? b.textContent ?? "").trim();
      return who && time && raw ? { from: who.getAttribute("name") || txt(who), email: who.getAttribute("email"), subject, text: raw.slice(0, 6000), at: time, full: true } : null;
    }).filter(Boolean);
  }
  globalThis.__tadaMail = { readRows, readOpen };
  if (typeof chrome === "undefined" || !chrome.runtime?.id || typeof document === "undefined" || globalThis.__tadaMailOn) return;
  globalThis.__tadaMailOn = true;
  // After tada is updated, a page that was already open keeps this old copy, which can't reach tada any more.
  // It goes quiet (tada puts a fresh copy in the page) instead of throwing errors.
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const send = async (m) => { try { return alive() ? await chrome.runtime.sendMessage(m) : null; } catch { return null; } };
  const sent = new Set();
  let timer = 0;
  const scan = () => {
    timer = 0;
    if (!alive()) { obs.disconnect(); return; }
    const fresh = [...readRows(document), ...readOpen(document)].filter((m) => { const k = `${m.email}|${m.subject}|${m.at}|${!!m.full}`; if (sent.has(k)) return false; sent.add(k); return true; });
    if (fresh.length) send({ type: "mailSeen", mails: fresh });
  };
  const obs = new MutationObserver(() => { timer ||= setTimeout(scan, 1500); });
  obs.observe(document.documentElement, { childList: true, subtree: true });
  scan();
})();
