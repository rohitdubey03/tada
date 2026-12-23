// Notices when a role's link is opened by right-click, middle-click or Ctrl/Shift-click. The page gets no
// event for "Open link in new tab", so remember the link you pressed and watch for the tab it opens.
// Links carry data-open="<role key>".
export function openTracker() {
  let p = null;
  return {
    press(key, how) { p = key ? { key, how } : null; },
    clear() { p = null; },
    // tab: from chrome.tabs.onCreated; me: this page's own tab
    created(tab, me) {
      if (!p) return null;
      const mine = tab.openerTabId === me.id, elsewhere = tab.windowId !== me.windowId;
      // from the menu, a tab opens in the background or in a new window. A tab in front is Ctrl+T or "+", not the role.
      const hit = p.how === "click" ? mine || (elsewhere && tab.openerTabId == null) : (mine && !tab.active) || (elsewhere && (mine || tab.openerTabId == null));
      if (!hit) return null;
      const { key } = p; p = null;
      return key;
    },
  };
}

export async function watchOpens(onOpen) {
  const me = await chrome.tabs.getCurrent();
  if (!me) return;
  const t = openTracker(), keyOf = (e) => e.target.closest?.("a[data-open]")?.dataset.open;
  addEventListener("pointerdown", (e) => t.press(e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey ? keyOf(e) : null, "click"), true);
  addEventListener("contextmenu", (e) => t.press(keyOf(e), "menu"), true);
  addEventListener("keydown", (e) => { if (!["Shift", "ContextMenu"].includes(e.key)) t.clear(); }, true);
  chrome.tabs.onCreated.addListener(async (tab) => {
    const now = await chrome.tabs.getCurrent().catch(() => null) || me, key = t.created(tab, now);
    if (key) onOpen(key, tab.id);
  });
}
