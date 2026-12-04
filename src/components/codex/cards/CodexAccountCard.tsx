import {
  QuotaRefreshFrame,
  useQuotaRefreshState,
} from "../../common/accounts/QuotaRefreshFeedback";
import React from "react";
import { CodexAccount } from "../../../utils/common/types";
import { formatLastUsed } from "../../../utils/account/account-last-used";
import { normalizeCodexUsageWindows } from "../../../utils/codex/codex-usage-windows";
import { classifyCodexTier, isCodexAccountOAuth } from "../../../utils/codex/codex-tier-summary";
import { buildCodexTierTooltip } from "../../../utils/codex/codex-tier-tooltip";
import { tierBadgeSlug } from "../../../utils/common/accounts/tier-badge-slug";
import { decodeJwtProfile } from "../../../utils/auth/auth";
import { CardDragHandle } from "../../common/CardDragHandle";
import { MonitoredHeartbeatIcon } from "../../common/icons/MonitoredHeartbeatIcon";
import { CodexModelsIcon } from "../CodexIcons";
import { isAccountReauthenticationError } from "../../../utils/account/capture/account-auth-error";
import { isAccountPollingSuspended } from "../../../utils/account/capture/account-poll-suspension";
import { ReauthenticateAccountButton } from "../../common/accounts/ReauthenticateAccountButton";
import { TrackCurrentAccountIcon } from "../../common/dialogs/TrackCurrentAccountIcon";
import { ApplyAccountIcon } from "../../common/icons/ApplyAccountIcon";
import { CodexCardUsageLimits } from "./CodexCardUsageLimits";
import { CodexRenameInput } from "../CodexRenameInput";
import { CodexCardError } from "./CodexCardError";
import { CodexCardDeleteBtn } from "./CodexCardDeleteBtn";
import { CodexCardRefreshBtn } from "./CodexCardRefreshBtn";
import { CodexCardPlan } from "./CodexCardPlan";
import { CodexCardSiwcAction } from "./CodexCardSiwcAction";
import { RoutingAuthorizedSvgIcon } from "../../common/icons/CopySvgIcon";
import type { SiwcAccountView } from "../../../utils/codex/pools/siwc-types";
import { CodexCardCredit } from "./CodexCardCredit";
import { AccountResetCount } from "../../common/accounts/AccountResetCount";
import { AccountQuotaPollingSwitch } from "../../common/accounts/AccountQuotaPollingSwitch";
import {
  resolveCodexAvatarUrl,
  resolveCodexResetCredits,
  codexEmailBaseStyle,
  createCopyEmailHandlers,
} from "./codex-card-helpers";

export interface CodexAccountCardProps {
  account: CodexAccount;
  isSelected: boolean;
  isMonitored: boolean;
  isDragging: boolean;
  currentAppliedId?: string | null;
  cache?: any;
  failedAvatarIds: Set<string>;
  copiedEmailId: string | null;
  rename: any;
  isRefreshing: boolean;
  dragProps: {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
    onPointerMove?: (e: React.PointerEvent<HTMLDivElement>) => void;
    onPointerUp?: (e: React.PointerEvent<HTMLDivElement>) => void;
    onPointerCancel?: () => void;
  };
  onCardClick: () => void;
  onCardDoubleClick: (acc: CodexAccount) => void;
  onAvatarError: (id: string) => void;
  onCopyEmail: (id: string, email: string, targetEl?: HTMLElement) => void;
  onRefresh: (e: React.MouseEvent, acc: CodexAccount) => void;
  onReauthenticate: () => void;
  siwcAccount?: SiwcAccountView | null;
  isSiwcBusy?: boolean;
  isAnySiwcBusy?: boolean;
  onAuthorizeSiwc?: (account: CodexAccount) => void;
  onCopySiwcLink?: (account: CodexAccount) => void;
  onCancelSiwc?: (account: CodexAccount) => void;
  onShowModels: (acc: CodexAccount) => void;
  onApply: (acc: CodexAccount) => void;
  onDelete: (acc: CodexAccount) => void;
  onOpenResets: (e: React.MouseEvent, acc: CodexAccount, cache?: any) => void;
  useCodexModelRouting?: boolean;
}

export const CodexAccountCard: React.FC<CodexAccountCardProps> = ({
  account: acc,
  isSelected,
  isMonitored,
  isDragging,
  currentAppliedId,
  cache,
  failedAvatarIds,
  copiedEmailId,
  rename,
  isRefreshing,
  dragProps,
  onCardClick,
  onCardDoubleClick,
  onAvatarError,
  useCodexModelRouting = false,
  onCopyEmail,
  onRefresh,
  onReauthenticate,
  siwcAccount,
  isSiwcBusy = false,
  isAnySiwcBusy = false,
  onAuthorizeSiwc,
  onCopySiwcLink,
  onCancelSiwc,
  onOpenResets,
  onShowModels,
  onApply,
  onDelete,
}) => {
  const planText = classifyCodexTier(
    cache?.planName ?? acc.lastPlan,
    isCodexAccountOAuth(acc, cache),
  );
  const tierSlug = tierBadgeSlug(planText);
  const tierTooltip = buildCodexTierTooltip(planText);
  const lastUsedText = formatLastUsed(acc.lastUsedAt);
  const { resetCredits, availableResets } = resolveCodexResetCredits(acc, cache);
  const avatarUrl = resolveCodexAvatarUrl(acc.profileUrl, acc.apiKey, decodeJwtProfile);
  const showReauthenticate =
    isAccountPollingSuspended("codex", acc.id) || isAccountReauthenticationError(cache?.error);

  const copyEmailProps = {
    role: "button" as const,
    tabIndex: 0,
    "data-tooltip": copiedEmailId === acc.id ? "Copied" : "Click to copy email",
    ...createCopyEmailHandlers(acc.id, acc.email, onCopyEmail),
  };

  const refreshFeedback = useQuotaRefreshState("codex", acc.id);
  const manualLoading = refreshFeedback?.phase === "loading";

  return (
    <div
      id={`codex-account-${acc.id}`}
      className={`account-card ${isSelected ? "account-card--active" : ""} ${isMonitored ? "monitored" : ""} ${isDragging ? "account-card--dragging" : ""}`}
      data-sortable-account-id={acc.id}
      aria-busy={manualLoading || undefined}
      onClick={onCardClick}
      onDoubleClick={() => onCardDoubleClick(acc)}
    >
      <QuotaRefreshFrame feedback={refreshFeedback} />
      <div className="codex-card-header">
        <CardDragHandle {...dragProps} />
        <div className="codex-card-title-wrap">
          {avatarUrl && !failedAvatarIds.has(acc.id) ? (
            <img
              className="codex-card-avatar"
              src={avatarUrl}
              alt="Avatar"
              referrerPolicy="no-referrer"
              onError={() => onAvatarError(acc.id)}
            />
          ) : (
            <div className="codex-card-avatar">
              {acc.label ? acc.label.charAt(0).toUpperCase() : "C"}
            </div>
          )}
          {isMonitored && <MonitoredHeartbeatIcon />}
          {rename.editingId === acc.id ? (
            <CodexRenameInput rename={rename} account={acc} />
          ) : (
            <span
              className={`codex-label-text${acc.id === currentAppliedId ? " codex-label-text--active" : ""}`}
              onClick={(e) => rename.handleStartRename(acc, e)}
              data-tooltip="Click to rename this account label"
            >
              {acc.label}
            </span>
          )}
          {acc.email && (
            <span className="codex-card-header-email" {...copyEmailProps}>
              {acc.email}
            </span>
          )}
          {planText && (
            <span className="codex-card-tier-badge" data-tier={tierSlug} data-tooltip={tierTooltip}>
              {planText}
            </span>
          )}
        </div>
        <div className="codex-card-header-actions">
          <AccountQuotaPollingSwitch provider="codex" accountId={acc.id} required={isMonitored} />
          <AccountResetCount
            count={availableResets}
            stale={Boolean(resetCredits?.stale)}
            retryAfterAt={resetCredits?.retry_after_at ?? null}
            onClick={availableResets > 0 ? (event) => onOpenResets(event, acc, cache) : undefined}
          />
          {showReauthenticate && (
            <ReauthenticateAccountButton onReauthenticate={onReauthenticate} />
          )}
          <CodexCardRefreshBtn
            account={acc}
            isRefreshing={isRefreshing || manualLoading}
            onRefresh={onRefresh}
          />
          <button
            type="button"
            className="codex-card-models-btn"
            onClick={(e) => {
              e.stopPropagation();
              onShowModels(acc);
            }}
            data-tooltip="Show available models"
            aria-label={`Show available models for ${acc.label}`}
          >
            <CodexModelsIcon />
          </button>
          {acc.id !== currentAppliedId ? (
            <button
              type="button"
              className="card-apply-btn"
              onClick={(e) => {
                e.stopPropagation();
                onApply(acc);
              }}
              data-tooltip="Set this account as the active workspace account"
              aria-label="Set this account as the active workspace account"
            >
              <ApplyAccountIcon />
            </button>
          ) : (
            <span
              className="card-active-badge"
              data-tooltip="This is currently active account at this device"
              aria-label="This is currently active account at this device"
              role="img"
            >
              <TrackCurrentAccountIcon size={12} gradient />
            </span>
          )}
          {useCodexModelRouting && isCodexAccountOAuth(acc, cache) && siwcAccount?.isRoutable && (
            <button
              type="button"
              className="codex-card-routing-ready-btn"
              disabled
              data-tooltip="This account has been already authorized for routing."
              aria-label="This account has been already authorized for routing."
            >
              <RoutingAuthorizedSvgIcon size={11} />
            </button>
          )}
          <CodexCardDeleteBtn account={acc} onDelete={onDelete} />
        </div>
      </div>

      <div className="codex-compact-meta-row">
        {planText && (
          <span className="account-card-plan-badge" data-tier={tierSlug} data-tooltip={tierTooltip}>
            {planText}
          </span>
        )}
        {planText && acc.email && (
          <span className="codex-compact-meta-separator" aria-hidden="true">
            -
          </span>
        )}
        {acc.email && (
          <span className="codex-compact-email" {...copyEmailProps}>
            {acc.email}
          </span>
        )}
        <span className="codex-compact-meta-spacer" />
        {lastUsedText && <span className="codex-compact-last-used">{lastUsedText}</span>}
      </div>

      <div className="codex-card-row">
        <div className="codex-card-info">
          <div className="codex-card-plan-wrap account-card-email-tier-row">
            {planText && (
              <CodexCardPlan planText={planText} tierSlug={tierSlug} tooltip={tierTooltip} />
            )}
            {acc.email && (
              <span
                className="codex-card-email-info"
                {...copyEmailProps}
                style={{ maxWidth: "100%", ...codexEmailBaseStyle }}
              >
                {acc.email}
              </span>
            )}
            <CodexCardCredit credits={cache?.credits} />
          </div>
          <div className="codex-card-meta-stack">
            {lastUsedText && <div className="account-last-used">{lastUsedText}</div>}
          </div>
        </div>

        {cache && !cache.loading && !cache.error && (
          <div className="codex-card-limits">
            <CodexCardUsageLimits
              windows={normalizeCodexUsageWindows(cache.rate_limit)}
              snapshot={cache.snapshot}
              isOAuth={cache.isOAuth}
            />
          </div>
        )}
      </div>

      <CodexCardError error={cache?.error} />
      {useCodexModelRouting && isCodexAccountOAuth(acc, cache) && onAuthorizeSiwc && (
        <CodexCardSiwcAction
          account={acc}
          registration={siwcAccount ?? null}
          busy={isSiwcBusy}
          disableActions={isAnySiwcBusy}
          planText={planText}
          onAuthorize={onAuthorizeSiwc}
          onCopyLink={onCopySiwcLink}
          onCancel={onCancelSiwc}
        />
      )}
    </div>
  );
};
