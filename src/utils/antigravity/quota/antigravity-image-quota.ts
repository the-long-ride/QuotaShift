import type {
  AntigravityAccount,
  AntigravityModelQuota,
  AntigravityUsageCacheEntry,
  QuotaData,
} from "../../common/types";

export const IMAGE_GENERATION_MODEL_ID = "image_generation_pool";

export function selectDisplayedCloudQuotas(
  account: Pick<AntigravityAccount, "cloudQuotas">,
  cache?: Pick<AntigravityUsageCacheEntry, "cloudQuotas" | "quotas">,
): AntigravityModelQuota[] | null {
  if (cache?.cloudQuotas !== undefined) return cache.cloudQuotas;
  if (cache?.quotas !== undefined) return null;
  return account.cloudQuotas ?? null;
}

export function selectDisplayedAntigravityQuotas(
  account: Pick<AntigravityAccount, "cloudQuotas" | "quotas">,
  cache?: Pick<AntigravityUsageCacheEntry, "cloudQuotas" | "quotas">,
): readonly (AntigravityModelQuota | QuotaData)[] | undefined {
  return selectDisplayedCloudQuotas(account, cache) ?? cache?.quotas ?? account.quotas;
}

export function findImageGenerationQuota(
  quotas: readonly AntigravityModelQuota[] | null | undefined,
): AntigravityModelQuota | null {
  return (
    quotas?.find(
      (quota) =>
        quota.modelId === IMAGE_GENERATION_MODEL_ID && Number.isFinite(quota.remainingPercent),
    ) ?? null
  );
}
