export function isAntigravityReauthenticationRequired(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "ANTIGRAVITY_REAUTH_REQUIRED"
  );
}
import type { AntigravityUsageCacheEntry } from "../common/types";

export function getSuccessfulAntigravityRefreshSince(
  previous: AntigravityUsageCacheEntry | undefined,
  current: AntigravityUsageCacheEntry | undefined,
  startedAt: number,
): AntigravityUsageCacheEntry | undefined {
  if (
    current !== previous &&
    current?.fetchedAt !== undefined &&
    current.fetchedAt >= startedAt &&
    !current.loading &&
    !current.error
  ) {
    return current;
  }
}
