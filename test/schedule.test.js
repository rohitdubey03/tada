import { test } from "node:test";
import assert from "node:assert/strict";
import { nextRunTimes, missedRun } from "../extension/src/run/schedule.js";

const T = (s) => Date.parse(s);
test("before 12:00 IST: today 12:00 and today 20:00", () => {
  assert.deepEqual(nextRunTimes(["12:00", "20:00"], "Asia/Kolkata", T("2026-12-22T05:30:00Z")).map((x) => new Date(x).toISOString()),
    ["2026-12-22T06:30:00.000Z", "2026-12-22T14:30:00.000Z"]);
});
test("after 21:00 IST: tomorrow for both", () => {
  assert.deepEqual(nextRunTimes(["12:00", "20:00"], "Asia/Kolkata", T("2026-12-22T15:30:00Z")).map((x) => new Date(x).toISOString()),
    ["2026-12-23T06:30:00.000Z", "2026-12-23T14:30:00.000Z"]);
});
test("works in a DST zone", () => {
  assert.equal(new Date(nextRunTimes(["09:00"], "Europe/Berlin", T("2026-07-01T00:00:00Z"))[0]).toISOString(), "2026-07-01T07:00:00.000Z");
});
test("missedRun: last run before most recent slot", () => {
  const now = T("2026-12-22T15:30:00Z"); // 21:00 IST
  assert.equal(missedRun(T("2026-12-22T06:31:00Z"), ["12:00", "20:00"], "Asia/Kolkata", now), true);
  assert.equal(missedRun(T("2026-12-22T14:31:00Z"), ["12:00", "20:00"], "Asia/Kolkata", now), false);
  assert.equal(missedRun(null, ["12:00", "20:00"], "Asia/Kolkata", now), false);
});
