// tada autofill: on a job application page, a "Fill with tada" button fills the form from the user's
// saved details and resume. It never submits; fields it isn't sure about are marked for review.
(() => {
  // ---------- pure logic (tested in node) ----------
  const RULES = [
    ["eeo_gender", /\bgender\b|\bsex\b|pronoun/],
    ["eeo_race", /\brace\b|ethnic|hispanic|latino/],
    ["eeo_veteran", /veteran|military/],
    ["eeo_disability", /disabilit/],
    ["sponsorship", /sponsor/],
    ["authorized", /authori[sz]ed to work|right to work|legally (able|permitted|eligible|entitled)|eligib\w* to work|work permit|work authori/],
    ["relocate", /relocat/],
    ["heard_from", /hear about|how did you (find|learn)|referr?al source|source of (this )?application/],
    ["linkedin", /linkedin/],
    ["github", /github/],
    ["website", /website|portfolio|personal (site|url|page)|blog/],
    ["salary", /salary|compensation|pay expectation|expected (pay|ctc)|\bctc\b/],
    ["notice", /notice period|start date|when can you start|earliest start|availability to start|available to start/],
    ["years", /years? of (relevant |professional |work )?experience|how many years/],
    ["current_title", /current (job )?(title|role|position)|job title/],
    ["current_company", /current (company|employer|organi[sz]ation)|^company$|^employer$|^organi[sz]ation$/],
    ["first_name", /first\s*name|given\s*name|forename|^fname$/],
    ["last_name", /last\s*name|surname|family\s*name|^lname$/],
    ["preferred_name", /preferred (first )?name|nickname/],
    ["full_name", /^(full\s*)?name\b|^your name|legal name/],
    ["email", /e-?mail/],
    ["phone", /phone|mobile|cell|telephone/],
    ["country", /^country\b|country of residence|which country/],
    ["city", /\bcity\b|location|where are you (based|located)|current address|town/],
    ["resume", /resume|cv\b|curriculum/],
    ["cover_letter", /cover letter/],
  ];
  const AUTOCOMPLETE = { "given-name": "first_name", "family-name": "last_name", name: "full_name", email: "email", tel: "phone", "country-name": "country", country: "country", "address-level2": "city", organization: "current_company", "organization-title": "current_title", url: "website" };

  function classify(label, attrs = {}) {
    if (attrs.type === "file") return /cover/i.test(label) ? "cover_letter" : "resume";
    if (attrs.type === "email") return "email";
    if (attrs.type === "tel") return "phone";
    if (attrs.autocomplete && AUTOCOMPLETE[attrs.autocomplete]) return AUTOCOMPLETE[attrs.autocomplete];
    const t = String(label || "").toLowerCase().replace(/[*:()?]/g, " ").replace(/\s+/g, " ").trim();
    if (!t) return null;
    for (const [k, re] of RULES) if (re.test(t)) return k;
    return null;
  }

  const YES = "Yes", NO = "No";
  function answer(key, p, ctx = {}) {
    if (!p) return null;
    const abroad = ctx.jobCountry && p.country && ctx.jobCountry !== p.country;
    const atHome = ctx.jobCountry && p.country && ctx.jobCountry === p.country;
    switch (key) {
      case "first_name": return p.firstName;
      case "last_name": return p.lastName;
      case "preferred_name": return p.firstName;
      case "full_name": return [p.firstName, p.lastName].filter(Boolean).join(" ");
      case "email": return p.email;
      case "phone": return p.phone;
      case "city": return [p.city, p.country].filter(Boolean).join(", ");
      case "country": return p.country;
      case "linkedin": return p.linkedin;
      case "github": return p.github;
      case "website": return p.website || p.linkedin;
      case "current_company": return p.currentCompany;
      case "current_title": return p.currentTitle;
      case "years": return p.years;
      case "notice": return p.notice;
      case "salary": return p.salary;
      case "sponsorship": return atHome ? NO : abroad ? (p.needsSponsorship === false ? NO : YES) : (p.needsSponsorship === false ? NO : null);
      case "authorized": return atHome ? YES : abroad ? (p.needsSponsorship === false ? YES : NO) : null;
      case "relocate": return p.relocate === false ? NO : YES;
      case "heard_from": return p.heardFrom || "LinkedIn";
      case "eeo_gender": case "eeo_race": case "eeo_veteran": case "eeo_disability": return p.eeoDecline === false ? null : "__decline__";
      default: return null;
    }
  }

  const DECLINE = /decline|prefer not|don'?t wish|do not wish|not to (say|answer|disclose)|rather not|choose not/i;
  // pick the option that matches a value; options are their visible texts
  function chooseOption(options, value) {
    if (value == null || value === "") return -1;
    const opts = options.map((o) => String(o || "").trim());
    const real = opts.map((o, i) => (o && !/^(select|choose|please select|--)/i.test(o) ? i : -1)).filter((i) => i >= 0);
    if (value === "__decline__") return real.find((i) => DECLINE.test(opts[i])) ?? -1;
    const v = String(value).trim().toLowerCase();
    const exact = real.find((i) => opts[i].toLowerCase() === v);
    if (exact != null) return exact;
    if (v === "yes" || v === "no") return real.find((i) => new RegExp(`^${v}\\b`, "i").test(opts[i])) ?? -1;
    return real.find((i) => opts[i].toLowerCase().includes(v) || (v.length > 3 && v.includes(opts[i].toLowerCase()))) ?? -1;
  }

  globalThis.__jfFill = { classify, answer, chooseOption };
  if (typeof document === "undefined" || typeof chrome === "undefined" || !chrome.runtime?.id) return;
  // injected a second time from the popup: the page side is already running
  if (globalThis.__tadaPage) return;
  // After tada is updated, a page that was already open keeps this old copy, which can't reach tada any more.
  // It goes quiet (tada puts a fresh copy in the page) instead of throwing errors.
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const send = async (m) => { try { return alive() ? await chrome.runtime.sendMessage(m) : null; } catch { return null; } };
  document.querySelectorAll("[data-tada-fill]").forEach((e) => e.remove());   // a button left by the copy from before an update

  // ---------- page side ----------
  const labelOf = (el) => {
    const bits = [];
    if (el.id) { const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) bits.push(l.innerText); }
    const wrap = el.closest("label"); if (wrap) bits.push(wrap.innerText);
    if (el.getAttribute("aria-label")) bits.push(el.getAttribute("aria-label"));
    const by = el.getAttribute("aria-labelledby");
    if (by) for (const id of by.split(/\s+/)) { const n = document.getElementById(id); if (n) bits.push(n.innerText); }
    if (!bits.length) {
      const box = el.closest("fieldset, .field, .application-question, [class*='field'], [class*='question'], li, .form-group, div");
      const lg = box?.querySelector("legend, label, .label, [class*='label'], h3, h4");
      if (lg && lg !== el) bits.push(lg.innerText);
    }
    if (el.placeholder) bits.push(el.placeholder);
    bits.push(el.name || "", el.id || "");
    return bits.join(" ").replace(/\s+/g, " ").slice(0, 300);
  };
  const visible = (el) => { const r = el.getBoundingClientRect(); return (r.width > 0 && r.height > 0) || el.type === "file"; };
  const setValue = (el, v) => {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
  };
  const mark = (el, kind) => {
    const target = el.type === "file" ? (el.closest("div") || el) : el;
    target.style.outline = kind === "ok" ? "2px solid #22a06b" : "2px solid #f5b400";
    target.style.outlineOffset = "2px";
    target.dataset.tada = kind;
  };
  const required = (el) => el.required || el.getAttribute("aria-required") === "true" || /\*/.test(labelOf(el));

  async function fill() {
    if (!alive()) { say("tada was just updated. Refresh this page, then try again."); return; }
    const data = await send({ type: "getFillData", href: location.href, title: document.title });
    if (data?.error) { say("tada can't fill this page. Open the tada popup and press “Fill this page” to allow it."); return; }
    if (!data?.profile) { say("Add your details in tada Settings → Applicant details first."); return; }
    const p = data.profile, ctx = { jobCountry: data.jobCountry };
    let filled = 0, review = 0;
    const done = new Set();
    // radio groups and checkboxes answered by their group label
    const groups = new Map();
    for (const r of document.querySelectorAll("input[type=radio]")) { if (!groups.has(r.name)) groups.set(r.name, []); groups.get(r.name).push(r); }
    for (const [, radios] of groups) {
      const box = radios[0].closest("fieldset, [role=radiogroup], [class*='question'], [class*='field'], div");
      const q = box?.querySelector("legend, label, [class*='label']")?.innerText || labelOf(radios[0]);
      const key = classify(q, {});
      const val = answer(key, p, ctx);
      if (radios.some((r) => r.checked)) continue;
      const texts = radios.map((r) => (document.querySelector(`label[for="${CSS.escape(r.id)}"]`)?.innerText || r.closest("label")?.innerText || r.value || ""));
      const i = chooseOption(texts, val);
      if (i >= 0) { radios[i].click(); filled++; mark(box || radios[i], "ok"); }
      else if (radios.some(required)) { review++; mark(box || radios[0], "review"); }
      radios.forEach((r) => done.add(r));
    }
    for (const el of document.querySelectorAll("input, select, textarea")) {
      if (done.has(el) || el.disabled || el.readOnly || ["hidden", "submit", "button", "checkbox", "radio", "image", "reset"].includes(el.type) || !visible(el)) continue;
      const label = labelOf(el);
      const key = classify(label, { type: el.type, autocomplete: el.autocomplete });
      if (el.type === "file") {
        if (key === "resume" && data.resume && !el.files?.length) {
          try {
            const bytes = Uint8Array.from(atob(data.resume.b64), (c) => c.charCodeAt(0));
            const dt = new DataTransfer();
            dt.items.add(new File([bytes], data.resume.name, { type: data.resume.type || "application/pdf" }));
            el.files = dt.files;
            el.dispatchEvent(new Event("input", { bubbles: true }));
            el.dispatchEvent(new Event("change", { bubbles: true }));
            filled++; mark(el, "ok");
          } catch { review++; mark(el, "review"); }
        }
        continue;
      }
      if (el.value && el.tagName !== "SELECT") continue;
      const val = answer(key, p, ctx);
      if (el.tagName === "SELECT") {
        if (el.selectedIndex > 0 && el.value) continue;
        const i = chooseOption([...el.options].map((o) => o.text), val);
        if (i >= 0) { setValue(el, el.options[i].value); filled++; mark(el, "ok"); }
        else if (required(el)) { review++; mark(el, "review"); }
        continue;
      }
      // custom dropdowns (role=combobox): type the answer and let the user confirm the choice
      if (val && val !== "__decline__") {
        setValue(el, String(val)); filled++;
        mark(el, el.getAttribute("role") === "combobox" ? "review" : "ok");
        if (el.getAttribute("role") === "combobox") review++;
      } else if (required(el)) { review++; mark(el, "review"); }
    }
    const first = document.querySelector("[data-tada=review]");
    if (first) first.scrollIntoView({ block: "center", behavior: "smooth" });
    say(`Filled ${filled} field${filled === 1 ? "" : "s"}.${review ? ` ${review} need${review === 1 ? "s" : ""} you (yellow).` : ""} Check everything, then submit.`);
    send({ type: "filledApplication", href: location.href, filled, review });
  }

  // floating button in a shadow root so the page's styles don't touch it
  let host, msg, hidden = false;
  const inFrame = window.top !== window;
  function say(t) { if (msg) { msg.textContent = t; msg.style.display = "block"; } }
  const FIELD = "input[type=email], input[autocomplete=email], input[name*=email i], input[id*=email i], input[type=tel], input[autocomplete=tel], input[type=file], input[name*=first i][name*=name i], input[autocomplete=given-name]";
  // an application form: a contact or resume field, plus a few other fields around it
  function looksLikeForm() {
    const hits = [...document.querySelectorAll(FIELD)].filter(visible);
    if (!hits.length) return false;
    return document.querySelectorAll("input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea").length >= 3;
  }
  function mount(force) {
    if (hidden || !document.body) return;
    if (host?.isConnected) return;
    if (!force && !looksLikeForm()) return;
    host = document.createElement("div");
    host.dataset.tadaFill = "1";
    // inside an embedded form, a fixed button would sit at the bottom of a tall frame, out of sight
    host.style.cssText = inFrame ? "position:sticky;top:12px;z-index:2147483646;display:flex;justify-content:flex-end;padding:8px 12px;pointer-events:none" : "position:fixed;right:18px;bottom:18px;z-index:2147483646";
    const root = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = ".w{pointer-events:auto;font:500 13px/1.4 system-ui,sans-serif;display:flex;flex-direction:column;align-items:flex-end;gap:8px}button{all:unset;cursor:pointer;background:#171717;color:#fafaf8;padding:10px 16px;border-radius:999px;box-shadow:0 6px 20px rgba(0,0,0,.25);display:flex;gap:8px;align-items:center}button:hover{opacity:.92}.m{display:none;max-width:300px;background:#fff;color:#171717;padding:10px 12px;border-radius:12px;box-shadow:0 6px 20px rgba(0,0,0,.2)}.x{background:none;color:#777;padding:2px 6px;box-shadow:none;font-size:12px}";
    const w = document.createElement("div"); w.className = "w";
    msg = document.createElement("div"); msg.className = "m";
    const b = document.createElement("button");
    const icon = document.createElement("img"); icon.src = chrome.runtime.getURL("icons/32.png"); icon.width = 18; icon.height = 18; icon.alt = "";
    b.append(icon, "Fill with tada");
    b.onclick = () => fill().catch((e) => say(`Couldn't fill: ${e.message}`));
    const x = document.createElement("button"); x.className = "x"; x.textContent = "hide"; x.onclick = () => { hidden = true; host.remove(); };
    w.append(msg, b, x); root.append(style, w);
    if (inFrame) document.body.prepend(host); else document.body.append(host);
  }
  // keep watching: on many sites the form only appears after "Apply", or the page swaps views without reloading
  let queued = false;
  const check = () => { queued = false; if (!alive()) { obs.disconnect(); return; } mount(); };
  mount();
  const obs = new MutationObserver(() => { if (!queued && !(host?.isConnected) && !hidden) { queued = true; setTimeout(check, 400); } });
  obs.observe(document.documentElement, { childList: true, subtree: true });
  globalThis.__tadaPage = { fill: () => { hidden = false; mount(true); return fill(); }, mount };
})();
