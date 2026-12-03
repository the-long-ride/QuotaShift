import React, { useState, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useGlobalShortcuts } from "./utils/common/settings/use-global-shortcuts";
import { savePersistentWorkerPreference } from "./utils";
import { CODEX_ACTIVE_ID_KEY } from "./utils/common/backup/app-constants";
import {
  sanitizePollInterval,
  savePollIntervalPreference,
  saveIdlePollIntervalPreference,
} from "./utils/common/settings/poll-interval";
import { useCardLayoutMode } from "./hooks/desktop/useCardLayoutMode";
import { useAppInAppShortcuts } from "./hooks/app/useAppInAppShortcuts";
import { Header } from "./components/common/header/Header";
import { AntigravityTab } from "./components/antigravity/AntigravityTab";
import { CodexTab } from "./components/codex/CodexTab";
import { ClaudeTab } from "./components/claude/ClaudeTab";
import { Toast, ToastKind, ToastMessage } from "./components/common/Toast";
import { APP_TOAST_EVENT } from "./utils/common/app-toast";
import { Tooltip } from "./components/common/Tooltip";
import { useAppCoordinator } from "./hooks/app/useAppCoordinator";
import { AppModals } from "./components/app/AppModals";
import { AppTabBar } from "./components/app/AppTabBar";
import { provideQuotaRefreshFeedback } from "./components/common/accounts/QuotaRefreshFeedback";
import { useApplyAccountRequest } from "./hooks/app/tracking/useApplyAccountRequest";
export const App: React.FC = () => {
  const [searchQuery, setSearchQuery] = useState("");
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const { cardLayoutMode, handleCardLayoutModeChange } = useCardLayoutMode();
  const showToast = useCallback((message: string, kind: ToastKind = "info") => {
    setToast({ id: Date.now(), message, kind, durationMs: 3000 });
  }, []);

  React.useEffect(() => {
    const handleToastEvent = (event: Event) => {
      const customEvent = event as CustomEvent<{ message: string; kind?: ToastKind }>;
      if (customEvent.detail?.message) {
        showToast(customEvent.detail.message, customEvent.detail.kind ?? "info");
      }
    };
    window.addEventListener(APP_TOAST_EVENT, handleToastEvent);
    return () => window.removeEventListener(APP_TOAST_EVENT, handleToastEvent);
  }, [showToast]);
  const handleClearSearch = useCallback(() => setSearchQuery(""), []);
  const coord = useAppCoordinator(showToast, handleClearSearch);
  const shortcutUi = useAppInAppShortcuts(coord, cardLayoutMode, handleCardLayoutModeChange);
  const {
    activeTab,
    setActiveTab,
    antigravityAccounts,
    activeAntigravityId,
    codexAccounts,
    activeCodexId,
    setActiveCodexId,
    codexPools,
    activeCodexPoolId,
    persistentWorkers,
    setPersistentWorkers,
    pollInterval,
    setPollInterval,
    idlePollInterval,
    setIdlePollInterval,
    platformVisibility,
    handlePlatformVisibilityChange,
    handleRenameAntigravity,
    handleRenameCodex,
    handleReorderAntigravity,
    handleReorderCodex,
    setAddAgOpen,
    setReauthAgAccount,
    setIsCodexModalOpen,
    setReauthCodexAccount,
    setPoolModalOpen,
    setEditingPool,
    themeAndOverlay,
    claudeMonitor,
    codexModelScan,
    codexRouter,
    localSession,
    usageAndOverlay,
    accountOps,
    backups,
    bootstrap,
  } = coord;
  const { poolRoutingEnabled, poolRoutingBusy, routerStatus, handleToggleCodexPoolRouting } =
    codexRouter;
  const {
    handleDeleteCodexPool,
    handleActivateCodexPool,
    handleDeleteCodexAccount,
    handleApplyCodexAccount,
    handleTrackCurrentCodexAccount,
    handleSwitchBestCodex,
    trackingCurrentProvider,
  } = accountOps;
  const {
    codexModelScanProgress,
    handleRescanAllCodexModels,
    codexModelCache,
    fetchCodexModelCatalog,
  } = codexModelScan;
  const {
    claudeMonitorStatus,
    claudeAccountStatuses,
    claudePollIntervalSecs,
    handleClaudePollIntervalChange,
    claudeStopThresholdPct,
    handleClaudeStopThresholdChange,
    claudeAutoStopArmed,
    handleResumeClaudeAccount,
    refreshingClaudeAccountIds,
    handleReorderClaudeAccounts,
    handleRenameClaudeAccount,
  } = claudeMonitor;
  const handleTogglePersistentWorkers = async () => {
    const next = !persistentWorkers;
    setPersistentWorkers(next);
    savePersistentWorkerPreference(next);
  };
  const handlePollIntervalChange = async (val: number) => {
    const sanitized = sanitizePollInterval(val);
    savePollIntervalPreference(sanitized);
    setPollInterval(sanitized);
    await invoke("set_poll_interval", { seconds: sanitized });
  };
  const handleIdlePollIntervalChange = (val: number) => {
    const sanitized = sanitizePollInterval(val);
    saveIdlePollIntervalPreference(sanitized);
    setIdlePollInterval(sanitized);
  };
  const {
    isDarkMode,
    handleToggleTheme,
    keepAliveActive,
    handleToggleKeepAlive,
    displayMode,
    handleDisplayModeChange,
    handleToggleOverlay,
  } = themeAndOverlay;
  useApplyAccountRequest({
    antigravityAccounts,
    codexAccounts,
    applyAntigravity: accountOps.handleApplyAntigravityAccount,
    applyCodex: handleApplyCodexAccount,
  });
  useGlobalShortcuts(handleToggleOverlay, () => bootstrap.triggerRefresh(true, true));
  const { trackedAccountId, trackedProvider, handleTrackClaude } = usageAndOverlay;

  const app = (
    <div className="app-container" data-card-mode={cardLayoutMode}>
      <Header
        updateAvailable={bootstrap.updateAvailable}
        updateTag={bootstrap.updateTag}
        isDownloadingUpdate={false}
        onTriggerUpdate={() => bootstrap.handleCheckUpdate()}
        pollInterval={pollInterval}
        onPollIntervalChange={handlePollIntervalChange}
        trackedPollInterval={pollInterval}
        onTrackedPollIntervalChange={handlePollIntervalChange}
        idlePollInterval={idlePollInterval}
        onIdlePollIntervalChange={handleIdlePollIntervalChange}
        isRefreshing={bootstrap.isRefreshing}
        onRefresh={() => bootstrap.triggerRefresh(true, true)}
        onExportBackup={backups.handleExportBackup}
        onImportBackup={backups.handleImportBackup}
        onExportCredentials={backups.handleExportCredentials}
        onImportCredentials={backups.handleImportCredentials}
        isDarkMode={isDarkMode}
        onToggleTheme={handleToggleTheme}
        routerStatus={routerStatus}
        poolRoutingBusy={poolRoutingBusy}
        enabledModelPoolsCount={(coord.modelPoolsV2 ?? []).filter((p) => p.enabled).length}
        onTogglePoolRouting={handleToggleCodexPoolRouting}
        onOpenModelRouting={coord.handleOpenModelRouting}
        keepAliveActive={keepAliveActive}
        onToggleKeepAlive={handleToggleKeepAlive}
        persistentWorkersEnabled={persistentWorkers}
        onTogglePersistentWorkers={handleTogglePersistentWorkers}
        codexModelScanProgress={codexModelScanProgress}
        onRescanAllCodexModels={handleRescanAllCodexModels}
        displayMode={displayMode}
        onDisplayModeChange={handleDisplayModeChange}
        settingsOpen={shortcutUi.settingsOpen}
        onOpenSettings={shortcutUi.onOpenSettings}
        onCloseSettings={shortcutUi.onCloseSettings}
        cardLayoutMode={cardLayoutMode}
        onCardLayoutModeChange={handleCardLayoutModeChange}
        platformVisibility={platformVisibility}
        onPlatformVisibilityChange={handlePlatformVisibilityChange}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
      />
      <AppTabBar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        platformVisibility={platformVisibility}
      />
      {platformVisibility[activeTab] &&
        (activeTab === "antigravity" ? (
          <AntigravityTab
            accounts={antigravityAccounts}
            activeId={activeAntigravityId}
            appliedId={activeAntigravityId}
            trackedAccountId={trackedAccountId}
            trackedAccountIds={usageAndOverlay.trackedIds.antigravity}
            trackedProvider={trackedProvider}
            lastFullStatus={bootstrap.lastFullStatus}
            localSession={localSession.localAntigravitySession}
            antigravityUsageCache={usageAndOverlay.antigravityUsageCache}
            onApply={accountOps.handleApplyAntigravityAccount}
            onDelete={accountOps.handleDeleteAntigravityAccount}
            onRename={handleRenameAntigravity}
            onTrack={usageAndOverlay.handleTrackAntigravityAccount}
            onTrackCurrentAccount={accountOps.handleTrackCurrentAntigravityAccount}
            isTrackingCurrentAccount={accountOps.trackingCurrentProvider === "antigravity"}
            onRefreshQuota={usageAndOverlay.refreshAntigravityQuota}
            onSwitchBest={accountOps.handleSwitchBestAntigravity}
            onReorder={handleReorderAntigravity}
            onAddAccountClick={() => setAddAgOpen(true)}
            onReauthenticateAccount={(acc) => {
              setReauthAgAccount(acc);
              setAddAgOpen(true);
            }}
            searchQuery={searchQuery}
          />
        ) : activeTab === "codex" ? (
          <CodexTab
            accounts={codexAccounts}
            activeId={activeCodexId}
            appliedId={activeCodexId}
            trackedAccountId={trackedAccountId}
            trackedAccountIds={usageAndOverlay.trackedIds.codex}
            trackedProvider={trackedProvider}
            lastFullStatus={bootstrap.lastFullStatus}
            codexUsageCache={usageAndOverlay.codexUsageCache}
            pools={codexPools}
            modelPoolsV2={coord.modelPoolsV2}
            onChangeModelPoolsV2={coord.updateModelPoolsV2}
            activePoolId={activeCodexPoolId}
            onApply={(acc) => handleApplyCodexAccount(acc)}
            onDelete={handleDeleteCodexAccount}
            onRename={handleRenameCodex}
            onTrack={usageAndOverlay.handleTrackCodexAccount}
            onTrackCurrentAccount={handleTrackCurrentCodexAccount}
            isTrackingCurrentAccount={trackingCurrentProvider === "codex"}
            onSelect={(acc) => {
              setActiveCodexId(acc.id);
              localStorage.setItem(CODEX_ACTIVE_ID_KEY, acc.id);
            }}
            onRefresh={usageAndOverlay.refreshCodexQuota}
            onSwitchBest={handleSwitchBestCodex}
            onReorder={handleReorderCodex}
            onAddAccountClick={() => setIsCodexModalOpen(true)}
            onReauthenticateAccount={(acc) => {
              setReauthCodexAccount(acc);
              setIsCodexModalOpen(true);
            }}
            onNewPool={() => {
              setEditingPool(null);
              setPoolModalOpen(true);
            }}
            onEditPool={(p) => {
              setEditingPool(p);
              setPoolModalOpen(true);
            }}
            onDeletePool={handleDeleteCodexPool}
            onActivatePool={handleActivateCodexPool}
            poolRoutingEnabled={poolRoutingEnabled}
            poolRoutingBusy={poolRoutingBusy}
            routerStatus={routerStatus}
            onTogglePoolRouting={handleToggleCodexPoolRouting}
            codexModelCache={codexModelCache}
            onRescanModels={async (account) => {
              await fetchCodexModelCatalog(account, true);
            }}
            searchQuery={searchQuery}
            codexSection={coord.codexSection}
            onCodexSectionChange={coord.setCodexSection}
            showToast={showToast}
          />
        ) : (
          <ClaudeTab
            status={claudeMonitorStatus}
            modelPoolsV2={coord.modelPoolsV2}
            accountStatuses={claudeAccountStatuses}
            resetCreditsByAccountId={usageAndOverlay.resetCreditsByAccountId}
            trackedAccountId={trackedAccountId}
            trackedAccountIds={usageAndOverlay.trackedIds.claude}
            refreshingAccountIds={refreshingClaudeAccountIds}
            onRefreshAccount={usageAndOverlay.refreshClaudeQuota}
            onResumeAccount={handleResumeClaudeAccount}
            onReorder={handleReorderClaudeAccounts}
            onRenameAccount={handleRenameClaudeAccount}
            isTracked={trackedProvider === "claude"}
            guardrailsActive={claudeAutoStopArmed}
            onTrackClaudeAccount={handleTrackClaude}
            onTrackCurrentAccount={() =>
              claudeMonitor
                .handleResolveCurrentClaudeAccount()
                .then((account) => (account ? handleTrackClaude(account) : undefined))
            }
            isTrackingCurrentAccount={claudeMonitor.isResolvingCurrentClaudeAccount}
            onAddProfilePath={claudeMonitor.handleAddClaudeProfilePath}
            onRescanProfiles={() => {
              void claudeMonitor.refreshClaudeAccountStatuses(true);
            }}
            addAccountRequestId={shortcutUi.claudeAddRequestId}
            searchQuery={searchQuery}
            claudePollIntervalSecs={claudePollIntervalSecs}
            onClaudePollIntervalChange={handleClaudePollIntervalChange}
            claudeStopThresholdPct={claudeStopThresholdPct}
            onClaudeStopThresholdChange={handleClaudeStopThresholdChange}
            autoStopArmed={claudeAutoStopArmed}
          />
        ))}
      <AppModals coord={coord} showToast={showToast} />
      {toast && <Toast toast={toast} onDismiss={() => setToast(null)} />}
      <Tooltip />
    </div>
  );
  return provideQuotaRefreshFeedback(app, usageAndOverlay.refreshFeedback);
};
