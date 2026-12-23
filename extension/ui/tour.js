// A hands-on tour of the dashboard: each step points at the real thing and moves on when you use it.
import { h } from "./common.js";

// steps: [{ target: () => Element|null, title, text, done?: () => boolean, enter?: () => void }]
export function startTour(steps, onEnd) {
  document.querySelector(".tour-card")?.remove(); document.querySelector(".tour-spot")?.remove();
  let i = -1, seen = false;
  const spot = h("div.tour-spot"), card = h("div.tour-card", { role: "dialog", "aria-live": "polite" });
  document.body.append(spot, card);
  const end = (finished) => { clearInterval(timer); removeEventListener("keydown", key, true); spot.remove(); card.remove(); onEnd?.(finished); };
  const key = (e) => { if (e.key === "Escape") { e.stopPropagation(); end(false); } };
  addEventListener("keydown", key, true);
  const go = (n) => {
    i = n; seen = false;
    if (i >= steps.length) return end(true);
    const s = steps[i];
    s.enter?.();
    card.replaceChildren(h("div.row", h("span.sub.grow", `${i + 1} of ${steps.length}`), h("button.sub", { onclick: () => end(false) }, "Skip tour")),
      h("div.h-sec", s.title), h("p", s.text),
      h("div.row", s.done ? h("span.sub.grow", "Try it, or") : h("span.grow"), h("button.rec", { onclick: () => go(i + 1) }, i === steps.length - 1 ? "Done" : "Next")));
    place();
  };
  function place() {
    const s = steps[i]; if (!s) return;
    if (s.done?.()) { go(i + 1); return; }
    const t = s.target?.();
    if (!t) { spot.style.opacity = 0; card.style.cssText = "left:50%;top:50%;transform:translate(-50%,-50%)"; return; }
    if (!seen) { seen = true; t.scrollIntoView({ block: "center" }); }
    const r = t.getBoundingClientRect(), pad = 6, W = card.offsetWidth, H = card.offsetHeight;
    spot.style.cssText = `opacity:1;left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px`;
    const below = r.bottom + pad + 12 + H < innerHeight, top = below ? r.bottom + pad + 12 : Math.max(12, r.top - pad - 12 - H);
    card.style.cssText = `left:${Math.min(innerWidth - W - 12, Math.max(12, r.left + r.width / 2 - W / 2))}px;top:${Math.min(top, innerHeight - H - 12)}px`;
  }
  const timer = setInterval(place, 120);
  go(0);
}
