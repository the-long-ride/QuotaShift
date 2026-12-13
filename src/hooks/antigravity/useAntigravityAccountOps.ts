import {
  loadAutoMonitorOnApply,
  loadUnmonitorSameProviderOnApply,
  promoteAppliedAccountToMonitor,
  unmonitorOtherSameProviderAccounts,
} from "../../utils/common/settings/auto-monitor-on-apply";
import { invoke } from "@tauri-apps/api/core";
import type { AntigravityAccount } from "../../utils/common/types";
import { deobfuscate } from "../../utils/auth/auth";
import { markAccountLastUsed, pickBestAntigravityAccount } from "../../utils";
import { saveAntigravityAccounts } from "../../utils/common/backup/app-storage";
import { saveAccountOrder } from "../../utils/account/account-order";
import { extractAntigravitySessionAccount } from "../../utils/antigravity/current-local-session";
import {
  findAntigravityAccountMatch,
  upsertAccountById,
} from "../../utils/account/current-account";
import type { ToastKind } from "../../components/common/Toast";
import {
  buildApplyDialogMessage,
  loadRestartOnSwitch,
} from "../../utils/common/settings/restart-on-switch";
import {
  ANTIGRAVITY_ACTIVE_ID_KEY,
  ANTIGRAVITY_ORDER_KEY,
  OVERLAY_TRACKED_ACCOUNT_ID_KEY,
  OVERLAY_TRACKED_PROVIDER_KEY,
} from "../../utils/common/backup/app-constants";
import {
  loadTrackedList,
  loadMultiTrackEnabled,
  saveTrackedList,
  TRACKED_IDS_CHANGED_EVENT,
} from "../../utils/common/accounts/tracked-accounts";

export interface UseAntigravityAccountOpsParams {
  antigravityAccounts: AntigravityAccount[];
  setAntigravityAccounts: (accs: AntigravityAccount[]) => void;
  activeAntigravityId: string | null;
  setActiveAntigravityId: (id: string | null) => void;
  antigravityUsageCache: Record<string, any>;
  showToast: (message: string, kind?: ToastKind) => void;
  triggerRefresh: (force?: boolean) => Promise<void>;
  handleApplyAccountToLocalSession: (acc: AntigravityAccount) => void;
  syncTrackedIdentityState: (provider: "antigravity" | "codex" | "claude", id: string) => void;
  refreshAntigravityAccountsCloudFirst: (
    accs: AntigravityAccount[],
    force?: boolean,
  ) => Promise<void>;
  setAccountPendingApply: React.Dispatch<
    React.SetStateAction<{
      title: string;
      message: string;
      onConfirm: () => Promise<void> | void;
    } | null>
  >;
  setAccountPendingDelete: React.Dispatch<
    React.SetStateAction<{
      name: string;
      email?: string | null;
      onConfirm: () => Promise<void> | void;
    } | null>
  >;
  setTrackingCurrentProvider: (val: "antigravity" | "codex" | null) => void;
}

export function useAntigravityAccountOps({
  antigravityAccounts,
  setAntigravityAccounts,
  activeAntigravityId,
  setActiveAntigravityId,
  antigravityUsageCache,
  showToast,
  triggerRefresh,
  handleApplyAccountToLocalSession,
  syncTrackedIdentityState,
  refreshAntigravityAccountsCloudFirst,
  setAccountPendingApply,
  setAccountPendingDelete,
  setTrackingCurrentProvider,
}: UseAntigravityAccountOpsParams) {
  const persistAntigravityLastUsed = (id: string, usedAt = Date.now()) => {
    const updated = markAccountLastUsed(antigravityAccounts, id, usedAt);
    if (updated === antigravityAccounts) return;
    saveAntigravityAccounts(updated);
    setAntigravityAccounts(updated);
  };

  const handleApplyAntigravityAccount = async (acc: AntigravityAccount, skipConfirm = false) => {
    const restart = loadRestartOnSwitch();
    const doApply = async () => {
      const switchResult = await invoke<{
        message: string;
        ideRestartError?: string | null;
        cliStopError?: string | null;
        cliOutcomes?: Array<{ method: string; error?: string | null }>;
      }>("switch_antigravity_account", {
        token: deobfuscate(acc.token),
        refreshToken: acc.refreshToken ? deobfuscate(acc.refreshToken) : null,
        profileUrl: acc.profileUrl,
        authMethod: acc.authMethod ?? null,
        unified: acc.unified ?? null,
        email: acc.email,
        restart,
      });
      const restartFailures = restart
        ? [
            switchResult.ideRestartError,
            switchResult.cliStopError,
            ...(switchResult.cliOutcomes ?? [])
              .filter((outcome) => outcome.method === "notRestored" || outcome.error)
              .map((outcome) => outcome.error || "CLI session was not resumed"),
          ].filter((reason): reason is string => Boolean(reason))
        : [];
      showToast(
        restartFailures.length
          ? "Account applied, but restart/CLI restoration was incomplete."
          : switchResult.message,
        restartFailures.length ? "warning" : undefined,
      );
      setActiveAntigravityId(acc.id);
      localStorage.setItem(ANTIGRAVITY_ACTIVE_ID_KEY, acc.id);
      persistAntigravityLastUsed(acc.id);
      handleApplyAccountToLocalSession(acc);
      if (loadAutoMonitorOnApply()) {
        const result = promoteAppliedAccountToMonitor("antigravity", acc.id);
        if (result === "full")
          showToast(
            "Monitoring is full (3 accounts). Untrack an account before applying.",
            "warning",
          );
      } else if (loadUnmonitorSameProviderOnApply()) {
        unmonitorOtherSameProviderAccounts("antigravity", acc.id);
      }
      void triggerRefresh(true);
      // Agent and unattended paths must not report success when the IDE/CLI
      // could not be relaunched, even if the auth file was already updated.
      if (skipConfirm && restartFailures.length) {
        throw new Error("Antigravity restart or CLI restoration was incomplete");
      }
    };
    if (skipConfirm) {
      await doApply();
      return;
    }
    setAccountPendingApply({
      title: "Apply Antigravity Account",
      message: buildApplyDialogMessage(
        "antigravity",
        acc.label || acc.email || "this account",
        restart,
      ),
      onConfirm: doApply,
    });
  };

  const handleDeleteAntigravityAccount = async (acc: AntigravityAccount) => {
    setAccountPendingDelete({
      name: acc.label || "Antigravity",
      email: acc.email || null,
      onConfirm: async () => {
        const matched = acc;
        persistAntigravityLastUsed(matched.id);
        const updated = antigravityAccounts.filter((a) => a.id !== acc.id);
        setAntigravityAccounts(updated);
        saveAntigravityAccounts(updated);
        saveAccountOrder(
          ANTIGRAVITY_ORDER_KEY,
          updated.map((a) => a.id),
        );
        if (activeAntigravityId === acc.id) {
          const nextId = updated[0]?.id ?? null;
          setActiveAntigravityId(nextId);
          if (nextId) localStorage.setItem(ANTIGRAVITY_ACTIVE_ID_KEY, nextId);
          else localStorage.removeItem(ANTIGRAVITY_ACTIVE_ID_KEY);
        }
      },
    });
  };

  const handleSwitchBestAntigravity = async () => {
    const b = pickBestAntigravityAccount(antigravityAccounts, antigravityUsageCache);
    if (b && b.account.id !== activeAntigravityId) await handleApplyAntigravityAccount(b.account);
  };

  const handleTrackCurrentAntigravityAccount = async () => {
    setTrackingCurrentProvider("antigravity");
    try {
      const session = await invoke("read_antigravity_session");
      const candidate = extractAntigravitySessionAccount(session);
      if (!candidate) {
        showToast("No active Antigravity session found in system", "warning");
        return;
      }
      const match = findAntigravityAccountMatch(antigravityAccounts, candidate),
        account: AntigravityAccount = match || { ...candidate, id: `ag-${Date.now()}` };
      if (!match) {
        const updated = upsertAccountById(antigravityAccounts, account);
        saveAntigravityAccounts(updated);
        setAntigravityAccounts(updated);
        saveAccountOrder(
          ANTIGRAVITY_ORDER_KEY,
          updated.map((a) => a.id),
        );
      }
      setActiveAntigravityId(account.id);
      localStorage.setItem(ANTIGRAVITY_ACTIVE_ID_KEY, account.id);
      const isMultiTrack = loadMultiTrackEnabled();
      const currentTracked = loadTrackedList();
      const isAlreadyTracked = currentTracked.some(
        (e) => e.provider === "antigravity" && e.id === account.id,
      );

      if (isMultiTrack) {
        if (loadUnmonitorSameProviderOnApply()) {
          unmonitorOtherSameProviderAccounts("antigravity", account.id);
        }
        if (!isAlreadyTracked) {
          const baseTracked = loadTrackedList();
          const nextList = [...baseTracked, { provider: "antigravity" as const, id: account.id }];
          saveTrackedList(nextList);
          window.dispatchEvent(new CustomEvent(TRACKED_IDS_CHANGED_EVENT));
          await invoke("set_monitored_codex", { info: null });
          await refreshAntigravityAccountsCloudFirst([account], true);
          showToast(`Monitoring Antigravity account: ${account.email || account.label}`);
        }
      } else {
        const hadTracked = currentTracked.length > 0;
        syncTrackedIdentityState("antigravity", account.id);
        localStorage.setItem(OVERLAY_TRACKED_PROVIDER_KEY, "antigravity");
        localStorage.setItem(OVERLAY_TRACKED_ACCOUNT_ID_KEY, account.id);
        await invoke("set_monitored_codex", { info: null });
        await refreshAntigravityAccountsCloudFirst([account], true);
        if (hadTracked) {
          showToast(`Monitoring Antigravity account: ${account.email || account.label}`);
        }
      }
    } catch (e: any) {
      showToast(`Failed to monitor current Antigravity account: ${e?.message || e}`, "error");
    } finally {
      setTrackingCurrentProvider(null);
    }
  };

  return {
    handleApplyAntigravityAccount,
    handleDeleteAntigravityAccount,
    handleSwitchBestAntigravity,
    handleTrackCurrentAntigravityAccount,
    persistAntigravityLastUsed,
  };
}
