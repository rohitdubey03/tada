// tada autofill: on a job application page, a "Fill with tada" button fills the form from the user's
// saved details and resume, and from answers they chose to save. In an apply queue it fills by itself when the
// form appears. It never submits; fields it isn't sure about are marked for review.
(() => {
  // ---------- pure logic (tested in node) ----------
  const AUTH = /authori[sz]ed to work|right to work|legally (able|permitted|eligible|entitled)|eligib\w* to work|work permit|work authori/;
  const RULES = [
    ["eeo_gender", /\bgender\b|\bsex\b|pronoun/],
    ["eeo_race", /\brace\b|ethnic|hispanic|latino/],
    ["eeo_veteran", /veteran|military/],
    ["eeo_disability", /disabilit/],
    ["sponsorship", /sponsor/],
    ["authorized", AUTH],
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
    ["country", /^country\b|country of residence|(which|what) country/],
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
    if (!t || /\bpassword\b|\bif (it'?s |it is )?different\b/.test(t)) return null;
    // the same words can ask opposite things: "can you work here without sponsorship?" / "do you need sponsorship to work here?"
    const spons = t.search(/sponsor/), auth = t.search(AUTH);
    if (spons >= 0) {
      if (/without\b.{0,40}sponsor/.test(t)) return "authorized";
      if (/\b(not|n't|no longer|never) (need|requir)\w*/.test(t) || (auth >= 0 && auth < spons)) return null;
    }
    for (const [k, re] of RULES) if (re.test(t)) return k;
    return null;
  }

  // a long question that merely mentions a phone or a city is asking for something else
  const IDENTITY = new Set(["phone", "city", "email", "country", "website", "linkedin", "github", "full_name", "current_company", "current_title", "first_name", "last_name"]);
  // and "Yes" or "No" only answers a question that can be answered that way ("which document do you hold" can't)
  const YES_NO = new Set(["authorized", "sponsorship", "relocate"]);
  const essay = (key, tag, question) => ((tag === "TEXTAREA" && IDENTITY.has(key) && question.length > 60) || (YES_NO.has(key) && question && !/^\W*(do|does|are|is|am|will|would|can|could|have|has|if)\b/i.test(question)) ? null : key);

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
      case "website": return p.website;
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
    if (v === "yes" || v === "no") { const hits = real.filter((i) => new RegExp(`^${v}\\b`, "i").test(opts[i])); return hits.length === 1 ? hits[0] : -1; }   // "Yes, visa A" or "Yes, visa B" is yours to pick
    // whole words only: "India" is not in "British Indian Ocean Territory"
    const has = (long, short) => new RegExp(`(^|[^\\p{L}\\p{N}])${short.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "u").test(long);
    return real.find((i) => opts[i].toLowerCase().startsWith(v) && has(opts[i].toLowerCase(), v)) ?? real.find((i) => has(opts[i].toLowerCase(), v) || (v.length > 3 && has(v, opts[i].toLowerCase()))) ?? -1;
  }

  // place lists read "Pune, Maharashtra, India": the city has to come first and the country has to be there
  const ISO3 = { india: "ind", germany: "deu", netherlands: "nld", "united kingdom": "gbr", "united states": "usa", ireland: "irl", spain: "esp", portugal: "prt", france: "fra", italy: "ita", poland: "pol", sweden: "swe", norway: "nor", denmark: "dnk", finland: "fin", switzerland: "che", austria: "aut", belgium: "bel", czechia: "cze", romania: "rou", greece: "grc", cyprus: "cyp", hungary: "hun", canada: "can", australia: "aus", "new zealand": "nzl", singapore: "sgp", "united arab emirates": "are", "saudi arabia": "sau", japan: "jpn", brazil: "bra", mexico: "mex", "south africa": "zaf", nigeria: "nga", kenya: "ken", egypt: "egy", pakistan: "pak", bangladesh: "bgd", "sri lanka": "lka", nepal: "npl", philippines: "phl", indonesia: "idn", vietnam: "vnm", malaysia: "mys", thailand: "tha", turkey: "tur", israel: "isr", ukraine: "ukr" };
  // the one country a question names, if it names just one
  function countryAsked(q) {
    const t = String(q || ""), low = t.toLowerCase(), hits = new Set(Object.keys(ISO3).filter((c) => new RegExp(`\\b${c}\\b`).test(low)));
    if (/\bU\.?S\.?(A\.?)?(?![\w])/.test(t)) hits.add("united states");
    if (/\bU\.?K\.?(?![\w])/.test(t)) hits.add("united kingdom");
    return hits.size === 1 ? [...hits][0].replace(/\b\w/g, (c) => c.toUpperCase()) : null;
  }
  function chooseCity(options, value) {
    const [city, ...rest] = String(value).toLowerCase().split(",").map((x) => x.trim()), country = rest.at(-1) || "";
    return options.findIndex((o) => { const parts = String(o || "").toLowerCase().split(",").map((x) => x.trim()); return !!city && parts[0] === city && (!country || parts.includes(country) || (ISO3[country] && parts.at(-1) === ISO3[country])); });
  }
  // which upload boxes are for the resume: the ones that say so, or the only one there is
  function resumeBoxes(labels) {
    const all = labels.map((l, i) => [String(l || "").toLowerCase().replace(/_/g, " "), i]).filter(([l]) => !/cover|auto-?fill/.test(l));
    const named = all.filter(([l]) => /resume|résumé|\bcv\b|curriculum/.test(l));
    return (named.length ? named : labels.length === 1 ? all : []).map(([, i]) => i);
  }

  // the first line that has words in it: some forms put the "*" on a line of its own
  const firstLine = (t) => String(t || "").split("\n").map((x) => x.replace(/\s+/g, " ").trim()).find((x) => /\p{L}{2}/u.test(x)) || "";

  globalThis.__jfFill = { classify, answer, chooseOption, essay, chooseCity, resumeBoxes, firstLine, countryAsked };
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

  // the question as a person reads it, without the field's technical name
  const questionOf = (el) => {
    const bits = [];
    if (el.id) { const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) bits.push(l.innerText); }
    if (!bits.length) for (const id of (el.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean)) { const n = document.getElementById(id); if (n) bits.push(n.innerText); }
    if (!bits.length && el.getAttribute("aria-label")) bits.push(el.getAttribute("aria-label"));
    if (!bits.length) { const box = el.closest("label, fieldset, .field, .application-question, [class*='field'], [class*='question'], li, .form-group, div"); const l = box?.matches("label") ? box : box?.querySelector("legend, label, .label, [class*='label'], h3, h4"); if (l) bits.push(l.innerText); }
    return (firstLine(bits[0]) || firstLine(el.placeholder)).slice(0, 400);
  };
  const isLeverPlace = (el) => el.name === "location" && /(^|\.)lever\.co$/.test(location.hostname);   // a text box that only keeps a place picked from its list
  const isCombo = (el) => el.getAttribute("role") === "combobox" || isLeverPlace(el);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // what a custom dropdown shows as chosen: its own text box is empty once an option is picked
  const comboShown = (el) => { let b = el.parentElement; for (let i = 0; b && i < 5; i++, b = b.parentElement) { const v = b.querySelector("[class*='single-value'], [class*='singleValue']"); if (v) return v.innerText.trim(); if (b.matches("fieldset, form")) break; } return el.value.trim(); };
  // open a custom dropdown and pick the option that matches; true only when it was really chosen
  const press = (e) => { for (const t of ["mousedown", "mouseup", "click"]) e.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window })); };
  const typeIn = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); };
  async function pickCombo(el, val, key) {
    const city = key === "city", listOnly = el.readOnly || val === "__decline__";
    const before = new Set(document.querySelectorAll("[role=option]"));   // another widget's list (the phone country picker keeps one in the page)
    el.focus();
    // open it first: some lists ignore typing while closed
    press(el);
    await sleep(100);
    if (el.getAttribute("aria-expanded") === "false") { el.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", code: "ArrowDown", keyCode: 40, bubbles: true })); await sleep(100); }
    // yes/no and decline lists are short, and a typed "No" would hide "I am not authorized"
    if (!listOnly && !/^(yes|no)$/i.test(val)) typeIn(el, city ? String(val).split(",")[0] : String(val));
    if (isLeverPlace(el)) for (const t of ["keydown", "keyup"]) el.dispatchEvent(new KeyboardEvent(t, { key: "e", bubbles: true }));
    for (let i = 0; i < (city ? 24 : 8); i++) {
      await sleep(150);
      const list = document.getElementById(el.getAttribute("aria-controls") || el.getAttribute("aria-owns") || "");
      const opts = [...(list || document).querySelectorAll(isLeverPlace(el) ? ".dropdown-location" : "[role=option]")].filter((o) => (list || !before.has(o)) && o.getBoundingClientRect().height > 0), texts = opts.map((o) => o.innerText);
      const at = city ? chooseCity(texts, val) : chooseOption(texts, val);
      if (at < 0) continue;
      press(opts[at]);
      await sleep(150);
      return el.getAttribute("aria-expanded") !== "true" && !!comboShown(el);
    }
    if (!listOnly) typeIn(el, "");
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true })); el.blur();
    return false;
  }

  const optionText = (r) => document.querySelector(`label[for="${CSS.escape(r.id)}"]`)?.innerText || r.closest("label")?.innerText || r.value || "";
  // every field tada could fill, with its question
  function fields() {
    const out = [], groups = new Map();
    for (const r of document.querySelectorAll("input[type=radio]")) { if (!groups.has(r.name)) groups.set(r.name, []); groups.get(r.name).push(r); }
    for (const [, radios] of groups) {
      // the question sits above the options, so step out until the box holds all of them
      let box = radios[0].closest("fieldset, [role=radiogroup], [class*='question'], [class*='field'], div");
      while (box?.parentElement && box.parentElement !== document.body && !radios.every((r) => box.contains(r))) box = box.parentElement;
      const own = new Set(radios.map((r) => r.closest("label") || document.querySelector(`label[for="${CSS.escape(r.id)}"]`)));
      const find = (b) => [...(b?.querySelectorAll("legend, label, [class*='label'], [class*='question-text'], h3, h4") || [])].find((l) => ![...own].some((o) => o && (o === l || o.contains(l) || l.contains(o))) && firstLine(l.innerText));
      const by = document.getElementById(box?.getAttribute("aria-labelledby") || ""), head = by || find(box) || find(box?.parentElement);
      const q = firstLine(head?.innerText) || firstLine(labelOf(radios[0]));
      out.push({ kind: "radio", el: radios[0], radios, box: box || radios[0], q, key: classify(q, {}), required: radios.some(required) || /\*/.test(head?.innerText || "") });
    }
    for (const el of document.querySelectorAll("input, select, textarea")) {
      if (el.disabled || (el.readOnly && !isCombo(el)) || (el.type !== "file" && (el.getAttribute("aria-hidden") === "true" || (el.tabIndex < 0 && !isCombo(el)))) || ["hidden", "submit", "button", "checkbox", "radio", "image", "reset", "password"].includes(el.type) || !visible(el)) continue;
      const q = questionOf(el);
      out.push({ kind: el.type === "file" ? "file" : el.tagName === "SELECT" ? "select" : isCombo(el) ? "combo" : "text", el, box: el, q, key: essay(classify(labelOf(el), { type: el.type, autocomplete: el.autocomplete }), el.tagName, q), required: required(el) });
    }
    const files = out.filter((f) => f.kind === "file"), cv = new Set(resumeBoxes(files.map((f) => labelOf(f.el))));
    files.forEach((f, i) => { f.key = cv.has(i) ? "resume" : null; });
    return out;
  }
  const valueOf = (f) => (f.kind === "radio" ? (f.radios.some((r) => r.checked) ? optionText(f.radios.find((r) => r.checked)).trim() : "") : f.kind === "select" ? (f.el.selectedIndex > 0 && f.el.value ? f.el.options[f.el.selectedIndex].text.trim() : "") : f.kind === "combo" ? comboShown(f.el) : f.el.value.trim());

  let asked = null, busy = false;      // after a fill: the questions tada had no answer of its own for, and what it put there
  async function fill() {
    if (!alive()) { say("tada was just updated. Refresh this page, then try again."); return; }
    if (busy) return;
    busy = true;
    try { await fillNow(); } finally { busy = false; }
  }
  async function fillNow() {
    const data = await send({ type: "getFillData", href: location.href, title: document.title });
    if (data?.error) { say("tada can't fill this page. Open the tada popup and press “Fill this page” to allow it."); return; }
    if (!data?.profile) { say("Add your details in tada Settings → Applicant details first."); return; }
    const p = data.profile, reply = (f) => answer(f.key, p, { jobCountry: (YES_NO.has(f.key) && countryAsked(f.q)) || data.jobCountry });
    let filled = 0, review = 0;
    const ok = (f) => { filled++; mark(f.box, "ok"); }, look = (f, put) => { if (put) filled++; review++; mark(f.box, "review"); };
    const all = fields(), unknown = all.filter((f) => f.kind !== "file" && f.q && (f.key == null || reply(f) == null || reply(f) === ""));
    const saved = unknown.length ? (await send({ type: "findAnswers", href: location.href, title: document.title, questions: unknown.map((f) => f.q) }))?.answers || [] : [];
    asked = unknown.map((f, i) => ({ ...f, put: null, saved: saved[i] || null }));
    for (const f of all) {
      const known = asked.find((u) => u.el === f.el), hit = known?.saved, val = hit ? hit.a : reply(f), done = hit && !hit.sure ? (x) => look(x, true) : ok;
      if (f.kind === "file") {
        if (f.key === "resume" && data.resume && !f.el.files?.length) {
          try {
            const bytes = Uint8Array.from(atob(data.resume.b64), (c) => c.charCodeAt(0));
            const dt = new DataTransfer();
            dt.items.add(new File([bytes], data.resume.name, { type: data.resume.type || "application/pdf" }));
            f.el.files = dt.files;
            f.el.dispatchEvent(new Event("input", { bubbles: true }));
            f.el.dispatchEvent(new Event("change", { bubbles: true }));
            ok(f);
          } catch { look(f); }
        }
        continue;
      }
      if (valueOf(f)) continue;
      if (f.kind === "radio") {
        const i = chooseOption(f.radios.map(optionText), val);
        if (i >= 0) { f.radios[i].click(); done(f); } else if (f.required) look(f);
      } else if (f.kind === "select") {
        const i = chooseOption([...f.el.options].map((o) => o.text), val);
        if (i >= 0) { setValue(f.el, f.el.options[i].value); done(f); } else if (f.required) look(f);
      } else if (val && (f.kind === "combo" || val !== "__decline__")) {
        if (f.kind === "combo") { if (await pickCombo(f.el, val, f.key)) done(f); else if (f.required) look(f); }
        else { setValue(f.el, String(val)); done(f); }
      } else if (f.required) look(f);
    }
    // some forms wipe a value they didn't offer themselves: never leave an empty field marked as done
    await sleep(700);
    for (const f of all) if (f.kind !== "file" && f.box.dataset.tada === "ok" && f.el.isConnected && !valueOf(f)) { filled--; if (f.required) { review++; mark(f.box, "review"); } else { f.box.style.outline = ""; delete f.box.dataset.tada; } }
    for (const u of asked) u.put = valueOf(u);
    document.querySelector("[data-tada=review]")?.scrollIntoView({ block: "center", behavior: "smooth" });
    say(`Filled ${filled} field${filled === 1 ? "" : "s"}.${review ? ` ${review} need${review === 1 ? "s" : ""} you (yellow).` : ""} Check everything, then submit.`);
    send({ type: "filledApplication", href: location.href, filled, review });
  }

  // ---------- answers you typed yourself: offered for saving, never saved by itself ----------
  let offered = [], refused = new Set();
  async function collect() {
    if (!asked || busy) return;
    for (const u of asked) if (u.box.dataset.tada === "review" && u.el.isConnected && valueOf(u) && valueOf(u) !== u.put) { u.box.style.outline = ""; delete u.box.dataset.tada; }   // you've answered it
    const items = asked.filter((u) => u.el.isConnected && !refused.has(u.q)).map((u) => ({ q: u.q, a: valueOf(u), was: u.put })).filter((x) => x.a && x.a !== x.was);
    const r = await send({ type: "offerAnswers", items: items.map(({ q, a }) => ({ q, a })) });
    offered = r?.items || []; draw();
  }
  let typing;
  const later = (e) => { if (!e.isTrusted || !asked || host?.contains(e.target)) return; clearTimeout(typing); typing = setTimeout(collect, 900); };
  for (const t of ["input", "change", "click"]) document.addEventListener(t, later, true);
  async function keep(items) { const r = await send({ type: "saveAnswers", items }); offered = []; for (const u of asked || []) if (items.some((i) => i.q === u.q)) u.put = valueOf(u); say(r?.saved ? `Saved ${r.saved} answer${r.saved === 1 ? "" : "s"}. Edit them in tada Settings.` : "Couldn't save."); draw(); if (sent) countdown(); }
  function drop() { for (const o of offered) refused.add(o.q); offered = []; send({ type: "offerAnswers", items: [] }); draw(); if (sent) countdown(); }

  // ---------- the tada box, in a shadow root so the page's styles don't touch it ----------
  let host, root, msg, hidden = false, queue = null, sent = false, left = 0, timer, autoDone = false;
  const inFrame = window.top !== window;
  function say(t) { if (msg) { msg.textContent = t; msg.style.display = "block"; } }
  const FIELD = "input[type=email], input[autocomplete=email], input[name*=email i], input[id*=email i], input[type=tel], input[autocomplete=tel], input[type=file], input[name*=first i][name*=name i], input[autocomplete=given-name]";
  // an application form: a contact or resume field, plus a few other fields around it
  function looksLikeForm() {
    const hits = [...document.querySelectorAll(FIELD)].filter(visible);
    if (!hits.length) return false;
    return document.querySelectorAll("input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea").length >= 3;
  }
  const CSS_TEXT = ".w{pointer-events:auto;font:500 13px/1.4 system-ui,sans-serif;display:flex;flex-direction:column;align-items:flex-end;gap:8px}button{all:unset;cursor:pointer;background:#171717;color:#fafaf8;padding:10px 16px;border-radius:999px;box-shadow:0 6px 20px rgba(0,0,0,.25);display:flex;gap:8px;align-items:center}button:hover{opacity:.92}button:focus-visible{outline:2px solid #22a06b;outline-offset:2px}.m,.p{max-width:300px;background:#fff;color:#171717;padding:10px 12px;border-radius:12px;box-shadow:0 6px 20px rgba(0,0,0,.2)}.m{display:none}.p{width:276px;display:flex;flex-direction:column;gap:8px;max-height:60vh;overflow:auto}.x{background:none;color:#777;padding:2px 6px;box-shadow:none;font-size:12px}.r{display:flex;gap:6px;flex-wrap:wrap}.r button{padding:6px 12px;box-shadow:none;font-size:12.5px}.r .g{background:#ececea;color:#171717}.s{color:#666;font-weight:400;font-size:12.5px}label{display:flex;gap:8px;align-items:flex-start;font-weight:500}label .s{display:block;overflow-wrap:anywhere}input{margin:3px 0 0}";
  const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids); return e; };
  const cut = (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
  let slots;
  function mount(force) {
    if (hidden || !document.body || host?.isConnected) return;
    const form = looksLikeForm();
    // in a queue the box also shows before the form does, but only once per page, not in every frame
    if (!force && !form && !((queue || role) && !inFrame)) return;
    if (!host) {
      host = document.createElement("div");
      host.dataset.tadaFill = "1";
      // inside an embedded form, a fixed button would sit at the bottom of a tall frame, out of sight
      host.style.cssText = inFrame ? "position:sticky;top:12px;z-index:2147483646;display:flex;justify-content:flex-end;padding:8px 12px;pointer-events:none" : "position:fixed;right:18px;bottom:18px;z-index:2147483646";
      root = host.attachShadow({ mode: "closed" });
      slots = { queue: el("div"), keep: el("div"), role: el("div") };
      msg = el("div", { className: "m" });
      const b = el("button", { onclick: () => fill().catch((e) => say(`Couldn't fill: ${e.message}`)) }, el("img", { src: chrome.runtime.getURL("icons/32.png"), width: 18, height: 18, alt: "" }), "Fill with tada");
      slots.fill = b;
      const x = el("button", { className: "x", textContent: "hide", onclick: () => { hidden = true; host.remove(); } });
      root.append(el("style", { textContent: CSS_TEXT }), el("div", { className: "w" }, slots.role, slots.queue, slots.keep, msg, b, x));
    }
    if (inFrame) document.body.prepend(host); else document.body.append(host);
    draw();
  }
  const next = (result) => { clearInterval(timer); send({ type: "queueNext", key: queue.key, result }); };
  // after a confirmation page: the next role, unless you stop it or still have answers to decide on
  function countdown() {
    clearInterval(timer);
    if (offered.length || !queue) { draw(); return; }
    left = 5; timer = setInterval(() => { left--; draw(); if (left <= 0) next(); }, 1000);
    draw();
  }
  // you came here from tada and haven't decided yet: do it here, no need to go back to the list
  let role = null;
  const choose = async (status) => { const r = await send({ type: "decideRole", key: role.key, status }); if (r?.role) { role = r.role; draw(); } };
  function roleCard() {
    const b = (t, cls, status) => el("button", { textContent: t, className: cls, onclick: () => choose(status) }), done = { shortlisted: "Shortlisted", skip: "Hidden from your list" }[role.status];
    return el("div", { className: "p" }, el("div", {}, done || "Interested in this one?", el("div", { className: "s", textContent: cut(`${role.title} · ${role.company}`, 90) })),
      el("div", { className: "r" }, ...(done ? [b("Undo", "g", "clicked")] : [b("Shortlist", "", "shortlisted"), b("Not for me", "g", "skip")])));
  }
  function draw() {
    if (!slots) return;
    slots.fill.style.display = looksLikeForm() && !sent ? "" : "none";
    slots.keep.replaceChildren();
    if (offered.length) {
      const picks = offered.map((o) => { const c = el("input", { type: "checkbox", checked: true }); return [c, o, el("label", {}, c, el("span", {}, cut(o.q.replace(/\s*[*✱]+$/, ""), 90), el("span", { className: "s", textContent: cut(o.a, 80) })))]; });
      slots.keep.append(el("div", { className: "p" }, el("div", { textContent: offered.length === 1 ? "Save this answer for next time?" : `Save these ${offered.length} answers for next time?` }), ...picks.map((x) => x[2]),
        el("div", { className: "r" }, el("button", { textContent: "Save", onclick: () => { const on = picks.filter(([c]) => c.checked).map((x) => x[1]); on.length ? keep(on) : drop(); } }), el("button", { className: "g", textContent: "Don't save", onclick: drop }))));
    }
    slots.role.replaceChildren(...(role && !queue && !inFrame && !asked ? [roleCard()] : []));
    slots.queue.replaceChildren();
    if (!queue) return;
    const btn = (t, cls, f) => el("button", { textContent: t, className: cls, onclick: f }), last = queue.at === queue.of;
    slots.queue.append(el("div", { className: "p" }, el("div", {}, `Applying ${queue.at} of ${queue.of}`, el("div", { className: "s", textContent: cut(`${queue.title} · ${queue.company}`, 90) })),
      sent ? el("div", { className: "s", textContent: offered.length ? "Sent. Decide on the answers below, then tada moves on." : timer && left > 0 ? `Sent and marked as applied. ${last ? "Finishing" : "Next role opens"} in ${left}…` : "Sent and marked as applied." })
        : looksLikeForm() ? "" : el("div", { className: "s", textContent: "Open the application form here. tada fills it when it appears." }),
      el("div", { className: "r" }, ...(sent ? [btn(last ? "Finish" : "Next now", "", () => next()), ...(timer && left > 0 ? [btn("Stay here", "g", () => { clearInterval(timer); timer = null; draw(); })] : [])]
        : [btn(last ? "I applied, finish" : "I applied, next", "", () => next("applied")), btn("Skip", "g", () => next("skipped")), btn("Stop queue", "g", () => { send({ type: "queueStop" }); queue = null; draw(); })]))));
  }
  chrome.runtime.onMessage.addListener((m) => { if (m?.type === "roleDecided" && !inFrame) { role = m.role; hidden = false; mount(true); draw(); } });
  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (m?.type !== "queueApplied" || !queue || m.key !== queue.key || (inFrame && !host?.isConnected)) return;
    sent = true; hidden = false; mount(true); msg.style.display = "none";
    // a form still on screen may mean this wasn't the end: don't leave by itself
    if (looksLikeForm()) draw(); else send({ type: "offeredAnswers" }).then((r) => { offered = r?.items || []; countdown(); });
    reply({ ok: true });
  });
  // in a queue, fill once by itself when the form has settled
  async function auto() {
    if (!queue || autoDone || sent || !looksLikeForm()) return;
    autoDone = true;
    let n = -1;
    for (let i = 0; i < 6; i++) { const k = document.querySelectorAll("input, select, textarea").length; if (k === n) break; n = k; await sleep(500); }
    mount(); draw();
    await fill().catch((e) => say(`Couldn't fill: ${e.message}`));
  }
  // keep watching: on many sites the form only appears after "Apply", or the page swaps views without reloading
  let waiting = false;
  const check = () => { waiting = false; if (!alive()) { obs.disconnect(); return; } mount(); auto(); };
  const obs = new MutationObserver(() => { if (!waiting && !hidden && (!host?.isConnected || (queue && !autoDone))) { waiting = true; setTimeout(check, 400); } });
  obs.observe(document.documentElement, { childList: true, subtree: true });
  mount();
  const joined = send({ type: "queueInfo" }).then((r) => { queue = r?.queue || null; if (queue) { mount(); draw(); auto(); } });
  if (!inFrame) joined.then(async () => { if (queue) return; const r = (await send({ type: "pageRole" }))?.role; if (r && ["new", "clicked"].includes(r.status)) { role = r; mount(); draw(); } });
  globalThis.__tadaPage = { fill: async () => { hidden = false; await joined; autoDone = true; mount(true); return fill(); }, mount };
})();
