import React from "react";
import type { CodexAccount } from "../../../utils/common/types";
import type { CodexTierSummary } from "../../../utils/codex/codex-tier-summary";
import { sortCodexAccountIds } from "../../../utils/account/capture/account-sort";
import { AccountSortMenu } from "../../common/accounts/AccountSortMenu";
import { AccountTierSummary } from "../../common/accounts/AccountTierSummary";
import { TrackCurrentAccountIcon } from "../../common/dialogs/TrackCurrentAccountIcon";
import { CodexAddIcon, CodexBestIcon } from "../CodexIcons";
import { useShortcutPreferences } from "../../../hooks/desktop/useShortcutPreferences";

export const CodexAccountBar: React.FC<{
  accounts: CodexAccount[];
  usageCache: Record<string, any>;
  tierSummary: CodexTierSummary;
  selectedTier?: string | null;
  onTierToggle?: (tier: string) => void;
  onAddAccountClick: () => void;
  onTrackCurrentAccount?: () => void | Promise<void>;
  isTrackingCurrentAccount?: boolean;
  onSwitchBest: () => void;
  onReorder: (orderedIds: string[]) => void;
  onCliPoolsClick?: () => void;
}> = ({
  accounts,
  usageCache,
  tierSummary,
  selectedTier,
  onTierToggle,
  onAddAccountClick,
  onTrackCurrentAccount,
  isTrackingCurrentAccount,
  onSwitchBest,
  onReorder,
  onCliPoolsClick,
}) => {
  const shortcuts = useShortcutPreferences();
  return (
    <div className="account-bar">
      <AccountTierSummary
        total={tierSummary.total}
        badges={tierSummary.badges}
        totalTooltip="Total Codex accounts"
        selectedTier={selectedTier}
        onTierToggle={onTierToggle}
      />
      <div className="account-bar-actions">
        <button
          className="account-action-btn account-action-btn--add"
          onClick={onAddAccountClick}
          data-tooltip="Connect and add a new Codex account"
          data-shortcut={shortcuts.addAccount}
        >
          <CodexAddIcon />
          Add Account
        </button>
        {onCliPoolsClick && (
          <button
            type="button"
            className="account-action-btn"
            onClick={onCliPoolsClick}
            data-tooltip="Manage Codex CLI account rotation pools"
          >
            CLI Pools
          </button>
        )}
        {onTrackCurrentAccount && (
          <button
            type="button"
            className="account-action-btn account-action-btn--icon-only"
            onClick={onTrackCurrentAccount}
            disabled={isTrackingCurrentAccount}
            aria-label="Monitor Current Account"
            data-tooltip="Monitor the account currently active in the local ChatGPT Codex session"
          >
            <TrackCurrentAccountIcon />
          </button>
        )}
        {accounts.length >= 2 && (
          <button
            className="account-action-btn"
            onClick={onSwitchBest}
            data-tooltip="Switch to the Codex account with the highest remaining quota"
          >
            <CodexBestIcon />
            Best
          </button>
        )}
        <AccountSortMenu
          provider="codex"
          disabled={accounts.length < 2}
          onSort={(field, direction) =>
            onReorder(sortCodexAccountIds(accounts, usageCache, field, direction))
          }
        />
      </div>
    </div>
  );
};
