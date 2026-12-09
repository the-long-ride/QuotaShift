import { aggregateCloudQuotasIntoPools } from "../../antigravity/quota/antigravity-quota.js";
import type { AntigravityModelQuota, QuotaData } from "../types.js";
import type { OverlayAccountData, OverlayQuotaRow } from "../overlay-types.js";
import type { AntigravityAccount, CodexAccount, LocalAntigravitySession } from "../types.js";
import { deobfuscate } from "../../auth/auth.js";
import { normalizeCodexUsageWindows } from "../../codex/codex-usage-windows.js";
import {
  classifyAntigravityTier,
  isWeeklyOnlyAntigravityPlan,
} from "../../antigravity/quota/antigravity-tier-summary.js";
import { classifyCodexTier, isCodexAccountOAuth } from "../../codex/codex-tier-summary.js";
import { resolveAntigravityPlanName } from "../backup/app-constants.js";
import {
  CODEX_CREDIT_TOOLTIP,
  formatCodexCreditBalance,
} from "../../codex/codex-credit-balance.js";
import { epochToIso } from "../ui/reset-label.js";

export const buildAntigravityOverlayRows = (
  cloudQuotas: readonly (AntigravityModelQuota | QuotaData)[],
  plan?: string | null,
): OverlayQuotaRow[] =>
  aggregateCloudQuotasIntoPools(cloudQuotas, Date.now(), {
    weeklyOnly: isWeeklyOnlyAntigravityPlan(plan),
  }).map((pool) => {
    const familyLabel = pool.model === "Gemini Models" ? "Gemini" : "Claude";
    return {
      label: familyLabel,
      fiveHourPercent: pool.fiveHourPercent ?? null,
      weeklyPercent: pool.weeklyPercent ?? null,
      fiveHourResetAt: pool.fiveHourReset ?? null,
      weeklyResetAt: pool.weeklyReset ?? null,
      fiveHourDisabled: Boolean(pool.fiveHourDisabled),
      weeklyDisabled: Boolean(pool.weeklyDisabled),
      ...(pool.weeklyOnly ? { weeklyOnly: true } : {}),
    };
  });

export const buildAntigravityOverlayPayload = (
  acc: AntigravityAccount | undefined,
  quotaRows: OverlayQuotaRow[],
  _prev: OverlayAccountData | null,
  localSession?: Partial<LocalAntigravitySession> | null,
  detectedPlan?: string | null,
): OverlayAccountData => {
  const email = acc?.email || localSession?.email || "Antigravity";
  const plan = acc
    ? resolveAntigravityPlanName(detectedPlan) || acc.lastPlan
    : (detectedPlan ?? localSession?.planTier);
  const avatar = acc?.profileUrl || localSession?.capturedAccount?.profileUrl;
  return {
    provider: "antigravity",
    accountId: acc?.id ?? "local",
    label: acc?.label || (localSession ? "Local Session" : email),
    email,
    avatarUrl: avatar ? deobfuscate(avatar) : null,
    tier: classifyAntigravityTier(plan),
    quotaRows,
    fiveHourPercent: quotaRows[0]?.fiveHourPercent ?? null,
    weeklyPercent: quotaRows[0]?.weeklyPercent ?? null,
    fiveHourResetAt: quotaRows[0]?.fiveHourResetAt ?? null,
    weeklyResetAt: quotaRows[0]?.weeklyResetAt ?? null,
    loading: !acc && !localSession,
  };
};

export const buildCodexOverlayPayload = (
  acc: CodexAccount | undefined,
  cache: any,
  prev: OverlayAccountData | null,
): OverlayAccountData => {
  const windows = normalizeCodexUsageWindows(cache.rate_limit);
  const reuse = prev && prev.provider === "codex";
  const rawTier = cache?.planName ?? acc?.lastPlan;
  const tier = classifyCodexTier(rawTier, acc ? isCodexAccountOAuth(acc, cache) : true);
  const credits = acc ? formatCodexCreditBalance(cache?.credits) : null;
  return {
    provider: "codex",
    accountId: acc?.id ?? "codex",
    label: acc?.label || acc?.email || "Codex",
    email: acc?.email || "ChatGPT",
    avatarUrl: acc?.profileUrl ? deobfuscate(acc.profileUrl) : null,
    tier,
    fiveHourPercent:
      (windows.find((w: any) => w.durationMinutes === 300) as any)?.remainingPercent ??
      (reuse ? (prev?.fiveHourPercent ?? null) : null),
    weeklyPercent:
      (windows.find((w: any) => w.durationMinutes === 10080) as any)?.remainingPercent ??
      (reuse ? (prev?.weeklyPercent ?? null) : null),
    fiveHourResetAt: epochToIso(
      (windows.find((w: any) => w.durationMinutes === 300) as any)?.resetAt,
    ),
    weeklyResetAt: epochToIso(
      (windows.find((w: any) => w.durationMinutes === 10080) as any)?.resetAt,
    ),
    singleBars: windows.map((w: any) => {
      const l = (w.label || "").toLowerCase();
      const lbl = l.includes("month")
        ? "MO"
        : l.includes("5h")
          ? "5H"
          : l.includes("week")
            ? "7D"
            : w.label;
      return {
        label: lbl,
        percent: Math.round(w.remainingPercent ?? 100 - w.usedPercent),
        resetAt: epochToIso(w.resetAt),
      };
    }),
    ...(credits
      ? { creditBadge: { remaining: credits, used: credits, tooltip: CODEX_CREDIT_TOOLTIP } }
      : {}),
    loading: !cache,
    resetCount: cache?.rate_limit?.reset_credits?.available_count ?? null,
  };
};
