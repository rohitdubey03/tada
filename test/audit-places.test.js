// Place names as live job boards write them, that tada misread or didn't know before 0.16.0.
import { test } from "node:test";
import assert from "node:assert/strict";
import { countriesIn, countryIn, placeOk, elsewhere, isLocal, mainCountry } from "../extension/src/core/places.js";
const US = ["United States"];

test("US states and cities are the US, however they're written", () => {
  for (const t of ["Remote - AZ; Remote - CA", "Texas Remote", "Remote - DC", "Remote - SF Bay Area", "Remote - Texas", "Palo Alto", "FL - Jacksonville; UT - Cottonwood Heights", "Washington, D.C.", "NYC, SF", "Remote - Washington", "Remote - VA Metro; Remote - WV Metro", "Raleigh Office", "Atlanta, Georgia", "Remote - Georgia", "Remote-California Remote - Arizona", "Vancouver, WA", "New Mexico", "Dublin, OH", "Paris, Texas"]) assert.deepEqual(countriesIn(t), US, t);
  assert.equal(elsewhere("Texas Remote", ["Remote worldwide", "Germany"]), true);
  assert.equal(placeOk("Remote - AZ; Remote - CA", true, ["Remote worldwide"]), false);
  assert.equal(placeOk("NAMER", true, ["Remote worldwide", "Remote Europe"]), false); assert.equal(placeOk("Remote, AMER", true, ["Remote India"]), false);
});
test("a country's name inside another place's name", () => {
  assert.deepEqual(countriesIn("Belfast, Northern Ireland, United Kingdom"), ["United Kingdom"]); assert.deepEqual(countriesIn("Remote, Latin America"), []); assert.deepEqual(countriesIn("Sydney, New South Wales, Australia"), ["Australia"]);
  assert.deepEqual(countriesIn("Tbilisi, Georgia"), ["Georgia"]); assert.equal(placeOk("Remote (Latin America)", true, ["Remote United States"]), false);
});
test("accents, local spellings, short codes and more countries", () => {
  for (const [t, c] of [["München", "Germany"], ["Köln Düsseldorf", "Germany"], ["Zürich, CH", "Switzerland"], ["Málaga", "Spain"], ["Escazu, CRI", "Costa Rica"], ["Zagreb, HRV", "Croatia"], ["Sofia", "Bulgaria"], ["Mohali, IND", "India"], ["Remote - Ontario", "Canada"], ["ES - Remote", "Spain"], ["PHL - Remote", "Philippines"], ["Leeds", "United Kingdom"], ["Glasgow", "United Kingdom"], ["Bordeaux", "France"], ["Reykjavík", "Iceland"], ["Sao Paolo", "Brazil"], ["Nürnberg", "Germany"], ["Košice, Slovakia", "Slovakia"]]) assert.deepEqual(countriesIn(t), [c], t);
  assert.equal(placeOk("Leeds", false, ["United Kingdom"]), true); assert.equal(isLocal("lucknow", { country: "India" }), true);
});
test("worldwide wording", () => { for (const t of ["Home based - Worldwide", "Remote Globally", "Any Location", "All locations", "Distributed"]) assert.equal(placeOk(t, true, ["Remote India"]), true, t); });
test("a role in several countries is judged by one you asked for", () => {
  assert.equal(mainCountry("London San Francisco New York", ["Germany", "United Kingdom"]), "United Kingdom"); assert.equal(mainCountry("Paris; Berlin", ["Germany"]), "Germany"); assert.equal(mainCountry("Paris", ["Germany"]), "France");
  assert.equal(countryIn("Remote"), null);
});
test("all locations of one country isn't worldwide", () => {
  for (const t of ["Remote - US: All locations", "Any location, Germany"]) assert.equal(placeOk(t, true, ["Remote worldwide", "Remote India"]), false, t); assert.equal(placeOk("Remote - US: All locations", true, ["Remote United States"]), true);
  assert.equal(placeOk("Remote, Germany or worldwide", true, ["Remote India"]), true); assert.deepEqual(countriesIn("Remote (Winterthur)"), ["Switzerland"]);
});
