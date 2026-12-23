// tada, drawn inline so it can blink, wiggle while searching and pop when roles land.
// The cone keeps its own colours; the burst lines follow the theme.
const SVG = `<svg viewBox="24 20 56 56" aria-hidden="true"><defs><clipPath id="tada-mouth"><ellipse cx="53.1" cy="44.8" rx="14.2" ry="5.2" transform="rotate(36.2 53.1 44.8)"/></clipPath></defs>
<g class="pop"><g class="burst"><path d="M60.6 27.4 58.4 34.6"/><path d="M70.4 33 63.8 38.6"/><path d="M73 43.2 66.8 43.8"/></g>
<g class="cone"><path class="shell" d="M41.6 36.4 L64.6 53.2 L34 66.6 Q30.2 68 30.9 63.9 Z"/>
<ellipse class="mouth" cx="53.1" cy="44.8" rx="14.2" ry="5.2" transform="rotate(36.2 53.1 44.8)"/>
<ellipse class="glow" cx="57" cy="49" rx="11" ry="5" transform="rotate(36.2 57 49)" clip-path="url(#tada-mouth)"/>
<ellipse class="rim" cx="53.1" cy="44.8" rx="14.2" ry="5.2" transform="rotate(36.2 53.1 44.8)"/>
<g class="eyes"><g class="lids"><circle class="white" cx="42.4" cy="54.6" r="4.1"/><circle class="white" cx="50.2" cy="52.6" r="4.3"/>
<ellipse class="pupil" cx="43.4" cy="54.2" rx="1.6" ry="2.3"/><ellipse class="pupil" cx="51.4" cy="52.1" rx="1.6" ry="2.3"/></g></g></g></g></svg>`;

export function mascot(mood = "idle", size = 28) {
  const el = document.createElement("span");
  el.className = "tada";
  el.style.width = el.style.height = `${size}px`;
  const t = document.createElement("template");
  t.innerHTML = SVG; // constant markup, no page data
  el.append(t.content);
  el.dataset.mood = mood;
  let base = mood, timer = 0;
  el.mood = (m, ms) => {
    if (!ms) { base = m; if (timer) return; el.dataset.mood = m; return; }
    clearTimeout(timer); el.dataset.mood = m;
    timer = setTimeout(() => { timer = 0; el.dataset.mood = base; }, ms);
  };
  return el;
}
