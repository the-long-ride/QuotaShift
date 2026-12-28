import type { ClaudeAccountUsageStatus } from "../../claude/claude-account-types.js";
import type { AntigravityAccount, AntigravityUsageCacheEntry } from "../../common/types.js";
import { selectDisplayedCloudQuotas } from "../../antigravity/quota/antigravity-image-quota.js";
import {
  aggregateCloudQuotasIntoPools,
  isHiddenPoolModel,
} from "../../antigravity/quota/antigravity-quota.js";
import { isWeeklyOnlyAntigravityPlan } from "../../antigravity/quota/antigravity-tier-summary.js";
import { normalizeCodexUsageWindows } from "../../codex/codex-usage-windows.js";

const resetWindowKinds = { reset5h: "5h", reset7d: "weekly", resetMonthly: "monthly" } as const;
export type ResetSortField = keyof typeof resetWindowKinds;

export function isResetSortField(field: string): field is ResetSortField {
  return Object.prototype.hasOwnProperty.call(resetWindowKinds, field);
}

/** Native providers report epoch seconds; older snapshots may already use milliseconds. */
function epochMillis(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  const ms = value > 10_000_000_000 ? value : value * 1000;
  return Number.isFinite(new Date(ms).getTime()) ? ms : null;
}

function isoMillis(value: string | undefined): number | null {
  if (!value) return null;
  // Only timestamped instants qualify, never placeholders, numeric strings or local wall times.
  const match = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.exec(
    value,
  );
  if (!match) return null;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return null;
  // Date.parse silently rolls impossible dates such as February 30 into the next month.
  return new Date(match[1]).toISOString().startsWith(match[1]) ? time : null;
}

function earliest(left: number | null, right: number | null): number | null {
  return left === null || (right !== null && right < left) ? right : left;
}

export function antigravityResetTime(
  account: AntigravityAccount,
  cache: AntigravityUsageCacheEntry | undefined,
  field: ResetSortField,
): number | null {
  if (field === "resetMonthly") return null;
  const cloud = selectDisplayedCloudQuotas(account, cache);
  const weeklyOnly = isWeeklyOnlyAntigravityPlan(cache?.planTier ?? account.lastPlan);
  // Match the card's limiting contributor within each pool, then use the earliest visible pool.
  const rows = cloud
    ? aggregateCloudQuotasIntoPools(cloud, undefined, { weeklyOnly })
    : (cache?.quotas ?? account.quotas ?? []);
  let result: number | null = null;
  for (const row of rows) {
    if (isHiddenPoolModel(row.model)) continue;
    if (field === "reset5h") {
      if (row.fiveHourDisabled || row.weeklyOnly || (weeklyOnly && /gemini/i.test(row.model)))
        continue;
      result = earliest(result, isoMillis(row.fiveHourReset));
    } else if (!row.weeklyDisabled) {
      result = earliest(result, isoMillis(row.weeklyReset));
    }
  }
  return result;
}

type CodexResetCache = {
  isOAuth?: boolean;
  loading?: boolean;
  error?: string;
  rate_limit?: unknown;
};

export function codexResetTime(
  cache: CodexResetCache | undefined,
  field: ResetSortField,
): number | null {
  if (!cache?.isOAuth || cache.loading || cache.error) return null;
  let result: number | null = null;
  for (const window of normalizeCodexUsageWindows(cache.rate_limit)) {
    if (window.kind === resetWindowKinds[field])
      result = earliest(result, epochMillis(window.resetAt));
  }
  return result;
}

export function claudeResetTime(
  status: ClaudeAccountUsageStatus,
  field: ResetSortField,
): number | null {
  if (field === "resetMonthly") return null;
  const window = field === "reset5h" ? status.fiveHour : status.sevenDay;
  return epochMillis(window?.resetsAt);
}
