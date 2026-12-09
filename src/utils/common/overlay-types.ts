import type { QuotaRefreshFeedback } from "./accounts/quota-refresh-feedback";

export interface OverlayQuotaRow {
  label: string;
  fiveHourPercent: number | null;
  weeklyPercent: number | null;
  fiveHourResetAt?: string | null;
  weeklyResetAt?: string | null;
  fiveHourDisabled?: boolean;
  weeklyDisabled?: boolean;
  /** Plan has no 5-hour window (Free/Plus): only the weekly bar is shown. */
  weeklyOnly?: boolean;
}

export interface OverlaySingleBar {
  label: string;
  percent: number | null;
  resetAt?: string | null;
  disabled?: boolean;
}

export interface OverlayClaudeGuardrails {
  fiveHourEnabled: boolean;
  fiveHourThresholdPct: number;
  weeklyEnabled: boolean;
  weeklyThresholdPct: number;
}

export interface OverlayAccountData {
  provider: "antigravity" | "codex" | "claude";
  accountId?: string | null;
  label: string;
  email?: string | null;
  avatarUrl?: string | null;
  tier?: string | null;
  fiveHourPercent?: number | null;
  weeklyPercent?: number | null;
  fiveHourResetAt?: string | null;
  weeklyResetAt?: string | null;
  singleBars?: OverlaySingleBar[];
  quotaRows?: OverlayQuotaRow[];
  claudeGuardrails?: OverlayClaudeGuardrails;
  loading?: boolean;
  refreshFeedback?: QuotaRefreshFeedback;
  /** Display-only credit labels, in the same units as the matching account card. */
  creditBadge?: { remaining: string; used: string; tooltip: string };
  resetCount?: number | null;
  resetNearestExpiresAt?: string | null;
  /** Other tracked accounts of the same provider (multi-track, max 2 extra). */
  additionalAccounts?: OverlayAccountData[];
}
