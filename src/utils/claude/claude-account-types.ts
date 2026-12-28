import type { ClaudeRateLimitWindow } from "../common/types";
import type { ClaudeExtraUsage } from "./claude-extra-usage";

export interface ClaudeAccount {
  id: string;
  configDir: string;
  profileName: string;
  subscriptionType: string | null;
  rateLimitTier: string | null;
  expiresAt: number | null;
  /** Latest expected end of the stored Claude Code sign-in, in epoch milliseconds. */
  loginExpiresAt?: number | null;
  expired: boolean | null;
  email: string | null;
  organizationName: string | null;
  source: string;
  authenticated?: boolean;
  launcherCommand?: string | null;
}

export interface ClaudeAccountUsageStatus {
  account: ClaudeAccount;
  fiveHour: ClaudeRateLimitWindow | null;
  sevenDay: ClaudeRateLimitWindow | null;
  extraUsage?: ClaudeExtraUsage | null;
  usageFresh: boolean;
  usageFetchedAt: number | null;
  active?: boolean;
  lastUsedAt?: number | null;
  suspended: boolean;
  suspendedProcessCount: number;
  error: string | null;
}
