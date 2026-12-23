// On a LinkedIn job page you opened: reads the employer's address from the "Apply on company website" link
// and hands it to tada. Clicks nothing and asks LinkedIn for nothing extra.
(() => {
  // LinkedIn wraps the address: linkedin.com/safety/go/?url=<employer's page>&...
  function unwrap(href) {
    try {
      const u = new URL(href);
      if (!/(^|\.)linkedin\.com$/.test(u.hostname) || !u.pathname.startsWith("/safety/go")) return null;
      const t = new URL(u.searchParams.get("url"));
      return /^https?:$/.test(t.protocol) && !/(^|\.)linkedin\.com$|(^|\.)lnkd\.in$/.test(t.hostname) ? t.href : null;
    } catch { return null; }
  }
  // links inside the job text are wrapped the same way; the Apply button is the one with an icon
  function findApply(doc) {
    const all = [...doc.querySelectorAll('a[href*="/safety/go"]')];
    const a = all.find((x) => /company website/i.test(x.getAttribute("aria-label") || "")) || all.find((x) => x.querySelector("svg") && x.getAttribute("aria-label"));
    return a ? unwrap(a.href) : null;
  }
  const jobId = (href) => String(href).match(/\/jobs\/view\/(?:[^/?#]*-)?(\d+)/)?.[1] || null;
  globalThis.__tadaApply = { unwrap, findApply, jobId };
  if (typeof chrome === "undefined" || !chrome.runtime?.id || typeof document === "undefined") return;
  if (globalThis.__tadaApplyOn) return;
  globalThis.__tadaApplyOn = true;
  // After tada is updated, a page that was already open keeps this old copy, which can't reach tada any more.
  // It goes quiet (tada puts a fresh copy in the page) instead of throwing errors.
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const send = async (m) => { try { return alive() ? await chrome.runtime.sendMessage(m) : null; } catch { return null; } };

  let done = false;
  const look = async () => {
    if (done) return;
    if (!alive()) { obs.disconnect(); return; }
    const url = findApply(document), id = jobId(location.href);
    if (!url || !id) return;
    done = true; obs.disconnect();
    const r = await send({ type: "applyLink", id, url });
    if (r?.go) location.replace(url);        // replace: Back doesn't land on LinkedIn and bounce you forward again
  };
  const obs = new MutationObserver(look);
  obs.observe(document, { childList: true, subtree: true });
  setTimeout(() => obs.disconnect(), 30000);
  look();
})();
