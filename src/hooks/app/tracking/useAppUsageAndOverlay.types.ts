import type {
  AntigravityAccount,
  AntigravityUsageCacheEntry,
  ClaudeAccountUsageStatus,
  CodexAccount,
  FullStatus,
  LocalAntigravitySession,
} from "../../../utils/common/types";

export type {
  AntigravityAccount,
  AntigravityUsageCacheEntry,
  ClaudeAccountUsageStatus,
  CodexAccount,
  FullStatus,
  LocalAntigravitySession,
};

export interface UseAppUsageAndOverlayParams {
  antigravityAccounts: AntigravityAccount[];
  activeAntigravityId: string | null;
  codexAccounts: CodexAccount[];
  setCodexAccounts: (accs: CodexAccount[]) => void;
  activeCodexId: string | null;
  claudeMonitorStatus: any;
  claudeAccountStatuses: ClaudeAccountUsageStatus[];
  refreshClaudeAccountUsage?: (accountId: string) => Promise<boolean>;
  refreshClaudeAccountStatuses?: (force?: boolean) => Promise<ClaudeAccountUsageStatus[]>;
  lastFullStatus: FullStatus | null;
  refreshAntigravityAccountsCloudFirst: (
    accs?: AntigravityAccount[],
    force?: boolean,
    maxAgeMs?: number,
    onResult?: (accountId: string, succeeded: boolean) => void,
  ) => Promise<void>;
  localAntigravitySession?: LocalAntigravitySession;
  refreshLocalSessionQuota?: () => Promise<any>;
  syncLocalSessionFromDisk?: (forceRefreshQuota?: boolean, maxAgeMs?: number) => Promise<boolean>;
  notifyTrackStarted?: () => void;
}
