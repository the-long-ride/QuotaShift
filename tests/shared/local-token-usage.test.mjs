import test from "node:test";
import assert from "node:assert/strict";
import {
  bucketDetails,
  automaticPeriod,
  bucketStart,
  nextBucket,
  formatBucket,
  zoneLabel,
  chartOffset,
  chartMaximum,
  filterUsage,
  formatBucketRange,
  groupUsage,
  fillTimeline,
  reconcileUsageFilters,
  summarizeUsage,
  totalTokens,
} from "../../.test-build/common/usage/local-token-usage.js";

const row = {
  hourMs: Date.UTC(2026, 0, 5, 9),
  agent: "codex",
  model: "gpt-test",
  effort: "high",
  cache: "hit",
  input: 100,
  output: 20,
  cachedRead: 40,
  cacheWrite: 0,
  knownInput: 100,
  requests: 1,
};

test("cached input is not counted again and cache rate uses known input", () => {
  const unknown = { ...row, cache: "unknown", cachedRead: 0, knownInput: 0 };
  const summary = summarizeUsage([row, unknown]);
  assert.equal(summary.total, 240);
  assert.equal(summary.cachedRead, 40);
  assert.equal(summary.cacheHitRate, 0.4);
  assert.equal(totalTokens(summary.peaks[0].peak), 240);
});

test("all filters are applied and unknown cache does not match miss", () => {
  const filters = {
    agent: "codex",
    model: "gpt-test",
    effort: "high",
    cache: "hit",
    range: "24h",
  };
  const result = filterUsage([
    row,
    { ...row, agent: "claude" },
    { ...row, effort: "low" },
    { ...row, cache: "unknown" },
    { ...row, hourMs: row.hourMs - 86400000 },
  ], filters, row.hourMs + 3600000);
  assert.deepEqual(result, [row]);
});

test("UTC weekly/monthly buckets and missing hours", () => {
  assert.equal(groupUsage([row], "week")[0].start, Date.UTC(2026, 0, 5));
  assert.equal(groupUsage([row], "month")[0].start, Date.UTC(2026, 0, 1));
  const groups = groupUsage([row, { ...row, hourMs: row.hourMs + 7200000 }], "hour");
  const timeline = fillTimeline(groups, "hour");
  assert.equal(timeline.length, 3);
  assert.equal(totalTokens(timeline[1]), 0);
});


test("refresh retains available filters and clears only unavailable selections", () => {
  const filters = {
    agent: "codex",
    model: "gpt-test",
    effort: "high",
    cache: "hit",
    range: "24h",
  };
  const report = { sources: [{ agent: "codex", warning: null }], buckets: [row] };
  assert.deepEqual(reconcileUsageFilters(filters, report), filters);
  assert.deepEqual(reconcileUsageFilters(filters, { ...report, buckets: [] }), {
    ...filters, model: "all", effort: "all",
  });
  assert.deepEqual(reconcileUsageFilters(filters, { sources: [], buckets: [] }), {
    ...filters, agent: "all", model: "all", effort: "all",
  });
  assert.deepEqual(reconcileUsageFilters({ ...filters, agent: "all", model: "all", effort: "all" }, report), {
    ...filters, agent: "all", model: "all", effort: "all",
  });
});


test("peak ranges use inclusive calendar end dates and explicit UTC hourly bounds", () => {
  assert.equal(formatBucketRange(Date.UTC(2026, 10, 30), "week"), "2026-11-30 – 2026-12-06 UTC");
  assert.equal(formatBucketRange(Date.UTC(2028, 1, 1), "month"), "2028-02-01 – 2028-02-29 UTC");
  assert.equal(formatBucketRange(Date.UTC(2026, 0, 1), "year"), "2026-01-01 – 2026-12-31 UTC");
  assert.equal(formatBucketRange(Date.UTC(2026, 0, 5), "day"), "2026-01-05 UTC");
  assert.equal(formatBucketRange(Date.UTC(2026, 0, 5, 23), "hour"), "2026-01-05 23:00 – 2026-01-06 00:00 UTC");
});

test("column detail totals match the selected interval without mixing dimensions", () => {
  const rows = [
    row,
    { ...row, output: 30 },
    { ...row, model: "other", cache: "unknown", knownInput: 0, cachedRead: 0 },
    { ...row, hourMs: row.hourMs + 3600000 },
    { ...row, hourMs: row.hourMs - 3600000 },
  ];
  const detail = bucketDetails(rows, row.hourMs, "hour");
  assert.equal(totalTokens(detail.totals), 370);
  assert.equal(detail.totals.requests, 3);
  assert.equal(detail.totals.cachedRead, 80);
  assert.equal(detail.totals.knownInput, 200);
  assert.equal(detail.breakdown.length, 2);
  assert.equal(totalTokens(detail.breakdown[0]), 250);
  assert.deepEqual(bucketDetails([], row.hourMs, "hour").breakdown, []);
});

test("prepending older history keeps the historical viewport anchored by date", () => {
  const start = row.hourMs;
  const timeline = fillTimeline(groupUsage([row, { ...row, hourMs: start + 7200000 }], "hour"), "hour");
  assert.equal(chartOffset(timeline, 1, null), 2);
  assert.equal(chartOffset(timeline, 1, start + 3600000), 1);
  assert.equal(chartOffset(timeline, 1, start - 3600000), 0);
  assert.equal(chartOffset(timeline, 1, start + 99999999), 2);
  assert.equal(chartOffset(timeline, 2, start + 7200000), 1);
  const expanded = fillTimeline(groupUsage([{ ...row, hourMs: start - 3600000 }, ...[row, { ...row, hourMs: start + 7200000 }]], "hour"), "hour");
  assert.equal(chartOffset(expanded, 1, start + 3600000), 2);
});


test("chart scale covers all buckets, not just visible bars", () => {
  const grouped = groupUsage([row, { ...row, hourMs: row.hourMs + 3600000, input: 5000 }], "hour");
  assert.equal(chartMaximum(grouped), 5020);
  assert.equal(chartMaximum([]), 1);
});

test("local calendar grouping and detail totals agree with local date bounds", () => {
  const localMidnight = new Date(2026, 11, 7).getTime();
  const sourceHour = Math.ceil(localMidnight / 3600000) * 3600000;
  const localRow = { ...row, hourMs: sourceHour };
  const grouped = groupUsage([localRow], "day", "local");
  assert.equal(grouped[0].start, localMidnight);
  assert.equal(totalTokens(bucketDetails([localRow], localMidnight, "day", "local").totals), totalTokens(localRow));
  assert.equal(formatBucketRange(localMidnight, "week", "local"), "2026-12-07 – 2026-12-13 Local");
});


test("local calendar boundaries support all grouping intervals", () => {
  const date = new Date(2026, 11, 9, 14, 30).getTime();
  const midnight = new Date(2026, 11, 9).getTime();
  assert.equal(bucketStart(date, "week", "local"), new Date(2026, 11, 7).getTime());
  assert.equal(bucketStart(date, "month", "local"), new Date(2026, 11, 1).getTime());
  assert.equal(bucketStart(date, "year", "local"), new Date(2026, 0, 1).getTime());
  assert.equal(nextBucket(midnight, "day", "local"), new Date(2026, 11, 10).getTime());
  assert.equal(nextBucket(midnight, "week", "local"), new Date(2026, 11, 16).getTime());
  assert.equal(nextBucket(midnight, "month", "local"), new Date(2027, 0, 1).getTime());
  assert.equal(nextBucket(midnight, "year", "local"), new Date(2027, 0, 1).getTime());
  assert.equal(formatBucket(date, "hour", "local"), "2026-12-09 14:30");
  assert.equal(formatBucket(date, "month", "local"), "2026-12");
  assert.equal(formatBucket(date, "year", "local"), "2026");
  assert.equal(zoneLabel("utc"), "UTC");
  assert.equal(zoneLabel("local"), "Local");
});

test("all-time filtering retains old data but excludes future hours and nonmatching models", () => {
  const older = { ...row, hourMs: row.hourMs - 400 * 86_400_000 };
  const future = { ...row, hourMs: row.hourMs + 3_600_000 };
  const anotherModel = { ...row, model: "other-model" };
  const filters = { agent: "all", model: "all", effort: "all", cache: "all", range: "all" };
  assert.deepEqual(filterUsage([older, row, future, anotherModel], filters, row.hourMs), [
    older, row, anotherModel,
  ]);
  assert.deepEqual(filterUsage([older, row, future, anotherModel], {
    ...filters, model: row.model, range: "1y",
  }, row.hourMs), [row]);
});

test("empty usage is distinct from a zero cache-hit rate and ranges choose a useful chart interval", () => {
  const empty = summarizeUsage([]);
  assert.equal(empty.total, 0);
  assert.equal(empty.cacheHitRate, null);
  assert.ok(empty.peaks.every(({ peak }) => peak === null));
  assert.equal(summarizeUsage([{ ...row, cachedRead: 0 }]).cacheHitRate, 0);
  assert.deepEqual(fillTimeline([], "day"), []);
  assert.deepEqual(["24h", "7d", "30d", "90d", "1y", "all"].map(automaticPeriod), [
    "hour", "day", "day", "week", "month", "month",
  ]);
});

test("a repeated local hour across fall-back uses offset labels to distinguish its bounds", (t) => {
  const previous = process.env.TZ;
  t.after(() => {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  });
  process.env.TZ = "America/New_York";
  assert.equal(formatBucketRange(Date.UTC(2026, 10, 1, 5), "hour", "local"),
    "2026-11-01 01:00 (UTC-04:00) – 2026-11-01 01:00 (UTC-05:00) Local");
  assert.equal(formatBucketRange(Date.UTC(2026, 10, 1, 6), "hour", "local"),
    "2026-11-01 01:00 – 2026-11-01 02:00 Local");
});
