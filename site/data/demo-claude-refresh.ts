import type { ClaudeAccountUsageStatus } from "../../src/utils/common/types";
import type { createInitialClaudeState } from "./demo-claude";

export function markClaudeRefreshed(
  statuses: ClaudeAccountUsageStatus[],
  accountId: string,
  now: number = Date.now(),
): ClaudeAccountUsageStatus[] {
  return statuses.map((s) => (s.account.id === accountId ? { ...s, usageFetchedAt: now } : s));
}

export function refreshDemoClaudeState(
  state: ReturnType<typeof createInitialClaudeState>,
  id: string,
  now = Date.now(),
): ReturnType<typeof createInitialClaudeState> {
  const credits = state.resetCredits[id];
  return {
    ...state,
    accountStatuses: markClaudeRefreshed(state.accountStatuses, id, now),
    resetCredits: credits?.extraUsage
      ? {
          ...state.resetCredits,
          [id]: { ...credits, fetchedAt: now, extraUsageObservedAt: Math.floor(now / 1000) },
        }
      : state.resetCredits,
  };
}
