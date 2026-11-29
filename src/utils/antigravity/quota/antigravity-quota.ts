import type { AntigravityModelQuota, QuotaData } from "../../common/types";
import { considerLane, createPool, type PoolState } from "./antigravity-quota-lanes.js";

type PoolQuota = AntigravityModelQuota | QuotaData;

type PoolKey = "gemini" | "claude_gpt" | "argon";

/**
 * Pools that are never shown or counted. Google removed Argon's separate pool usage, so it is
 * disabled here; list any future pool Google retires the same way.
 */
const HIDDEN_POOLS: readonly PoolKey[] = ["argon"];

export interface AggregatePoolsOptions {
  /** Free/Plus plans have no 5-hour window on the Gemini pool: keep only its weekly lane. */
  weeklyOnly?: boolean;
}

/** True for a pool model name that belongs to a hidden pool (see `HIDDEN_POOLS`). */
export function isHiddenPoolModel(model: string | null | undefined): boolean {
  const key = model ? classifyPoolText(model.toLowerCase(), undefined) : null;
  return key !== null && HIDDEN_POOLS.includes(key);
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
  const name = quota.displayName?.toLowerCase() ?? "";
  return (
    id.endsWith("_pool") ||
    name === "gemini models" ||
    name === "claude and gpt models" ||
    name === "claude & openai models" ||
    name === "argon models" ||
    name === "gemini 4 argon"
  );
}

function rawQuotaSignature(quota: PoolQuota): string {
  const pct =
    quota.fiveHourPercent ??
    quota.weeklyPercent ??
    ("remainingPercent" in quota ? quota.remainingPercent : undefined) ??
    ("percent" in quota ? quota.percent : undefined);
  const reset =
    quota.fiveHourReset ??
    quota.weeklyReset ??
    ("resetAt" in quota ? quota.resetAt : undefined) ??
    ("refreshTime" in quota ? quota.refreshTime : undefined) ??
    "";
  return `${pct ?? "null"}|${reset}`;
}

function laneRefresh(lane: PoolState["fiveHour"]): string {
  return lane.allDisabled && lane.contributors > 0 ? "Disabled" : lane.reset || "Ready";
}

function toQuotaData(key: PoolKey, pool: PoolState, weeklyOnly: boolean): QuotaData {
  const model =
    key === "gemini"
      ? "Gemini Models"
      : key === "claude_gpt"
        ? "Claude & OpenAI Models"
        : "Gemini 4 Argon";
  const weeklyLead = key === "argon" || weeklyOnly;
  const fallbackPercent = pool.fiveHour.percent ?? pool.weekly.percent ?? 0;
  const refreshTime = laneRefresh(weeklyLead ? pool.weekly : pool.fiveHour);

  return {
    model,
    percent: fallbackPercent,
    refreshTime,
    fiveHourPercent: weeklyLead ? undefined : pool.fiveHour.percent,
    fiveHourReset: weeklyLead ? undefined : pool.fiveHour.reset,
    fiveHourDisabled:
      !weeklyLead && pool.fiveHour.contributors > 0 ? pool.fiveHour.allDisabled : undefined,
    weeklyPercent: pool.weekly.percent,
    weeklyReset: pool.weekly.reset,
    weeklyDisabled: pool.weekly.contributors > 0 ? pool.weekly.allDisabled : undefined,
    ...(weeklyOnly ? { weeklyOnly: true } : {}),
  };
}

const INFERRED_FIVE_HOUR_MAX_MS = (5 * 60 + 15) * 60 * 1000;

function isLikelyFiveHourReset(reset: string | null | undefined, now: number): boolean {
  if (!reset) return false;
  const resetAtMs = Date.parse(reset);
  if (!Number.isFinite(resetAtMs)) return false;
  const deltaMs = resetAtMs - now;
  return deltaMs >= 0 && deltaMs <= INFERRED_FIVE_HOUR_MAX_MS;
}

/**
 * Convert both old per-model cloud quota records and new backend pool records
 * into the same available-pool display contract. This helper never derives a
 * weekly value from the five-hour/legacy remaining percentage.
 */
export function aggregateCloudQuotasIntoPools(
  quotas: readonly PoolQuota[],
  now: number = Date.now(),
  options: AggregatePoolsOptions = {},
): QuotaData[] {
  // Only the Gemini pool loses its 5-hour window on Free/Plus plans.
  const weeklyOnlyFor = (key: PoolKey): boolean => options.weeklyOnly === true && key === "gemini";
  const pools: Record<PoolKey, PoolState> = {
    gemini: createPool(),
    claude_gpt: createPool(),
    argon: createPool(),
  };

  const hasDedicatedArgonPool = quotas.some(
    (q) => classifyPool(q) === "argon" && (isBackendPool(q) || q.weeklyPercent !== undefined),
  );
  const geminiSignatures = new Set(
    quotas.filter((q) => classifyPool(q) === "gemini").map(rawQuotaSignature),
  );
  const rawArgonQuotas = quotas.filter((q) => classifyPool(q) === "argon");
  const mergeArgonIntoGemini =
    !hasDedicatedArgonPool &&
    rawArgonQuotas.length > 0 &&
    geminiSignatures.size > 0 &&
    rawArgonQuotas.every((q) => geminiSignatures.has(rawQuotaSignature(q)));

  for (const quota of quotas) {
    const rawKey = classifyPool(quota);
    if (!rawKey || HIDDEN_POOLS.includes(rawKey)) continue;
    const key: PoolKey = rawKey === "argon" && mergeArgonIntoGemini ? "gemini" : rawKey;
    const pool = pools[key];
    pool.seen = true;

    const pooled = isBackendPool(quota);
    if (key === "argon") {
      const resetCandidate =
        quota.weeklyReset ?? (!pooled && "resetAt" in quota ? quota.resetAt : undefined);
      const rawFiveHour =
        quota.weeklyPercent === undefined && !pooled && isLikelyFiveHourReset(resetCandidate, now);
      if (rawFiveHour) continue;
      const weeklyPercent =
        quota.weeklyPercent ??
        (!pooled && "remainingPercent" in quota ? quota.remainingPercent : undefined);
      considerLane(pool.weekly, weeklyPercent, resetCandidate, quota.weeklyDisabled);
      continue;
    }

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

  return (["gemini", "claude_gpt", "argon"] as const)
    .filter((key) => !HIDDEN_POOLS.includes(key))
    .filter((key) => (key === "argon" ? pools.argon.weekly.contributors > 0 : pools[key].seen))
    .map((key) => toQuotaData(key, pools[key], weeklyOnlyFor(key)));
}

/** A lone Gemini pool uses the account's plain two-window layout. */
export function isGeminiOnlyPool(labels: readonly string[]): boolean {
  return labels.length === 1 && /gemini/i.test(labels[0]) && !isArgonPoolModel(labels[0]);
}
