import type { PlatformVisibility } from "../../../utils/common/ui/platform-visibility";
import { normalizeCodexUsageWindows } from "../../../utils/codex/codex-usage-windows";
import type { RunQuotaRefresh } from "../../../utils/common/accounts/quota-refresh-feedback";
import type {
  AntigravityAccount,
  CodexAccount,
  UseAppUsageAndOverlayParams,
} from "./useAppUsageAndOverlay.types";

export function createManualQuotaRefresh(
  params: UseAppUsageAndOverlayParams,
  run: RunQuotaRefresh,
  fetchAccountUsage: (account: CodexAccount, force?: boolean) => Promise<unknown>,
) {
  const refreshAntigravityQuota = (account: AntigravityAccount) =>
    run("antigravity", account.id, async () => {
      let succeeded = false;
      await params.refreshAntigravityAccountsCloudFirst(
        [account],
        true,
        undefined,
        (_id, result) => {
          succeeded = result;
        },
      );
      return succeeded;
    });
  const refreshCodexQuota = (account: CodexAccount) =>
    run("codex", account.id, async () => {
      const result = (await fetchAccountUsage(account, true)) as { rate_limit?: unknown } | null;
      return normalizeCodexUsageWindows(result?.rate_limit).some(({ window }) =>
        Number.isFinite(window.used_percent),
      );
    });
  const refreshClaudeQuota = (accountId: string) =>
    run(
      "claude",
      accountId,
      async () => (await params.refreshClaudeAccountUsage?.(accountId)) === true,
    );
  const refreshLocalQuota = (ready: Promise<void> = Promise.resolve()) =>
    run("antigravity", "local", async () => {
      await ready.catch(() => {});
      const result = params.syncLocalSessionFromDisk
        ? await params.syncLocalSessionFromDisk(true)
        : await params.refreshLocalSessionQuota?.();
      return result === true;
    });

  const refreshAllQuotaManually = async (
    visibility: PlatformVisibility,
    antigravityAccounts: AntigravityAccount[],
    codexAccounts: CodexAccount[],
    localReady: Promise<void>,
  ) => {
    const requests: Promise<boolean>[] = [];
    if (visibility.antigravity) {
      requests.push(...antigravityAccounts.map(refreshAntigravityQuota));
      const session = params.localAntigravitySession;
      const localEmail = (session?.email ?? session?.capturedAccount?.email)?.trim().toLowerCase();
      const alreadyIncluded =
        localEmail &&
        antigravityAccounts.some((acc) => acc.email?.trim().toLowerCase() === localEmail);
      if (!alreadyIncluded) requests.push(refreshLocalQuota(localReady));
      else
        requests.push(
          localReady
            .then(() => params.syncLocalSessionFromDisk?.())
            .then(
              () => false,
              () => false,
            ),
        );
    }
    if (visibility.codex) requests.push(...codexAccounts.map(refreshCodexQuota));
    if (visibility.claude) {
      requests.push(
        ...params.claudeAccountStatuses
          .filter(({ account, suspended }) => account.authenticated !== false && !suspended)
          .map(({ account }) => refreshClaudeQuota(account.id)),
      );
    }
    await Promise.all(requests);
  };
  return {
    refreshAntigravityQuota,
    refreshCodexQuota: async (account: CodexAccount) => {
      await refreshCodexQuota(account);
    },
    refreshClaudeQuota: async (accountId: string) => {
      await refreshClaudeQuota(accountId);
    },
    refreshLocalQuota,
    refreshAllQuotaManually,
  };
}
