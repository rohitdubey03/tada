import { test } from "node:test";
import assert from "node:assert/strict";
import { openTracker } from "../extension/ui/opens.js";
const me = { id: 1, windowId: 10 }, tab = (o) => ({ id: 2, windowId: 10, openerTabId: 1, active: false, ...o });
const after = (how, t, key = "k") => { const x = openTracker(); x.press(key, how); return x.created(t, me); };

test("right-click then open in a new tab or window counts, once", () => {
  assert.equal(after("menu", tab()), "k");
  assert.equal(after("menu", tab({ windowId: 11, active: true })), "k");
  assert.equal(after("menu", tab({ windowId: 11, active: true, openerTabId: undefined })), "k");
  const x = openTracker(); x.press("k", "menu"); x.created(tab(), me); assert.equal(x.created(tab(), me), null);
});
test("closing the menu and opening something else doesn't count", () => {
  assert.equal(after("menu", tab({ active: true })), null, "Ctrl+T or +");
  assert.equal(after("menu", tab({ openerTabId: 7 })), null, "another page's tab");
  assert.equal(after("menu", tab(), null), null, "not a role link");
  const x = openTracker(); x.press("k", "menu"); x.clear(); assert.equal(x.created(tab(), me), null);
});
test("middle-click and Ctrl+Shift+click count", () => { assert.equal(after("click", tab()), "k"); assert.equal(after("click", tab({ active: true })), "k"); });
