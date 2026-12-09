import type { OverlayAccountData, OverlayQuotaRow } from "../overlay-types";
import type {
  AntigravityAccount,
  AntigravityUsageCacheEntry,
  CodexAccount,
  FullStatus,
  LocalAntigravitySession,
} from "../types";
import {
  buildAntigravityOverlayPayload,
  buildAntigravityOverlayRows,
  buildCodexOverlayPayload,
} from "./app-overlay-quota-builders.js";
import { listOverlayAccounts } from "./overlay-extra-accounts.js";
import { selectDisplayedAntigravityQuotas } from "../../antigravity/quota/antigravity-image-quota.js";

export interface BuildActiveOverlayDataParams {
  savedTrackedProvider: string | null;
  savedTrackedAccountId: string | null;
  antigravityAccounts: AntigravityAccount[];
  codexAccounts: CodexAccount[];
  activeAntigravityId: string | null;
  activeCodexId: string | null;
  antigravityUsageCache: Record<string, AntigravityUsageCacheEntry>;
  codexUsageCache: Record<string, any>;
  lastFullStatus: FullStatus | null;
  localAntigravitySession?: LocalAntigravitySession | null;
  prevOverlayData: OverlayAccountData | null;
  isCodexTracked?: boolean;
}

export interface BuildActiveOverlayDataResult {
  payload: OverlayAccountData;
  syncIdentity?: {
    provider: "antigravity" | "codex";
    accountId: string;
  };
}

function previousCard(
  previous: OverlayAccountData | null,
  provider: OverlayAccountData["provider"],
  accountId: string | null,
): OverlayAccountData | null {
  return (
    listOverlayAccounts(previous).find(
      (card) => card.provider === provider && card.accountId === accountId,
    ) ?? null
  );
}

function pendingCard(
  previous: OverlayAccountData | null,
  provider: "antigravity" | "codex",
  accountId: string,
): BuildActiveOverlayDataResult {
  const cached = previousCard(previous, provider, accountId);
  return {
    payload: {
      ...(cached ?? {
        provider,
        accountId,
        label: provider === "codex" ? "Codex" : "Antigravity",
      }),
      creditBadge: undefined,
      loading: true,
    },
  };
}

export function buildActiveOverlayData({
  savedTrackedProvider,
  savedTrackedAccountId,
  antigravityAccounts,
  codexAccounts,
  activeAntigravityId,
  activeCodexId,
  antigravityUsageCache,
  codexUsageCache,
  lastFullStatus,
  localAntigravitySession,
  prevOverlayData,
  isCodexTracked: customIsCodexTracked,
}: BuildActiveOverlayDataParams): BuildActiveOverlayDataResult {
  const effectiveAccountId = savedTrackedAccountId;

  const isCodexTracked =
    customIsCodexTracked ??
    (savedTrackedProvider === "codex" ||
      (savedTrackedProvider !== "antigravity" && Boolean(lastFullStatus?.monitoredCodex)));

  if (!isCodexTracked) {
    const isExplicitLocal =
      effectiveAccountId === "local" || effectiveAccountId === "local-antigravity-session";
    const selected = antigravityAccounts.find((a) => a.id === effectiveAccountId);
    if (
      effectiveAccountId &&
      !isExplicitLocal &&
      !selected &&
      savedTrackedProvider === "antigravity"
    ) {
      return pendingCard(prevOverlayData, "antigravity", effectiveAccountId);
    }
    const acc = isExplicitLocal
      ? undefined
      : (selected ??
        antigravityAccounts.find((a) => a.id === activeAntigravityId) ??
        antigravityAccounts[0]);

    const syncIdentity =
      acc && savedTrackedProvider === "antigravity"
        ? { provider: "antigravity" as const, accountId: acc.id }
        : undefined;

    const quotas = acc
      ? (selectDisplayedAntigravityQuotas(acc, antigravityUsageCache[acc.id]) ?? [])
      : (localAntigravitySession?.quotas ?? lastFullStatus?.quotas ?? []);
    const plan = acc ? (antigravityUsageCache[acc.id]?.planTier ?? acc.lastPlan) : null;
    const quotaRows: OverlayQuotaRow[] = buildAntigravityOverlayRows(
      quotas,
      plan ?? localAntigravitySession?.planTier,
    );
    const payload = buildAntigravityOverlayPayload(
      acc,
      quotaRows,
      previousCard(prevOverlayData, "antigravity", acc?.id ?? effectiveAccountId),
      localAntigravitySession,
      acc ? antigravityUsageCache[acc.id]?.planTier : localAntigravitySession?.planTier,
    );
    if (isExplicitLocal && effectiveAccountId) payload.accountId = effectiveAccountId;
    if (acc && antigravityUsageCache[acc.id]?.loading !== undefined) {
      payload.loading = antigravityUsageCache[acc.id].loading;
    }
    return { payload, syncIdentity };
  }

  const selected = codexAccounts.find((a) => a.id === effectiveAccountId);
  if (effectiveAccountId && !selected && savedTrackedProvider === "codex") {
    return pendingCard(prevOverlayData, "codex", effectiveAccountId);
  }
  const acc = selected ?? codexAccounts.find((a) => a.id === activeCodexId) ?? codexAccounts[0];

  const syncIdentity =
    acc && savedTrackedProvider === "codex"
      ? { provider: "codex" as const, accountId: acc.id }
      : undefined;
  const cache = acc ? codexUsageCache[acc.id] : undefined;
  const previous = previousCard(prevOverlayData, "codex", acc?.id ?? effectiveAccountId);
  const payload = buildCodexOverlayPayload(acc, cache ?? {}, previous);
  if (acc && previous && (!cache || (cache.loading && !cache.rate_limit))) {
    // Keep quota bars while hydrating, but never resurrect a credit balance
    // the selected account's dashboard cache no longer displays.
    return {
      payload: { ...previous, creditBadge: payload.creditBadge, loading: true },
      syncIdentity,
    };
  }
  payload.loading = !cache || Boolean(cache.loading);
  return { payload, syncIdentity };
}

export function readPreviousOverlayData(): OverlayAccountData | null {
  let prevOverlayData: OverlayAccountData | null = null;
  try {
    const raw = localStorage.getItem("quotashift_overlay_data");
    if (raw) prevOverlayData = JSON.parse(raw);
  } catch {}
  return prevOverlayData;
}
