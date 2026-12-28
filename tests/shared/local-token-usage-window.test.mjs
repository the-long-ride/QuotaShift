import assert from "node:assert/strict";
import test from "node:test";
import {
  chartWindow,
  formatUsageInterval,
  formatUsageTimestamp,
} from "../../.test-build/common/usage/local-token-usage.js";

const utc = (day, hour = 0) => Date.UTC(2026, 11, day, hour);

test("an hourly viewport displays its two outside edges, never the last bucket start", () => {
  assert.deepEqual(formatUsageInterval(utc(27, 8), utc(27, 21), "hour", "utc"), {
    compact: "27 Dec · 08:00–22:00",
    full: "2026-12-27 08:00 – 2026-12-27 22:00 UTC",
  });
  assert.equal(
    formatUsageInterval(utc(27, 23), utc(28, 1), "hour", "utc").compact,
    "27 Dec 23:00 → 28 Dec 02:00",
  );
  assert.equal(
    formatUsageInterval(utc(31, 23), utc(31, 23), "hour", "utc").compact,
    "31 Dec 2026 23:00 → 1 Jan 2027 00:00",
  );
});

test("calendar windows show inclusive dates and keep their full bounds available", () => {
  const span = (a, b, period) => formatUsageInterval(a, b, period, "utc");
  assert.equal(span(utc(27), utc(27), "day").compact, "27 Dec");
  assert.deepEqual(span(utc(21), utc(21), "week"), {
    compact: "21–27 Dec",
    full: "2026-12-21 – 2026-12-27 UTC",
  });
  assert.equal(span(utc(3), utc(17), "day").compact, "3–17 Dec");
  assert.equal(span(utc(0), utc(1), "day").compact, "30 Nov – 1 Dec");
  assert.equal(span(utc(28), utc(28), "week").compact, "28 Dec 2026 – 3 Jan 2027");
  assert.deepEqual(span(Date.UTC(2028, 1, 1), Date.UTC(2028, 1, 1), "month"), {
    compact: "Feb 2028",
    full: "2028-02-01 – 2028-02-29 UTC",
  });
  assert.equal(span(Date.UTC(2026, 8, 1), utc(1), "month").compact, "Sep – Dec 2026");
  assert.equal(span(utc(1), utc(32), "month").compact, "Dec 2026 – Jan 2027");
  assert.equal(span(Date.UTC(2026, 0, 1), Date.UTC(2026, 0, 1), "year").compact, "2026");
  assert.equal(span(Date.UTC(2025, 0, 1), Date.UTC(2026, 0, 1), "year").compact, "2025–2026");
});

test("local labels retain fractional minutes and distinguish repeated DST boundaries", (t) => {
  const original = process.env.TZ;
  t.after(() => {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  });
  process.env.TZ = "Asia/Kathmandu";
  assert.deepEqual(formatUsageTimestamp(utc(27, 20), "local"), {
    compact: "28 Dec · 01:45",
    full: "2026-12-28 01:45 Local (UTC+05:45)",
  });
  assert.equal(
    formatUsageInterval(utc(27, 17), utc(27, 18), "hour", "local").compact,
    "27 Dec 22:45 → 28 Dec 00:45",
  );
  process.env.TZ = "America/New_York";
  const repeatedHour = Date.UTC(2026, 10, 1, 5);
  assert.deepEqual(formatUsageInterval(repeatedHour, repeatedHour, "hour", "local"), {
    compact: "1 Nov · 01:00 (-04:00)–01:00 (-05:00)",
    full: "2026-11-01 01:00 (UTC-04:00) – 2026-11-01 01:00 (UTC-05:00) Local",
  });
  assert.equal(
    formatUsageInterval(Date.UTC(2026, 2, 8, 6), Date.UTC(2026, 2, 8, 6), "hour", "local").compact,
    "8 Mar · 01:00 (-05:00)–03:00 (-04:00)",
  );
  assert.deepEqual(formatUsageTimestamp(utc(27, 8), "utc"), {
    compact: "27 Dec · 08:00",
    full: "2026-12-27 08:00 UTC",
  });
});

test("chart bounds include partial edge buckets and exclude exact right-hand boundaries", () => {
  assert.deepEqual(chartWindow(100, 100, 300, 10, 30), { from: 10, to: 39 });
  assert.deepEqual(chartWindow(100, 102, 300, 10, 30), { from: 10, to: 40 });
  assert.deepEqual(chartWindow(100, 0, 100, 100 / 29, 29), { from: 0, to: 28 });
  assert.deepEqual(chartWindow(2, 999, 300, 10, 30), { from: 1, to: 1 });
  assert.deepEqual(chartWindow(100, -3, 300, 10, 30), { from: 0, to: 29 });
  assert.deepEqual(chartWindow(0, 0, 0, 0, 1), { from: 0, to: 0 });
  assert.deepEqual(chartWindow(14, 0, 0, 0, 30), { from: 0, to: 13 });
});
