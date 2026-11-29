import type { ClaudeAccountUsageStatus } from "./claude-account-types.js";

export type ClaudeTier = "FREE" | "PRO" | "MAX" | "TEAM" | "ENTERPRISE" | "OTHER";

export type ClaudeDisplayTier =
  "FREE" | "PRO" | "Max 5x" | "Max 20x" | "MAX" | "STD" | "PRE" | "TEAM" | "ENTERPRISE" | "OTHER";

export const CLAUDE_TIERS: readonly ClaudeTier[] = [
  "FREE",
  "PRO",
  "MAX",
  "TEAM",
  "ENTERPRISE",
  "OTHER",
] as const;

export function classifyClaudeTier(raw: string | null | undefined): ClaudeTier {
  const lower = raw?.trim().toLowerCase() ?? "";
  if (!lower) return "OTHER";
  if (lower.includes("max")) return "MAX";
  if (lower.includes("enterprise") || lower.includes("edu") || lower.includes("education")) {
    return "ENTERPRISE";
  }
  if (lower.includes("team") || lower.includes("business")) return "TEAM";
  if (lower.includes("pro")) return "PRO";
  if (lower.includes("free")) return "FREE";
  return "OTHER";
}

/**
 * Resolves the display tier badge for Claude accounts using both `subscriptionType`
 * and `rateLimitTier`. Resolves Team seats to `PRE` when premium signals appear
 * and defaults standard/unspecified Team seats to `STD`.
 */
export function resolveClaudeDisplayTier(
  subscriptionType?: string | null,
  rateLimitTier?: string | null,
): ClaudeDisplayTier {
  const source = subscriptionType || rateLimitTier;
  const label = source?.trim().toUpperCase();
  // Overlay and taskbar payloads may already carry a resolved Team seat label.
  if (label === "STD" || label === "PRE") return label;

  const canonical = classifyClaudeTier(source);
  const combined = [subscriptionType, rateLimitTier].filter(Boolean).join(" ").toLowerCase();

  if (canonical === "MAX") {
    if (/(?:x[_\s-]*20|20[_\s-]*x)/i.test(combined)) return "Max 20x";
    if (/(?:x[_\s-]*5|5[_\s-]*x)/i.test(combined)) return "Max 5x";
    return "MAX";
  }

  if (canonical === "TEAM") {
    if (
      /(?:max[_\s-]*5x|max[_\s-]*20x|(?:^|[_\s-])(?:5x|20x)(?:$|[_\s-])|premium|\bpre\b)/i.test(
        combined,
      )
    ) {
      return "PRE";
    }
    return "STD";
  }

  return canonical;
}

/** Badge order for the tab summary; matches the labels the account cards show. */
export const CLAUDE_DISPLAY_TIERS: readonly ClaudeDisplayTier[] = [
  "FREE",
  "PRO",
  "Max 5x",
  "Max 20x",
  "MAX",
  "STD",
  "PRE",
  "TEAM",
  "ENTERPRISE",
  "OTHER",
] as const;

/** The badge an account card shows; the tab summary and tier filter use the same value. */
export function claudeAccountDisplayTier(status: ClaudeAccountUsageStatus): ClaudeDisplayTier {
  return resolveClaudeDisplayTier(status.account.subscriptionType, status.account.rateLimitTier);
}

export interface ClaudeTierBadgeItem {
  tier: ClaudeDisplayTier;
  count: number;
}

export interface ClaudeTierSummary {
  total: number;
  counts: Record<ClaudeDisplayTier, number>;
  badges: ClaudeTierBadgeItem[];
}

export function computeClaudeTierSummary(
  statuses: ClaudeAccountUsageStatus[] = [],
): ClaudeTierSummary {
  const counts = Object.fromEntries(CLAUDE_DISPLAY_TIERS.map((tier) => [tier, 0])) as Record<
    ClaudeDisplayTier,
    number
  >;

  for (const status of statuses) {
    counts[claudeAccountDisplayTier(status)]++;
  }

  const badges = CLAUDE_DISPLAY_TIERS.filter((tier) => counts[tier] > 0).map((tier) => ({
    tier,
    count: counts[tier],
  }));

  return {
    total: statuses.length,
    counts,
    badges,
  };
}
