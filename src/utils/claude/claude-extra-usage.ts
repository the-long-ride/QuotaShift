/** Claude extra usage (pay-as-you-go credit) formatting for the account card. */

/** Mirrors the token-free Rust `ClaudeExtraUsage`. */
export interface ClaudeExtraUsage {
  isEnabled: boolean;
  monthlyLimit: number | null;
  usedCredits: number | null;
  utilization: number | null;
}

export const CLAUDE_EXTRA_USAGE_TOOLTIP = "Claude extra usage this month";

const isAmount = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

/**
 * Amounts arrive in minor units (cents, USD); this is `assumed` from the API shape.
 * `whole` drops a trailing `.00` (used for the cap, e.g. `$50`).
 */
function formatDollars(minorUnits: number, whole = false): string {
  const dollars = Math.max(0, minorUnits) / 100;
  const isWhole = Number.isInteger(dollars);
  return `$${dollars.toLocaleString("en-US", {
    minimumFractionDigits: whole && isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

/** Remaining monthly extra-usage budget, using the same USD assumption as the account card. */
export function claudeExtraUsageRemainingUsd(extra?: ClaudeExtraUsage | null): number | null {
  if (!extra?.isEnabled) return null;
  const { monthlyLimit, usedCredits } = extra;
  if (!isAmount(monthlyLimit) || monthlyLimit < 0 || !isAmount(usedCredits) || usedCredits < 0) {
    return null;
  }
  return Math.max(0, monthlyLimit - usedCredits) / 100;
}

/**
 * Card text for extra usage, or null when it is absent, disabled or has neither a cap nor a used amount.
 * Remaining mode: `$32.50 left`. Used mode: `$17.50 / $50 used`. No cap: `$17.50 used`.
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
  if (limit === null) return `${formatDollars(used)} used`;
  if (showUsed) return `${formatDollars(used)} / ${formatDollars(limit, true)} used`;
  return `${formatDollars(limit - used)} left`;
}
