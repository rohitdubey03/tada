// Filters the list on the home page. The choices live in the address, so a filtered list can be shared.
const bar = document.querySelector("#filters"), rows = [...document.querySelectorAll("#all li")], count = document.querySelector("#count"), none = document.querySelector("#none");
const f = Object.fromEntries([...bar.querySelectorAll("[name]")].map((el) => [el.name, el]));
const DAY = 864e5;
const ok = (li, skip) => {
  const d = li.dataset, v = (k) => (k === skip ? "" : f[k].value.trim());
  return (!v("country") || d.country === v("country")) && (!v("type") || d.type === v("type")) && (!v("sponsor") || d.sponsor === v("sponsor"))
    && (!v("pay") || d.pay === "yes") && (!v("days") || (d.posted && Date.now() - Date.parse(d.posted) <= (Number(v("days")) + 1) * DAY))
    && v("q").toLowerCase().split(/\s+/).every((w) => li.text.includes(w));
};
for (const li of rows) li.text = li.textContent.toLowerCase();
function apply() {
  let n = 0;
  for (const li of rows) { const show = ok(li); li.hidden = !show; n += show; }
  // each menu counts what you'd get, given the other filters
  for (const k of ["country", "type", "sponsor"]) for (const o of f[k].options) if (o.value) {
    const c = rows.filter((li) => li.dataset[k] === o.value && ok(li, k)).length;
    o.textContent = `${o.dataset.label} (${c})`; o.disabled = !c && !o.selected;
  }
  count.textContent = `${n} of ${rows.length} roles`; none.hidden = n > 0; document.querySelector("#all").hidden = !n;
  const q = new URLSearchParams(Object.entries(f).map(([k, el]) => [k, el.value.trim()]).filter(([, v]) => v)).toString();
  bar.querySelector("button").hidden = !q;
  history.replaceState(null, "", location.pathname + (q ? `?${q}` : ""));
}
for (const [k, v] of new URLSearchParams(location.search)) if (f[k]) { f[k].value = v; if (f[k].selectedIndex === -1) f[k].value = ""; }
bar.addEventListener("input", apply);
bar.addEventListener("submit", (e) => e.preventDefault());
bar.querySelector("button").addEventListener("click", () => { for (const el of Object.values(f)) el.value = ""; apply(); });
bar.hidden = false; apply();
