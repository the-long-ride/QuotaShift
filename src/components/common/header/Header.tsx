import React, { useState, useEffect } from "react";
import { emitTo } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import logoDarkTheme from "../../../../assets/icons/quota-shift-logo-512.png";
import logoLightTheme from "../../../../assets/icons/quota-shift-logo-dark-512.png";
import {
  UpdateIcon,
  RefreshIcon,
  GearIcon,
  HeaderSearchIcon,
  HeaderSearchClearIcon,
} from "./HeaderIcons";
import { SettingsModal } from "../settings/SettingsModal";
import { ImportFileModal, type ImportKind } from "../dialogs/ImportFileModal";
import { WindowControls } from "./WindowControls";
import { WindowResizeHandles } from "./WindowResizeHandles";
import { QuitButton } from "./QuitButton";
import { BackgroundStatusButton } from "./BackgroundStatusButton";
import { TokenUsageButton } from "./TokenUsageButton";
import { UntrackAllButton } from "./UntrackAllButton";
import { useHeaderWindowActions } from "./useHeaderWindowActions";
import { useMainWindowZoom } from "../../../hooks/desktop/useMainWindowZoom";
import { useShortcutPreferences } from "../../../hooks/desktop/useShortcutPreferences";
import { useHeaderClaudeLowUsage } from "../../../hooks/desktop/useHeaderClaudeLowUsage";
import { formatShortcutDisplay } from "../../../utils/common/settings/shortcuts";
import { resolveDisplayUpdateTag } from "../../../utils/common/update-policy";
import {
  loadTrackedPollIntervalPreference,
  saveTrackedPollIntervalPreference,
  loadIdlePollIntervalPreference,
  saveIdlePollIntervalPreference,
  savePollIntervalPreference,
} from "../../../utils/common/settings/poll-interval";
import {
  UI_ADJUSTMENT_EVENT,
  loadUiAdjustmentPreferences,
  normalizeUiAdjustmentPreferences,
  saveUiAdjustmentPreferences,
  type UiAdjustmentPreferences,
} from "../../../utils/common/ui/ui-adjustment";
import { type HeaderProps } from "./header-types";

export const Header: React.FC<HeaderProps> = ({
  demoPreview = false,
  updateAvailable,
  updateTag,
  isDownloadingUpdate,
  onTriggerUpdate,
  trackedPollInterval: propTrackedPollInterval,
  onTrackedPollIntervalChange: propOnTrackedPollIntervalChange,
  idlePollInterval: propIdlePollInterval,
  onIdlePollIntervalChange: propOnIdlePollIntervalChange,
  pollInterval: _pollInterval,
  onPollIntervalChange: _onPollIntervalChange,
  isRefreshing,
  onRefresh,
  onExportBackup,
  onImportBackup,
  onExportCredentials,
  onImportCredentials,
  isDarkMode,
  onToggleTheme,
  routerStatus,
  poolRoutingBusy,
  enabledModelPoolsCount,
  onTogglePoolRouting,
  onOpenModelRouting,
  keepAliveActive,
  onToggleKeepAlive,
  persistentWorkersEnabled,
  onTogglePersistentWorkers,
  reduceClaudeLowUsageFrequency: propReduceClaudeLowUsage,
  onToggleReduceClaudeLowUsageFrequency: propOnToggleReduceClaudeLowUsage,
  codexModelScanProgress,
  onRescanAllCodexModels,
  displayMode = "taskbar",
  onDisplayModeChange,
  settingsOpen,
  onOpenSettings,
  onCloseSettings,
  searchQuery: propSearchQuery,
  onSearchChange: propOnSearchChange,
  cardLayoutMode,
  onCardLayoutModeChange,
  platformVisibility,
  onPlatformVisibilityChange,
}) => {
  useMainWindowZoom();
  const [importKind, setImportKind] = useState<ImportKind | null>(null);
  const shortcuts = useShortcutPreferences();
  const [internalSearchQuery, setInternalSearchQuery] = useState("");
  const [uiAdjustment, setUiAdjustment] = useState<UiAdjustmentPreferences>(() =>
    loadUiAdjustmentPreferences(),
  );
  const isSearchControlled = propSearchQuery !== undefined;
  const searchQuery = isSearchControlled ? propSearchQuery : internalSearchQuery;
  const win = getCurrentWindow();
  const [trackedPollInterval, setTrackedPollInterval] = useState(() =>
    propTrackedPollInterval !== undefined
      ? propTrackedPollInterval
      : loadTrackedPollIntervalPreference(),
  );
  const [idlePollInterval, setIdlePollInterval] = useState(() =>
    propIdlePollInterval !== undefined ? propIdlePollInterval : loadIdlePollIntervalPreference(),
  );
  const { reduceClaudeLowUsage, handleToggleReduceClaudeLowUsage } = useHeaderClaudeLowUsage(
    propReduceClaudeLowUsage,
    propOnToggleReduceClaudeLowUsage,
  );
  useEffect(() => {
    if (propTrackedPollInterval !== undefined) setTrackedPollInterval(propTrackedPollInterval);
  }, [propTrackedPollInterval]);
  useEffect(() => {
    if (propIdlePollInterval !== undefined) setIdlePollInterval(propIdlePollInterval);
  }, [propIdlePollInterval]);
  useEffect(() => {
    const normalized = normalizeUiAdjustmentPreferences(uiAdjustment);
    if (JSON.stringify(normalized) !== JSON.stringify(uiAdjustment)) {
      setUiAdjustment(normalized);
      return;
    }
    const appTheme = isDarkMode ? "dark" : "light";
    const livePayload = { ...normalized, appTheme };
    saveUiAdjustmentPreferences(normalized);
    void Promise.allSettled([
      emitTo("overlay", UI_ADJUSTMENT_EVENT, livePayload),
      emitTo("overlay-tooltip", UI_ADJUSTMENT_EVENT, livePayload),
      emitTo("taskbar", UI_ADJUSTMENT_EVENT, livePayload),
    ]);
  }, [uiAdjustment, isDarkMode]);
  const handleSearchChange = (val: string) => {
    if (!isSearchControlled) setInternalSearchQuery(val);
    propOnSearchChange?.(val);
  };
  const handleTrackedPollIntervalChange = (val: number) => {
    setTrackedPollInterval(val);
    saveTrackedPollIntervalPreference(val);
    savePollIntervalPreference(val);
    propOnTrackedPollIntervalChange?.(val);
    _onPollIntervalChange?.(val);
  };
  const handleIdlePollIntervalChange = (val: number) => {
    setIdlePollInterval(val);
    saveIdlePollIntervalPreference(val);
    propOnIdlePollIntervalChange?.(val);
  };
  // File drops outside an import zone must never navigate the main webview.
  useEffect(() => {
    const preventFileNavigation = (event: DragEvent) => {
      const transfer = event.dataTransfer;
      if (!transfer?.types.includes("Files") && !transfer?.files.length) return;
      event.preventDefault();
      if (event.type === "dragover" && transfer) transfer.dropEffect = "none";
    };
    window.addEventListener("dragover", preventFileNavigation, true);
    window.addEventListener("drop", preventFileNavigation, true);
    return () => {
      window.removeEventListener("dragover", preventFileNavigation, true);
      window.removeEventListener("drop", preventFileNavigation, true);
    };
  }, []);
  const { handleHeaderMouseDown, handleHeaderDoubleClick } = useHeaderWindowActions(win);
  return (
    <header
      className="app-header"
      onMouseDown={handleHeaderMouseDown}
      onDoubleClick={handleHeaderDoubleClick}
    >
      <div className="header-logo header-drag-region" data-tauri-drag-region>
        <img
          className="logo-icon"
          src={isDarkMode ? logoDarkTheme : logoLightTheme}
          alt=""
          aria-hidden="true"
          draggable={false}
        />
        <span className="app-title" data-tauri-drag-region>
          QuotaShift
        </span>
      </div>
      <div className="header-search">
        <HeaderSearchIcon />
        <input
          type="text"
          className="header-search-input"
          placeholder={`Search accounts... (${formatShortcutDisplay(shortcuts.focusSearch)})`}
          value={searchQuery}
          onChange={(e) => handleSearchChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") handleSearchChange("");
          }}
          spellCheck={false}
          autoComplete="off"
        />
        {searchQuery && (
          <button
            type="button"
            className="header-search-clear"
            onClick={() => handleSearchChange("")}
            data-tooltip="Clear search"
            aria-label="Clear search"
          >
            <HeaderSearchClearIcon />
          </button>
        )}
      </div>
      <div className="header-right">
        {updateAvailable && (
          <button
            className={`update-btn ${isDownloadingUpdate ? "downloading" : ""}`}
            onClick={() => onTriggerUpdate()}
            data-tooltip={
              isDownloadingUpdate
                ? "Downloading update..."
                : `New version ${resolveDisplayUpdateTag(updateTag)} is available. Click to update.`
            }
          >
            <UpdateIcon />
          </button>
        )}
        <UntrackAllButton />
        <button
          className={`refresh-btn ${isRefreshing ? "spinning" : ""}`}
          onClick={onRefresh}
          disabled={isRefreshing}
          data-tooltip="Refresh quota status for all accounts"
          data-shortcut={shortcuts.refreshAll}
        >
          <RefreshIcon />
        </button>
        <button
          className={`gear-menu-btn ${settingsOpen ? "gear-menu-btn--active" : ""}`}
          onClick={onOpenSettings}
          data-tooltip="Settings"
          data-shortcut={shortcuts.openSettings}
        >
          <GearIcon />
        </button>
        <TokenUsageButton demoPreview={demoPreview} />
        <BackgroundStatusButton
          routerStatus={routerStatus}
          poolRoutingBusy={poolRoutingBusy}
          enabledModelPoolsCount={enabledModelPoolsCount}
          onTogglePoolRouting={onTogglePoolRouting}
          onOpenModelRouting={onOpenModelRouting}
        />
        <QuitButton shortcut={shortcuts.quitApp} />
        <div className="window-controls-divider" aria-hidden="true" />
        <WindowControls />
      </div>
      <SettingsModal
        isOpen={settingsOpen}
        onClose={onCloseSettings}
        isDarkMode={isDarkMode}
        onToggleTheme={onToggleTheme}
        trackedPollInterval={trackedPollInterval}
        onTrackedPollIntervalChange={handleTrackedPollIntervalChange}
        idlePollInterval={idlePollInterval}
        onIdlePollIntervalChange={handleIdlePollIntervalChange}
        keepAliveActive={keepAliveActive}
        onToggleKeepAlive={onToggleKeepAlive}
        persistentWorkersEnabled={persistentWorkersEnabled}
        onTogglePersistentWorkers={onTogglePersistentWorkers}
        reduceClaudeLowUsageFrequency={reduceClaudeLowUsage}
        onToggleReduceClaudeLowUsageFrequency={handleToggleReduceClaudeLowUsage}
        displayMode={displayMode}
        onDisplayModeChange={onDisplayModeChange}
        codexModelScanProgress={codexModelScanProgress}
        onRescanAllCodexModels={() => {
          onRescanAllCodexModels();
          onCloseSettings();
        }}
        onExportBackup={() => {
          onExportBackup();
          onCloseSettings();
        }}
        onImportBackup={() => setImportKind("backup")}
        onExportCredentials={() => {
          onExportCredentials?.();
          onCloseSettings();
        }}
        onImportCredentials={onImportCredentials ? () => setImportKind("credentials") : undefined}
        cardLayoutMode={cardLayoutMode}
        onCardLayoutModeChange={onCardLayoutModeChange}
        platformVisibility={platformVisibility}
        onPlatformVisibilityChange={onPlatformVisibilityChange}
        uiAdjustment={uiAdjustment}
        onUiAdjustmentChange={setUiAdjustment}
      />
      {importKind && (
        <ImportFileModal
          key={importKind}
          kind={importKind}
          demoPreview={demoPreview}
          onClose={() => setImportKind(null)}
          onImport={(content) => {
            const handler = importKind === "credentials" ? onImportCredentials : onImportBackup;
            setImportKind(null);
            onCloseSettings();
            handler?.(content);
          }}
        />
      )}
      <WindowResizeHandles />
    </header>
  );
};
