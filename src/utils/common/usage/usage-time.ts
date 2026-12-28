import type { Period } from "./local-token-usage";

export type UsageTimeZone = "utc" | "local";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export function bucketStart(time: number, period: Period, zone: UsageTimeZone = "utc"): number {
  // Keep source hours indivisible, including in fractional-offset zones.
  if (period === "hour") return Math.floor(time / HOUR) * HOUR;
  const date = new Date(time);
  if (zone === "local") {
    const year = date.getFullYear();
    const month = date.getMonth();
    const day = date.getDate();
    if (period === "day") return new Date(year, month, day).getTime();
    if (period === "week") {
      return new Date(year, month, day - ((date.getDay() + 6) % 7)).getTime();
    }
    return new Date(year, period === "month" ? month : 0, 1).getTime();
  }
  const day = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  if (period === "day") return day;
  if (period === "week") return day - ((date.getUTCDay() + 6) % 7) * DAY;
  if (period === "month") return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
  return Date.UTC(date.getUTCFullYear(), 0, 1);
}

export function nextBucket(time: number, period: Period, zone: UsageTimeZone = "utc"): number {
  if (period === "hour") return time + HOUR;
  const date = new Date(time);
  if (zone === "local") {
    const year = date.getFullYear();
    const month = date.getMonth();
    const day = date.getDate();
    if (period === "day" || period === "week") {
      return new Date(year, month, day + (period === "week" ? 7 : 1)).getTime();
    }
    return period === "month"
      ? new Date(year, month + 1, 1).getTime()
      : new Date(year + 1, 0, 1).getTime();
  }
  if (period === "day") return time + DAY;
  if (period === "week") return time + 7 * DAY;
  return period === "month"
    ? Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)
    : Date.UTC(date.getUTCFullYear() + 1, 0, 1);
}

export function formatBucket(time: number, period: Period, zone: UsageTimeZone = "utc"): string {
  const date = new Date(time);
  if (zone === "local") {
    const pad = (value: number) => String(value).padStart(2, "0");
    const year = String(date.getFullYear());
    const month = `${year}-${pad(date.getMonth() + 1)}`;
    const day = `${month}-${pad(date.getDate())}`;
    if (period === "hour") return `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    if (period === "month") return month;
    if (period === "year") return year;
    return day;
  }
  if (period === "hour") return date.toISOString().slice(0, 16).replace("T", " ");
  if (period === "month") return date.toISOString().slice(0, 7);
  if (period === "year") return String(date.getUTCFullYear());
  return date.toISOString().slice(0, 10);
}

export function zoneLabel(zone: UsageTimeZone): string {
  return zone === "utc" ? "UTC" : "Local";
}

export function formatBucketRange(
  start: number,
  period: Period,
  zone: UsageTimeZone = "utc",
): string {
  return fullRange(start, start, period, zone);
}

function fullRange(start: number, last: number, period: Period, zone: UsageTimeZone): string {
  const end = nextBucket(last, period, zone);
  const suffix = zoneLabel(zone);
  if (period === "hour") {
    const startLabel = formatBucket(start, "hour", zone);
    const endLabel = formatBucket(end, "hour", zone);
    if (
      zone === "local" &&
      new Date(start).getTimezoneOffset() !== new Date(end).getTimezoneOffset()
    ) {
      return `${startLabel} (${offsetLabel(start)}) – ${endLabel} (${offsetLabel(end)}) Local`;
    }
    return `${startLabel} – ${endLabel} ${suffix}`;
  }
  if (period === "day" && start === last) return `${formatBucket(start, "day", zone)} ${suffix}`;
  return `${formatBucket(start, "day", zone)} – ${formatBucket(end - 1, "day", zone)} ${suffix}`;
}

function offsetLabel(time: number): string {
  const offset = -new Date(time).getTimezoneOffset();
  const sign = offset < 0 ? "-" : "+";
  const absolute = Math.abs(offset);
  const hour = String(Math.floor(absolute / 60)).padStart(2, "0");
  const minute = String(absolute % 60).padStart(2, "0");
  return `UTC${sign}${hour}:${minute}`;
}

const MONTH_NAMES = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

function reading(time: number, zone: UsageTimeZone) {
  const [isoDate, clock] = formatBucket(time, "hour", zone).split(" ");
  const [year, month, dayNumber] = isoDate.split("-");
  const monthName = MONTH_NAMES[Number(month) - 1];
  const day = Number(dayNumber);
  return { isoDate, year, monthName, day, shortDate: `${day} ${monthName}`, clock };
}

export function formatUsageTimestamp(time: number, zone: UsageTimeZone) {
  const stamp = reading(time, zone);
  const zoneText = zone === "utc" ? "UTC" : `Local (${offsetLabel(time)})`;
  return {
    compact: `${stamp.shortDate} · ${stamp.clock}`,
    full: `${stamp.isoDate} ${stamp.clock} ${zoneText}`,
  };
}

/** Both arguments are bucket starts. Hours end at the next boundary; calendar spans show the last included date. */
export function formatUsageInterval(
  first: number,
  last: number,
  period: Period,
  zone: UsageTimeZone,
) {
  const end = nextBucket(last, period, zone);
  const startDate = reading(first, zone);
  const endDate = reading(period === "hour" ? end : end - 1, zone);
  const sameYear = startDate.year === endDate.year;
  const firstDay = sameYear ? startDate.shortDate : `${startDate.shortDate} ${startDate.year}`;
  const endDay = sameYear ? endDate.shortDate : `${endDate.shortDate} ${endDate.year}`;
  const sameDay = startDate.isoDate === endDate.isoDate;
  let compact: string;

  if (period === "hour") {
    // A repeated wall-clock hour is otherwise indistinguishable at the fall-back transition.
    const offsetChanged =
      zone === "local" && new Date(first).getTimezoneOffset() !== new Date(end).getTimezoneOffset();
    const timeAt = (clock: string, ms: number) =>
      offsetChanged ? `${clock} (${offsetLabel(ms).slice(3)})` : clock;
    const a = timeAt(startDate.clock, first);
    const b = timeAt(endDate.clock, end);
    compact = sameDay ? `${firstDay} · ${a}–${b}` : `${firstDay} ${a} → ${endDay} ${b}`;
  } else if (period === "year") {
    compact = sameYear ? startDate.year : `${startDate.year}–${endDate.year}`;
  } else if (period === "month") {
    const startMonth = `${startDate.monthName} ${startDate.year}`;
    const endMonth = `${endDate.monthName} ${endDate.year}`;
    compact =
      startMonth === endMonth
        ? startMonth
        : `${sameYear ? startDate.monthName : startMonth} – ${endMonth}`;
  } else if (sameDay) {
    compact = firstDay;
  } else if (sameYear && startDate.monthName === endDate.monthName) {
    compact = `${startDate.day}–${endDay}`;
  } else {
    compact = `${firstDay} – ${endDay}`;
  }

  return { compact, full: fullRange(first, last, period, zone) };
}
