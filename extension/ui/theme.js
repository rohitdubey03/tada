// Light, Dark or Auto (follows Chrome). Loaded in <head> so the page paints in the right theme.
(() => {
  const apply = (v) => {
    const r = document.documentElement;
    if (v === "light" || v === "dark") r.dataset.theme = v; else delete r.dataset.theme;
    try { localStorage.setItem("jf.theme", v || "auto"); } catch {}
    document.dispatchEvent(new CustomEvent("jf-theme", { detail: v || "auto" }));
  };
  let cached = "auto";
  try { cached = localStorage.getItem("jf.theme") || "auto"; } catch {}
  apply(cached);
  chrome.storage.local.get("theme").then((r) => apply(r.theme || "auto")).catch(() => {});
  chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch.theme) apply(ch.theme.newValue || "auto"); });
  globalThis.jfTheme = {
    shown: () => document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"),
    set: (v) => { apply(v); chrome.storage.local.set({ theme: v }); },
  };
})();
