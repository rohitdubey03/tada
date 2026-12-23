import { test } from "node:test";
import assert from "node:assert/strict";
import { countryIn } from "../extension/src/core/places.js";
test("towns that share a name with a UK city", () => {
  for (const [l, c] of [["Cambridge, MA", "United States"], ["London, Ontario", "Canada"], ["London, ON", "Canada"], ["Dublin, Ohio", "United States"], ["US-CA-Dublin", "United States"], ["Bangalore, IN", "India"], ["Toronto, CA", "Canada"], ["London, or remote", "United Kingdom"], ["Munich, DE", "Germany"], ["Cambridge, UK", "United Kingdom"], ["London", "United Kingdom"], ["London, England, United Kingdom", "United Kingdom"], ["Berlin, DE", "Germany"], ["Amsterdam, NL", "Netherlands"]]) assert.equal(countryIn(l), c, l);
});
