import { useCallback, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type React from "react";
import type { ToastKind } from "../../components/common/Toast";
import type { ClaudeAccountUsageStatus } from "../../utils/common/types";
import { runClaudeAccountRefresh } from "../../utils/claude/claude-account-refresh";

type ShowToast = (message: string, kind?: ToastKind) => void;
export function useClaudeAccountRefresh(
  platformVisible: boolean,
  accountStatusesRef: React.MutableRefObject<ClaudeAccountUsageStatus[]>,
  profilePaths: React.MutableRefObject<string[]>,
  pollIntervalSecs: number,
  showToast: ShowToast,
) {
  const [refreshingAccountIds, setRefreshingAccountIds] = useState<Set<string>>(() => new Set());

  const refreshAccountUsage = useCallback(
    async (accountId: string) => {
      const result = await runClaudeAccountRefresh({
        accountId,
        platformVisible,
        statuses: accountStatusesRef.current,
        requestStatuses: async (_force, _maxAge, targetId) => {
          await invoke("set_claude_features_enabled", { enabled: true });
          await invoke("refresh_claude_account_usage", {
            accountId: targetId,
            extraConfigDirs: profilePaths.current,
            maxAgeSecs: pollIntervalSecs,
          });
          // The normal scheduler completion event publishes the fresh account statuses.
          return [];
        },
        onRefreshingChange: (refreshing) => {
          setRefreshingAccountIds((current) => {
            const next = new Set(current);
            if (refreshing) next.add(accountId);
            else next.delete(accountId);
            return next;
          });
        },
      });

      if (result.error) {
        showToast(`Failed to refresh Claude Code usage: ${String(result.error)}`, "error");
      }
      return result.attempted && result.error == null;
    },
    [accountStatusesRef, platformVisible, profilePaths, pollIntervalSecs, showToast],
  );

  return { refreshingAccountIds, refreshAccountUsage };
}
