// Runs on job application sites. When the page shows an application confirmation, tells the
// extension so the matching role can be marked applied. Reads the page; never changes it.
(() => {
  const ATS = /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|myworkdayjobs\.com|smartrecruiters\.com|icims\.com|bamboohr\.com|recruitee\.com|personio\.(de|com)|teamtailor\.com)$/i;
  const DONE = [
    /\bthank(s| you)(?: so much)? for (applying|your application|submitting your application|your interest and application)\b/i,
    /\b(your )?application (has been |was |is )?(successfully )?(submitted|received|sent|complete)\b/i,
    /\bwe(?:'ve| have) (successfully )?received your application\b/i,
    /\byou(?:'ve| have) (successfully )?applied\b/i,
    /\bsuccessfully (applied|submitted)\b/i,
  ];
  const NOT_YET = /\b(before you submit|submit your application|review your application|fields marked)\b/i;

  function isConfirmation(text, href) {
    let host = "";
    try { host = new URL(href).hostname; } catch { return false; }
    const t = String(text || "").slice(0, 20000);
    if (/(^|\.)linkedin\.com$/i.test(host)) {
      if (!/\/jobs\//.test(href)) return false;
      return /your application was sent/i.test(t) || /\bApplied (\d+ (second|minute|hour)s?|a few seconds|a minute|an hour) ago\b/i.test(t) || /\bApplied (just )?now\b/i.test(t);
    }
    if (!ATS.test(host)) return false;
    if (!DONE.some((re) => re.test(t))) return false;
    // a form that is still to be filled mentions submitting but has no completed-state wording near the top
    if (NOT_YET.test(t) && !/thank|received|successfully/i.test(t)) return false;
    return true;
  }
  globalThis.__jfDetect = { isConfirmation };
  if (typeof chrome === "undefined" || !chrome.runtime?.id || typeof document === "undefined") return;
  if (globalThis.__jfWatching) return;
  globalThis.__jfWatching = true;
  // After tada is updated, a page that was already open keeps this old copy, which can't reach tada any more.
  // It goes quiet (tada puts a fresh copy in the page) instead of throwing errors.
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const send = async (m) => { try { return alive() ? await chrome.runtime.sendMessage(m) : null; } catch { return null; } };

  // the employer's application page, so next time tada can link straight here
  if (window.top === window && location.pathname.length > 1 && ATS.test(location.hostname)) send({ type: "landed", href: location.origin + location.pathname });

  let sentFor = "";
  let timer, obs;
  const check = () => {
    if (!alive()) { obs?.disconnect(); return; }
    const href = location.href;
    if (sentFor === href) return;
    const text = document.body ? document.body.innerText : "";
    if (isConfirmation(text, href)) {
      sentFor = href;
      send({ type: "appliedDetected", href, title: document.title });
    }
  };
  const schedule = () => { clearTimeout(timer); timer = setTimeout(check, 800); };
  check();
  obs = new MutationObserver(schedule);
  obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  setTimeout(() => obs.disconnect(), 30 * 60 * 1000);
})();
