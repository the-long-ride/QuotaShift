import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import type {
  AntigravityAccount,
  AntigravityUsageCacheEntry,
  CodexAccount,
  CodexAccountPool,
  FullStatus,
} from "../../utils/common/types";
import { reconcileCodexPools } from "../../utils";
import {
  loadCodexAccounts,
  loadCodexPools,
  loadCodexModelPoolsV2,
  saveCodexPools,
  loadAntigravityAccounts,
} from "../../utils/common/backup/app-storage";
import { loadPollIntervalPreference } from "../../utils/common/settings/poll-interval";
import { scheduledQuotaAccounts } from "../../utils/common/accounts/quota-polling";
import type { ToastKind } from "../../components/common/Toast";
import type { PlatformVisibility } from "../../utils/common/ui/platform-visibility";
import { useAppUpdateCheck } from "./useAppUpdateCheck";
import { useAppEventListeners } from "./useAppEventListeners";
import { buildInitialMonitoredCodexInfo } from "../../utils/codex/account/codex-tray-state";
import {
  OVERLAY_TRACKED_ACCOUNT_ID_KEY,
  CODEX_POOL_ROUTING_KEY,
  OVERLAY_TRACKED_PROVIDER_KEY,
} from "../../utils/common/backup/app-constants";

export interface UseAppSessionBootstrapParams {
  activeCodexId: string | null;
  setPoolRoutingEnabled: (val: boolean) => void;
  pollInterval: number;
  idlePollInterval: number;
  platformVisibility: PlatformVisibility;
  setActiveCodexPoolId: (id: string | null) => void;
  setCodexPools: (pools: CodexAccountPool[]) => void;
  setAntigravityUsageCache: React.Dispatch<
    React.SetStateAction<Record<string, AntigravityUsageCacheEntry>>
  >;
  setAntigravityAccounts: (accounts: AntigravityAccount[]) => void;
  setCodexAccounts: (accounts: CodexAccount[]) => void;
  updateLocalSessionFromStatus: (status: any) => void;
  syncLocalSessionFromDisk: () => Promise<unknown>;
  refreshAllQuotaManually?: (
    visibility: PlatformVisibility,
    antigravityAccounts: AntigravityAccount[],
    codexAccounts: CodexAccount[],
    localReady: Promise<void>,
  ) => Promise<void>;
  refreshAntigravityAccountsCloudFirst: (
    accs: AntigravityAccount[],
    force?: boolean,
  ) => Promise<void>;
  fetchAccountUsage: (account: CodexAccount, force?: boolean) => Promise<any>;
  refreshTrackedAccountOnly: (payload: any) => Promise<void>;
  setActiveTab: (tab: "antigravity" | "codex" | "claude") => void;
  overlayEnabled: boolean;
  showToast: (message: string, kind?: ToastKind) => void;
  lastFullStatus?: FullStatus | null;
  setLastFullStatus?: (status: FullStatus | null) => void;
  onClearSearch?: () => void;
}

export function useAppSessionBootstrap({
  activeCodexId,
  setPoolRoutingEnabled,
  pollInterval,
  idlePollInterval,
  platformVisibility,
  setActiveCodexPoolId,
  setCodexPools,
  setAntigravityUsageCache,
  setAntigravityAccounts,
  setCodexAccounts,
  updateLocalSessionFromStatus,
  syncLocalSessionFromDisk,
  refreshAllQuotaManually,
  refreshAntigravityAccountsCloudFirst,
  fetchAccountUsage,
  refreshTrackedAccountOnly,
  setActiveTab,
  overlayEnabled,
  showToast,
  lastFullStatus: externalLastFullStatus,
  setLastFullStatus: setExternalLastFullStatus,
  onClearSearch,
}: UseAppSessionBootstrapParams) {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [internalLastFullStatus, setInternalLastFullStatus] = useState<any>(null);
  const lastFullStatus =
    externalLastFullStatus !== undefined ? externalLastFullStatus : internalLastFullStatus;
  const setLastFullStatus = setExternalLastFullStatus || setInternalLastFullStatus;
  const {
    updateAvailable,
    updateTag,
    updatePromptOpen,
    setUpdatePromptOpen,
    checkForUpdates,
    handleCheckUpdate,
    handleDownloadUpdate,
  } = useAppUpdateCheck();
  useAppEventListeners({
    setLastFullStatus,
    updateLocalSessionFromStatus,
    fetchAccountUsage,
    pollInterval,
    idlePollInterval,
    platformVisibility,
    refreshAntigravityAccountsCloudFirst,
    setActiveTab,
    setAntigravityUsageCache,
    refreshTrackedAccountOnly,
    setAntigravityAccounts,
    setCodexAccounts,
    onClearSearch,
  });
  const triggerRefresh = async (force = false, manual = false) => {
    setIsRefreshing(true);
    try {
      const status = invoke<any>("force_refresh").then((s) => {
        if (!s) return;
        setLastFullStatus(s);
        updateLocalSessionFromStatus(s);
      });
      const allAccounts =
        manual && refreshAllQuotaManually
          ? refreshAllQuotaManually(
              platformVisibility,
              loadAntigravityAccounts(),
              loadCodexAccounts(),
              status,
            )
          : null;
      if (allAccounts) await Promise.allSettled([status, allAccounts]);
      await status;
      if (!allAccounts && platformVisibility.antigravity) {
        await syncLocalSessionFromDisk();
        await refreshAntigravityAccountsCloudFirst(loadAntigravityAccounts(), true);
      }
      checkForUpdates();
      if (!allAccounts && platformVisibility.codex) {
        await Promise.all(loadCodexAccounts().map((acc) => fetchAccountUsage(acc, force)));
      }
    } catch (e) {
      console.error("Refresh error:", e);
    } finally {
      setIsRefreshing(false);
    }
  };
  useEffect(() => {
    const cxAccounts = loadCodexAccounts();
    const cxPools = reconcileCodexPools(loadCodexPools(), cxAccounts);
    saveCodexPools(cxPools);
    setCodexPools(cxPools);
    // The V1 selected pool is only a migration input. Routing now uses every enabled V2 pool.
    setActiveCodexPoolId(null);
    const anyEnabled = loadCodexModelPoolsV2(localStorage, cxAccounts).some((p) => p.enabled);
    if (localStorage.getItem(CODEX_POOL_ROUTING_KEY) === "true") {
      if (anyEnabled) {
        setPoolRoutingEnabled(true);
      } else {
        localStorage.setItem(CODEX_POOL_ROUTING_KEY, "false");
        showToast("Pool Routing was disabled because no Model Pools are enabled", "warning");
      }
    }
    const initialPollInterval = loadPollIntervalPreference();
    invoke("set_poll_interval", { seconds: initialPollInterval }).catch(console.warn);
    const savedTrackedProvider = localStorage.getItem(OVERLAY_TRACKED_PROVIDER_KEY);
    const savedTrackedAccountId = localStorage.getItem(OVERLAY_TRACKED_ACCOUNT_ID_KEY);
    if (savedTrackedProvider === "codex") {
      const accountId = savedTrackedAccountId || activeCodexId || cxAccounts[0]?.id || null;
      const info = buildInitialMonitoredCodexInfo(cxAccounts, accountId);
      if (info) invoke("set_monitored_codex", { info }).catch(console.warn);
    } else if (savedTrackedProvider === "antigravity" || savedTrackedProvider === "claude") {
      invoke("set_monitored_codex", { info: null }).catch(console.warn);
    }
    if (platformVisibility.codex) {
      Promise.all(
        scheduledQuotaAccounts("codex", cxAccounts).map((acc) => fetchAccountUsage(acc)),
      ).catch(console.error);
    }
    if (platformVisibility.antigravity) {
      const agAccounts = loadAntigravityAccounts();
      const pollAccounts = scheduledQuotaAccounts("antigravity", agAccounts);
      pollAccounts.forEach((acc) => {
        setAntigravityUsageCache((p) => ({
          ...p,
          [acc.id]: {
            ...p[acc.id],
            loading: true,
            exactState: "idle",
            workerMessage: "Refreshing quota summary",
          },
        }));
      });
      setTimeout(() => {
        refreshAntigravityAccountsCloudFirst(pollAccounts, false).catch(console.error);
      }, 0);
    }
    checkForUpdates();
  }, []);

  useEffect(() => {
    if (overlayEnabled) invoke("set_overlay_visible", { visible: true }).catch(() => {});
  }, [overlayEnabled]);

  return {
    updateAvailable,
    updateTag,
    updatePromptOpen,
    setUpdatePromptOpen,
    isRefreshing,
    lastFullStatus,
    checkForUpdates,
    handleCheckUpdate,
    handleDownloadUpdate,
    triggerRefresh,
  };
}
