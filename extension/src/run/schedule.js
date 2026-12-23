// Wall-clock times in a named time zone -> epoch ms, without a date library.
function offsetMs(tz, ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000;
}
function localDate(tz, ms) {
  const o = offsetMs(tz, ms);
  const d = new Date(ms + o);
  return [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()];
}
function zoned(tz, y, mo, d, hh, mm) {
  const guess = Date.UTC(y, mo, d, hh, mm);
  let t = guess - offsetMs(tz, guess);
  t = guess - offsetMs(tz, t);
  return t;
}
const parse = (s) => s.split(":").map(Number);

export function nextRunTimes(times, tz, nowMs) {
  const [y, mo, d] = localDate(tz, nowMs);
  return times.map((s) => {
    const [hh, mm] = parse(s);
    let t = zoned(tz, y, mo, d, hh, mm);
    if (t <= nowMs) t = zoned(tz, y, mo, d + 1, hh, mm);
    return t;
  });
}

export function lastSlot(times, tz, nowMs) {
  const [y, mo, d] = localDate(tz, nowMs);
  const cands = times.flatMap((s) => { const [hh, mm] = parse(s); return [zoned(tz, y, mo, d, hh, mm), zoned(tz, y, mo, d - 1, hh, mm)]; });
  return Math.max(...cands.filter((t) => t <= nowMs));
}

export function missedRun(lastRunStartMs, times, tz, nowMs) {
  if (lastRunStartMs == null || !times.length) return false;
  return lastRunStartMs < lastSlot(times, tz, nowMs);
}
