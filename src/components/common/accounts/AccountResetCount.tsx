import React from "react";
import {
  formatResetCount,
  formatRetryAfterTime,
} from "../../../utils/common/ui/format-reset-count";
import { ResetGiftIcon } from "../icons/ResetGiftIcon";

interface AccountResetCountProps {
  count: number | null | undefined;
  stale?: boolean;
  retryAfterAt?: number | null;
  tooltip?: string;
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
}

/** Reset-credit pill shown beside the quota switch; clicking it opens the reset list. */
export const AccountResetCount: React.FC<AccountResetCountProps> = ({
  count,
  stale = false,
  retryAfterAt,
  tooltip,
  onClick,
}) => {
  // Nothing to show (or click) without an available reset.
  if (count == null || count <= 0) return null;

  const label = formatResetCount(count);
  const content = (
    <>
      <ResetGiftIcon size={14} className="account-reset-count-icon" />
      <span>{count}</span>
    </>
  );
  const retryTime = formatRetryAfterTime(retryAfterAt);
  const detailHint = onClick ? "\nClick to see detail" : "";
  const customTooltip =
    tooltip ??
    (stale
      ? retryTime
        ? `Cached reset count (rate limited · retries after ${retryTime})${detailHint}`
        : `Cached reset count (refresh rate limited)${detailHint}`
      : null);
  const staleClass = stale ? " account-reset-count--stale" : "";

  if (!onClick) {
    return (
      <span
        className={`account-reset-count${staleClass}`}
        data-tooltip={customTooltip ?? undefined}
        aria-label={label}
      >
        {content}
      </span>
    );
  }

  return (
    <button
      type="button"
      className={`account-reset-count account-reset-count--action${staleClass}`}
      onClick={(event) => {
        event.stopPropagation();
        onClick(event);
      }}
      data-tooltip={customTooltip ?? "Click to see detail"}
      aria-label={`View details for ${label}`}
    >
      {content}
    </button>
  );
};
