import { bucketStart, nextBucket, type UsageTimeZone } from "./usage-time.js";
export {
  bucketStart,
  nextBucket,
  formatBucket,
  formatBucketRange,
  formatUsageInterval,
  formatUsageTimestamp,
  zoneLabel,
} from "./usage-time.js";
export type { UsageTimeZone } from "./usage-time.js";

export interface UsageBucket {
  hourMs: number;
  agent: string;
  model: string;
  effort: string;
  cache: "hit" | "miss" | "unknown";
  input: number;
  output: number;
  cachedRead: number;
  cacheWrite: number;
  knownInput: number;
  requests: number;
}

export interface UsageReport {
  sources: Array<{ agent: string; warning: string | null }>;
  buckets: UsageBucket[];
  lastFetchedAt?: number | null;
}

export type Period = "hour" | "day" | "week" | "month" | "year";
export type Range = "24h" | "7d" | "30d" | "90d" | "1y" | "all";
export type CacheFilter = "all" | UsageBucket["cache"];

export interface UsageFilters {
  agent: string;
  model: string;
  effort: string;
  cache: CacheFilter;
  range: Range;
}

export interface Totals {
  input: number;
  output: number;
  cachedRead: number;
  cacheWrite: number;
  knownInput: number;
  requests: number;
}

export interface ChartBucket extends Totals {
  start: number;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const RANGE_DAYS: Record<Exclude<Range, "all">, number> = {
  "24h": 1,
  "7d": 7,
  "30d": 30,
  "90d": 90,
  "1y": 365,
};

export const AGENT_NAMES: Record<string, string> = {
  antigravity: "Antigravity",
  codex: "ChatGPT Codex",
  claude: "Claude Code",
  opencode: "OpenCode",
};

export const PERIODS: Period[] = ["hour", "day", "week", "month", "year"];

export function totalTokens(row: Totals): number {
  return row.input + row.output;
}

function emptyTotals(): Totals {
  return { input: 0, output: 0, cachedRead: 0, cacheWrite: 0, knownInput: 0, requests: 0 };
}

function accumulate(target: Totals, row: Totals): void {
  target.input += row.input;
  target.output += row.output;
  target.cachedRead += row.cachedRead;
  target.cacheWrite += row.cacheWrite;
  target.knownInput += row.knownInput;
  target.requests += row.requests;
}

export function filterUsage(
  rows: UsageBucket[],
  filters: UsageFilters,
  now = Date.now(),
): UsageBucket[] {
  const end = Math.floor(now / HOUR) * HOUR;
  const start = filters.range === "all" ? -Infinity : end - RANGE_DAYS[filters.range] * DAY + HOUR;
  return rows.filter(
    (row) =>
      row.hourMs >= start &&
      row.hourMs <= end &&
      (filters.agent === "all" || row.agent === filters.agent) &&
      (filters.model === "all" || row.model === filters.model) &&
      (filters.effort === "all" || row.effort === filters.effort) &&
      (filters.cache === "all" || row.cache === filters.cache),
  );
}

/** A refreshed source can disappear or stop reporting a previously selected model/effort. */
export function reconcileUsageFilters(filters: UsageFilters, report: UsageReport): UsageFilters {
  const agent =
    filters.agent === "all" || report.sources.some((source) => source.agent === filters.agent)
      ? filters.agent
      : "all";
  const rows = report.buckets.filter((row) => agent === "all" || row.agent === agent);
  return {
    ...filters,
    agent,
    model:
      filters.model === "all" || rows.some((row) => row.model === filters.model)
        ? filters.model
        : "all",
    effort:
      filters.effort === "all" || rows.some((row) => row.effort === filters.effort)
        ? filters.effort
        : "all",
  };
}

export function groupUsage(
  rows: UsageBucket[],
  period: Period,
  zone: UsageTimeZone = "utc",
): ChartBucket[] {
  const grouped = new Map<number, ChartBucket>();
  for (const row of rows) {
    const start = bucketStart(row.hourMs, period, zone);
    let bucket = grouped.get(start);
    if (!bucket) {
      bucket = { start, ...emptyTotals() };
      grouped.set(start, bucket);
    }
    accumulate(bucket, row);
  }
  return [...grouped.values()].sort((a, b) => a.start - b.start);
}

/** Fill zero-activity gaps only for the displayed chart; never render a DOM node per history row. */
export function fillTimeline(
  grouped: ChartBucket[],
  period: Period,
  zone: UsageTimeZone = "utc",
): ChartBucket[] {
  if (grouped.length === 0) return [];
  const byStart = new Map(grouped.map((bucket) => [bucket.start, bucket]));
  const timeline: ChartBucket[] = [];
  const last = grouped[grouped.length - 1].start;
  for (let time = grouped[0].start; time <= last; time = nextBucket(time, period, zone)) {
    timeline.push(byStart.get(time) ?? { start: time, ...emptyTotals() });
  }
  return timeline;
}

export function summarizeUsage(rows: UsageBucket[], zone: UsageTimeZone = "utc") {
  const totals = emptyTotals();
  for (const row of rows) accumulate(totals, row);
  const peaks = PERIODS.map((period) => {
    const buckets = groupUsage(rows, period, zone);
    const peak = buckets.reduce<ChartBucket | null>(
      (best, bucket) => (!best || totalTokens(bucket) > totalTokens(best) ? bucket : best),
      null,
    );
    return { period, peak };
  });
  return {
    ...totals,
    total: totalTokens(totals),
    cacheHitRate: totals.knownInput > 0 ? totals.cachedRead / totals.knownInput : null,
    peaks,
  };
}

export function automaticPeriod(range: Range): Period {
  if (range === "24h") return "hour";
  if (range === "7d" || range === "30d") return "day";
  if (range === "90d") return "week";
  return "month";
}

export interface UsageBreakdown extends Totals {
  agent: string;
  model: string;
  effort: string;
  cache: UsageBucket["cache"];
}

/** Breakdown uses the same filtered hourly records as the selected chart column. */
export function bucketDetails(
  rows: UsageBucket[],
  start: number,
  period: Period,
  zone: UsageTimeZone = "utc",
) {
  const totals = emptyTotals();
  const groups = new Map<string, UsageBreakdown>();
  const end = nextBucket(start, period, zone);
  for (const row of rows) {
    if (row.hourMs < start || row.hourMs >= end) continue;
    accumulate(totals, row);
    const { agent, model, effort, cache } = row;
    const key = JSON.stringify([agent, model, effort, cache]);
    let group = groups.get(key);
    if (!group) {
      group = { agent, model, effort, cache, ...emptyTotals() };
      groups.set(key, group);
    }
    accumulate(group, row);
  }
  return {
    totals,
    breakdown: [...groups.values()].sort((a, b) => totalTokens(b) - totalTokens(a)),
  };
}

/** Return the intersecting bucket indices; ignore round-off exactly at a column boundary. */
export function chartWindow(
  length: number,
  left: number,
  width: number,
  pitch: number,
  count: number,
) {
  if (length === 0) return { from: 0, to: 0 };
  const clamp = (index: number) => Math.max(0, Math.min(length - 1, index));
  if (pitch <= 0 || width <= 0) return { from: 0, to: clamp(count - 1) };
  const cell = (x: number) => {
    const index = x / pitch;
    const rounded = Math.round(index);
    return Math.abs(index - rounded) <= Number.EPSILON * Math.max(1, index) * 4 ? rounded : index;
  };
  const start = Math.max(0, left);
  return { from: clamp(Math.floor(cell(start))), to: clamp(Math.ceil(cell(start + width)) - 1) };
}

/** Keep a historical viewport anchored to its timestamp when older buckets are prepended. */
export function chartOffset(timeline: ChartBucket[], count: number, anchor: number | null) {
  const maxOffset = Math.max(0, timeline.length - count);
  if (anchor === null) return maxOffset;
  const index = timeline.findIndex((bucket) => bucket.start >= anchor);
  return index < 0 ? maxOffset : Math.min(index, maxOffset);
}

/** One scale for the entire filtered range, independent of viewport and zoom. */
export function chartMaximum(buckets: ChartBucket[]): number {
  return buckets.reduce((maximum, bucket) => Math.max(maximum, totalTokens(bucket)), 1);
}
