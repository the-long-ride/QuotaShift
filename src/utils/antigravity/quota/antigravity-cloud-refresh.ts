import type { AntigravityAccount, AntigravityUsageCacheEntry } from "../../common/types";
import { isAccountPollingSuspended } from "../../account/capture/account-poll-suspension.js";
import type { fetchAntigravityAccountQuota } from "../app-antigravity-ops";
import type { refreshExactAntigravityAccounts } from "./antigravity-exact-ops.js";

export function createAntigravityCloudRefresh(
  fetchQuota: typeof fetchAntigravityAccountQuota,
  refreshExact: typeof refreshExactAntigravityAccounts,
  isSuspended = isAccountPollingSuspended,
) {
  return async (
    accounts: AntigravityAccount[],
    force: boolean,
    persistent: boolean,
    cacheRef: React.MutableRefObject<Record<string, AntigravityUsageCacheEntry>>,
    setCache: React.Dispatch<React.SetStateAction<Record<string, AntigravityUsageCacheEntry>>>,
    setAccounts: React.Dispatch<React.SetStateAction<AntigravityAccount[]>>,
    maxAgeMs?: number,
    onResult?: (accountId: string, succeeded: boolean) => void,
  ): Promise<void> => {
    if (accounts.length === 0) return;
    const cloudResults = await Promise.all(
      accounts.map(async (account) => {
        let observed = false;
        const result = await fetchQuota(
          account,
          force,
          false,
          cacheRef,
          setCache,
          setAccounts,
          maxAgeMs,
          onResult
            ? (succeeded) => {
                observed = succeeded;
              }
            : undefined,
        );
        return { account, result, observed };
      }),
    );
    const exactAccounts = cloudResults
      .filter(
        ({ account, result }) =>
          !isSuspended("antigravity", account.id) &&
          (result.error || result.accuracy !== "exact_grouped"),
      )
      .map(({ account }) => account);
    const exactSuccess = exactAccounts.length
      ? await refreshExact(exactAccounts, false, persistent, cacheRef, setCache, setAccounts)
      : new Set<string>();
    if (onResult) {
      for (const { account, observed } of cloudResults) {
        onResult(account.id, observed || exactSuccess.has(account.id));
      }
    }
  };
}
