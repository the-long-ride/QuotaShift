/** Claude extra usage (pay-as-you-go credit) formatting for the account card. */

import type { ClaudeAccountUsageStatus } from "./claude-account-types.js";
import type { ClaudeResetCredits } from "./claude-reset-credits.js";

/** Mirrors the token-free Rust `ClaudeExtraUsage`. */
export interface ClaudeExtraUsage {
  isEnabled: boolean;
  monthlyLimit: number | null;
  usedCredits: number | null;
  utilization: number | null;
}

export const CLAUDE_EXTRA_USAGE_TOOLTIP =
  "Claude monthly extra usage: budget left in Remaining mode, spend/cap in Used mode, or spend if uncapped. Not prepaid credits; the last reported amount may be cached.";

// Match the backend's direct reset-credit observation lifetime.
export const CLAUDE_CLI_EXTRA_USAGE_MAX_AGE_SECS = 7 * 24 * 60 * 60;
const OAUTH_EXTRA_USAGE_MAX_AGE_SECS = 3 * 60 * 60;

/** Pick the same observation for account cards and both hover surfaces. */
export function selectClaudeExtraUsage(
  status: Pick<ClaudeAccountUsageStatus, "extraUsage" | "extraUsageFetchedAt" | "usageFetchedAt">,
  resetCredits?: ClaudeResetCredits | null,
  nowSecs = Math.floor(Date.now() / 1000),
): ClaudeExtraUsage | null | undefined {
  const oauth = resetCredits?.extraUsage;
  const oauthAt = resetCredits?.extraUsageObservedAt;
  const cliAt = status.extraUsageFetchedAt ?? status.usageFetchedAt;
  const cli =
    typeof cliAt === "number" &&
    (!Number.isFinite(cliAt) ||
      cliAt < 0 ||
      cliAt > nowSecs ||
      nowSecs - cliAt > CLAUDE_CLI_EXTRA_USAGE_MAX_AGE_SECS)
      ? null
      : status.extraUsage;
  const currentOAuth =
    oauth &&
    !resetCredits?.stale &&
    typeof oauthAt === "number" &&
    Number.isFinite(oauthAt) &&
    oauthAt >= 0 &&
    oauthAt <= nowSecs &&
    nowSecs - oauthAt < OAUTH_EXTRA_USAGE_MAX_AGE_SECS;
  if (currentOAuth && (!cli || typeof cliAt !== "number" || oauthAt >= cliAt)) {
    // Keep an explicit disabled/exhausted observation; the formatter hides it.
    return oauth;
  }
  return cli ?? oauth;
}

const isAmount = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

/**
 * Amounts arrive in minor units (cents, USD); this is `assumed` from the API shape.
 */
function formatDollars(minorUnits: number): string {
  const dollars = Math.max(0, minorUnits) / 100;
  return `$${dollars.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Card text for extra usage, or null when disabled, absent, exhausted, or with no displayable spend.
 * Remaining mode: `$32.50`. Used mode: `$17.50/$50.00`. No cap: `$17.50`.
 */
export function formatClaudeExtraUsage(
  extra: ClaudeExtraUsage | null | undefined,
  showUsed: boolean,
): string | null {
  if (!extra?.isEnabled) return null;
  const limit = isAmount(extra.monthlyLimit) ? extra.monthlyLimit : null;
  // Enabled with a cap but no used amount yet means nothing was spent: treat it as 0.
  if (!isAmount(extra.usedCredits) && limit === null) return null;
  const used = isAmount(extra.usedCredits) ? extra.usedCredits : 0;
  if (limit === null) return Math.round(used) > 0 ? formatDollars(used) : null;
  const remaining = limit - used;
  // Hide an exhausted cap in either mode, including amounts that round to $0.00.
  if (Math.round(remaining) <= 0) return null;
  if (showUsed) return `${formatDollars(used)}/${formatDollars(limit)}`;
  return formatDollars(remaining);
}

/** Reuse the dashboard's formatter for the hover chip in either display mode. */
export function buildClaudeCreditBadge(extra?: ClaudeExtraUsage | null) {
  const remaining = formatClaudeExtraUsage(extra, false);
  const used = formatClaudeExtraUsage(extra, true);
  return remaining && used
    ? {
        remaining,
        used,
        tooltip: CLAUDE_EXTRA_USAGE_TOOLTIP,
      }
    : null;
}
