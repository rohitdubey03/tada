import { openDb } from "../src/store/db.js";
export const db = openDb();
export const send = (msg) => chrome.runtime.sendMessage(msg).then((r) => { if (r?.error) throw new Error(r.error); return r; });

// Builds elements without ever parsing HTML: h("div.cls", {attr}, child, "text")
export function h(tag, attrs, ...kids) {
  const [name, ...cls] = tag.split(".");
  const e = document.createElement(name || "div");
  if (cls.length) e.className = cls.join(" ");
  if (attrs != null && (typeof attrs !== "object" || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "value") e.value = v;
    else if (k === "checked") e.checked = !!v;
    else if (k === "class") e.className += (e.className ? " " : "") + v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false && c !== "") e.append(c instanceof Node ? c : String(c));
  return e;
}

const PATHS = {
  gear: ["M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915", "c12 12 3"],
  sun: ["c12 12 4", "M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"],
  moon: ["M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"],
  play: ["M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"],
  arrow: ["M5 12h14", "m12 5 7 7-7 7"],
  ext: ["M15 3h6v6", "M10 14 21 3", "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"],
  down: ["M12 15V3", "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "m7 10 5 5 5-5"],
  up: ["M12 3v12", "m17 8-5-5-5 5", "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"],
  x: ["M18 6 6 18", "m6 6 12 12"],
  check: ["M20 6 9 17l-5-5"],
  plus: ["M5 12h14", "M12 5v14"],
  chev: ["m9 18 6-6-6-6"],
  search: ["c11 11 8", "m21 21-4.3-4.3"],
  sheet: ["M3 3h18v18H3z", "M3 9h18M3 15h18M9 3v18"],
  history: ["M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8", "M3 3v5h5", "M12 7v5l4 2"],
  refresh: ["M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8", "M21 3v5h-5", "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16", "M8 16H3v5"],
  trash: ["M3 6h18", "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6", "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"],
  copy: ["M8 8h14v14H8z", "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"],
  pause: ["M6 4h4v16H6zM14 4h4v16h-4z"],
  grid: ["M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z"],
  star: ["M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"],
  mark: ["m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"],
  undo: ["M9 14 4 9l5-5", "M4 9h10.5a5.5 5.5 0 0 1 0 11H11"],
  bell: ["M10.268 21a2 2 0 0 0 3.464 0", "M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"],
};
export function icon(name, size) {
  const NS = "http://www.w3.org/2000/svg";
  const s = document.createElementNS(NS, "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  if (size) { s.style.width = s.style.height = `${size}px`; }
  for (const d of PATHS[name] || []) {
    let el;
    if (d.startsWith("c")) { const [cx, cy, r] = d.slice(1).split(" "); el = document.createElementNS(NS, "circle"); el.setAttribute("cx", cx); el.setAttribute("cy", cy); el.setAttribute("r", r); }
    else { el = document.createElementNS(NS, "path"); el.setAttribute("d", d); }
    s.append(el);
  }
  return s;
}

export function themeButton() {
  const b = h("button.icon-btn", { title: "Switch theme", "aria-label": "Switch theme" });
  const paint = () => b.replaceChildren(icon(globalThis.jfTheme.shown() === "light" ? "sun" : "moon"));
  b.onclick = () => { jfTheme.set(jfTheme.shown() === "light" ? "dark" : "light"); paint(); };
  document.addEventListener("jf-theme", paint);
  paint();
  return b;
}

export function seg(options, value, onpick, cls = "") {
  const el = h("div.seg" + cls, { role: "radiogroup" });
  for (const [v, label] of options) {
    el.append(h("button" + (v === value ? ".on" : ""), { role: "radio", "aria-checked": String(v === value), type: "button",
      onclick: () => { el.querySelectorAll("button").forEach((b) => { b.classList.remove("on"); b.setAttribute("aria-checked", "false"); }); const me = [...el.children][options.findIndex((o) => o[0] === v)]; me.classList.add("on"); me.setAttribute("aria-checked", "true"); el.value = v; onpick?.(v); } }, label));
  }
  el.value = value;
  return el;
}

// A horizontal strip that scrolls: arrows appear only on the side with more to see, the edges fade,
// the mouse wheel scrolls sideways, and the selected item is kept in view.
export function hscroll(inner) {
  const btn = (dir) => h("button.hs-btn.hs-" + dir, { type: "button", "aria-label": dir === "l" ? "Scroll left" : "Scroll right", tabindex: -1,
    onclick: () => inner.scrollBy({ left: (dir === "l" ? -1 : 1) * inner.clientWidth * 0.7, behavior: "smooth" }) }, icon("chev", 14));
  const L = btn("l"), R = btn("r");
  const wrap = h("div.hs", L, inner, R);
  const update = () => {
    const max = inner.scrollWidth - inner.clientWidth;
    wrap.classList.toggle("at-start", inner.scrollLeft <= 2);
    wrap.classList.toggle("at-end", inner.scrollLeft >= max - 2);
  };
  inner.addEventListener("scroll", update, { passive: true });
  inner.addEventListener("wheel", (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && inner.scrollWidth > inner.clientWidth) { e.preventDefault(); inner.scrollLeft += e.deltaY; } }, { passive: false });
  inner.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) b.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" }); });
  new ResizeObserver(update).observe(inner);
  requestAnimationFrame(() => { inner.querySelector(".on")?.scrollIntoView({ block: "nearest", inline: "center" }); update(); });
  return wrap;
}

export function toggle(checked, onchange, label) {
  const input = h("input", { type: "checkbox", checked, "aria-label": label || null, onchange: (e) => onchange?.(e.target.checked) });
  const w = h("label.switch", input, h("span"));
  w.input = input;
  return w;
}

export const STATUS_TONE = { new: "", clicked: "faint", shortlisted: "amber", applied: "mint", assessment: "mint", interview: "mint", offer: "mint", rejected: "ember", archived: "faint", skip: "faint" };
export const scoreTone = (s) => (s >= 7 ? "mint" : s >= 4 ? "amber" : "faint");

export const ago = (iso) => {
  if (!iso) return "never";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return "just now"; if (m < 60) return `${m} min ago`;
  const hrs = Math.round(m / 60); if (hrs < 36) return `${hrs} h ago`;
  return `${Math.round(hrs / 24)} days ago`;
};
export function toast(msg, bad, action) {
  document.querySelector(".toast")?.remove();
  const t = h("div.toast" + (bad ? ".bad" : ""), { role: "status" }, msg, action ? h("button", { onclick: () => { t.remove(); action.run(); } }, action.label) : "");
  document.body.append(t); setTimeout(() => t.remove(), action ? 7000 : 3800);
}
export const link = (href, text) => h("a.link", { href, target: "_blank", rel: "noopener noreferrer" }, text);
export const SOURCE_LABEL = { linkedin: "LinkedIn", boards: "Company boards", workable: "Workable", remoterocketship: "Remote Rocketship", greenhouse: "Greenhouse", ashby: "Ashby", lever: "Lever",
  remotive: "Remotive", himalayas: "Himalayas", remoteok: "Remote OK", jobicy: "Jobicy", arbeitnow: "Arbeitnow", weworkremotely: "We Work Remotely", workingnomads: "Working Nomads", hnhiring: "Hacker News: Who is hiring", relocateme: "Relocate.me" };
export const MODE_LABEL = { visa_or_relocation: "Visa / relocation", remote_eligible: "Remote, open to you", remote_region: "Remote, region only", local: "In your country", unclear: "Work mode unclear" };
export const SPONS_LABEL = { confirmed: "Visa or relocation help", refused: "Sponsorship refused", not_mentioned: "Sponsorship not mentioned" };
