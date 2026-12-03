import type { AntigravityModelQuota, QuotaData } from "../../common/types";
import { considerLane, createPool, type PoolState } from "./antigravity-quota-lanes.js";

type PoolQuota = AntigravityModelQuota | QuotaData;

type VisiblePoolKey = "gemini" | "claude_gpt";
type PoolKey = VisiblePoolKey | "argon";

const CLAUDE_POOL_LABEL = "Claude Models";

/** Older saved quotas and overlay snapshots can still contain the shared pool's original label. */
export function normalizeAntigravityPoolLabel(label: string): string {
  const legacy = /^claude\s*(?:&|and|\/)\s*(?:openai|gpt)(\s+models)?$/i.exec(label.trim());
  return legacy ? (legacy[1] ? CLAUDE_POOL_LABEL : "Claude") : label;
}

export interface AggregatePoolsOptions {
  /** Free/Plus plans have no 5-hour window on the Gemini pool: keep only its weekly lane. */
  weeklyOnly?: boolean;
}

/** Saved Argon rows can outlive the separate pool, which is now hidden. */
export function isHiddenPoolModel(model: string | null | undefined): boolean {
  return isArgonPoolModel(model);
}

export function isArgonPoolModel(model: string | null | undefined): boolean {
  if (!model) return false;
  const lower = model.toLowerCase();
  return (
    lower.includes("argon") ||
    lower.includes("gemini-4") ||
    lower.includes("gemini_4") ||
    lower.includes("gemini 4")
  );
}

function classifyPoolText(text: string, family: string | null | undefined): PoolKey | null {
  if (isArgonPoolModel(text) || family === "argon") return "argon";
  if (text.includes("gemini") || text.includes("imagen")) return "gemini";
  if (
    text.includes("claude") ||
    text.includes("gpt") ||
    text.includes("openai") ||
    family === "claude" ||
    family === "open_ai"
  ) {
    return "claude_gpt";
  }
  return null;
}

function classifyPool(quota: PoolQuota): PoolKey | null {
  const text = (
    "model" in quota
      ? quota.model
      : `${quota.modelId ?? ""} ${quota.displayName ?? ""} ${quota.family ?? ""}`
  ).toLowerCase();
  return classifyPoolText(text, "family" in quota ? quota.family : undefined);
}

function isBackendPool(quota: PoolQuota): boolean {
  if ("model" in quota) return true;
  const id = quota.modelId?.toLowerCase() ?? "";
  const name = normalizeAntigravityPoolLabel(quota.displayName ?? "").toLowerCase();
  return (
    id.endsWith("_pool") ||
    name === "gemini models" ||
    name === CLAUDE_POOL_LABEL.toLowerCase() ||
    name === "argon models" ||
    name === "gemini 4 argon"
  );
}

function laneRefresh(lane: PoolState["fiveHour"]): string {
  return lane.allDisabled && lane.contributors > 0 ? "Disabled" : lane.reset || "Ready";
}

function toQuotaData(key: VisiblePoolKey, pool: PoolState, weeklyOnly: boolean): QuotaData {
  const model = key === "gemini" ? "Gemini Models" : CLAUDE_POOL_LABEL;
  const fallbackPercent = pool.fiveHour.percent ?? pool.weekly.percent ?? 0;
  const refreshTime = laneRefresh(weeklyOnly ? pool.weekly : pool.fiveHour);

  return {
    model,
    percent: fallbackPercent,
    refreshTime,
    fiveHourPercent: weeklyOnly ? undefined : pool.fiveHour.percent,
    fiveHourReset: weeklyOnly ? undefined : pool.fiveHour.reset,
    fiveHourDisabled:
      !weeklyOnly && pool.fiveHour.contributors > 0 ? pool.fiveHour.allDisabled : undefined,
    weeklyPercent: pool.weekly.percent,
    weeklyReset: pool.weekly.reset,
    weeklyDisabled: pool.weekly.contributors > 0 ? pool.weekly.allDisabled : undefined,
    ...(weeklyOnly ? { weeklyOnly: true } : {}),
  };
}

/**
 * Convert both old per-model cloud quota records and new backend pool records
 * into the same available-pool display contract. This helper never derives a
 * weekly value from the five-hour/legacy remaining percentage.
 */
export function aggregateCloudQuotasIntoPools(
  quotas: readonly PoolQuota[],
  _now: number = Date.now(),
  options: AggregatePoolsOptions = {},
): QuotaData[] {
  // Only the Gemini pool loses its 5-hour window on Free/Plus plans.
  const weeklyOnlyFor = (key: PoolKey): boolean => options.weeklyOnly === true && key === "gemini";
  const pools: Record<VisiblePoolKey, PoolState> = {
    gemini: createPool(),
    claude_gpt: createPool(),
  };

  for (const quota of quotas) {
    const key = classifyPool(quota);
    if (!key || key === "argon") continue;
    const pool = pools[key];
    pool.seen = true;

    const pooled = isBackendPool(quota);
    if (weeklyOnlyFor(key)) {
      // Free/Plus plans only have a weekly window. A raw per-model record carries its single
      // binding limit in the legacy remaining/reset fields, so that is the weekly lane.
      const weeklyPercent =
        quota.weeklyPercent ??
        (!pooled && "remainingPercent" in quota ? quota.remainingPercent : undefined);
      const weeklyReset =
        quota.weeklyReset ?? (!pooled && "resetAt" in quota ? quota.resetAt : undefined);
      considerLane(pool.weekly, weeklyPercent, weeklyReset, quota.weeklyDisabled);
      continue;
    }

    const fiveHourPercent = pooled
      ? quota.fiveHourPercent
      : (quota.fiveHourPercent ??
        ("remainingPercent" in quota ? quota.remainingPercent : undefined));
    const fiveHourReset = pooled
      ? quota.fiveHourReset
      : (quota.fiveHourReset ?? ("resetAt" in quota ? quota.resetAt : undefined));

    considerLane(pool.fiveHour, fiveHourPercent, fiveHourReset, quota.fiveHourDisabled);
    considerLane(pool.weekly, quota.weeklyPercent, quota.weeklyReset, quota.weeklyDisabled);
  }

  return (["gemini", "claude_gpt"] as const)
    .filter((key) => pools[key].seen)
    .map((key) => toQuotaData(key, pools[key], weeklyOnlyFor(key)));
}

/** A lone Gemini pool uses the account's plain two-window layout. */
export function isGeminiOnlyPool(labels: readonly string[]): boolean {
  return labels.length === 1 && /gemini/i.test(labels[0]) && !isArgonPoolModel(labels[0]);
}
