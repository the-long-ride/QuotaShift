import type { OverlayAccountData } from "../overlay-types";

export type QuotaRefreshFeedback =
  { phase: "loading" } | { phase: "success"; expiresAt: number; flashId: number };
export type QuotaRefreshProvider = OverlayAccountData["provider"];
export type QuotaRefreshState = Readonly<Record<string, QuotaRefreshFeedback | undefined>>;
export type RunQuotaRefresh = (
  provider: QuotaRefreshProvider,
  accountId: string,
  refresh: () => Promise<boolean>,
) => Promise<boolean>;

export const QUOTA_REFRESH_SUCCESS_MS = 1000;

export function quotaRefreshKey(provider: QuotaRefreshProvider, accountId: string): string {
  return (
    provider +
    ":" +
    (provider === "antigravity" && accountId === "local-antigravity-session" ? "local" : accountId)
  );
}

/** Manual refresh visibility is scoped to the provider and account, never just a display name. */
export function createQuotaRefreshTracker(
  publish: (key: string, value: QuotaRefreshFeedback | undefined) => void,
  now = Date.now,
  schedule: (callback: () => void, delay: number) => unknown = setTimeout,
): RunQuotaRefresh {
  let flashId = 0;
  const inFlight = new Map<string, Promise<boolean>>();
  const current = new Map<string, QuotaRefreshFeedback>();
  const set = (key: string, feedback: QuotaRefreshFeedback | undefined) => {
    if (feedback) current.set(key, feedback);
    else current.delete(key);
    publish(key, feedback);
  };
  return (provider, accountId, refresh) => {
    const key = quotaRefreshKey(provider, accountId);
    const existing = inFlight.get(key);
    if (existing) return existing;
    const result = Promise.resolve()
      .then(refresh)
      .catch(() => false)
      .then((succeeded) => {
        inFlight.delete(key);
        if (succeeded === true) {
          const success = {
            phase: "success",
            expiresAt: now() + QUOTA_REFRESH_SUCCESS_MS,
            flashId: ++flashId,
          } as const;
          set(key, success);
          schedule(() => {
            if (current.get(key) === success) set(key, undefined);
          }, QUOTA_REFRESH_SUCCESS_MS);
          return true;
        }
        set(key, undefined);
        return false;
      });
    inFlight.set(key, result);
    set(key, { phase: "loading" });
    return result;
  };
}

export function attachQuotaRefreshFeedback(
  payload: OverlayAccountData,
  states: QuotaRefreshState,
): OverlayAccountData {
  const withFeedback = (card: OverlayAccountData) => ({
    ...card,
    refreshFeedback: card.accountId
      ? states[quotaRefreshKey(card.provider, card.accountId)]
      : undefined,
  });
  return {
    ...withFeedback(payload),
    additionalAccounts: payload.additionalAccounts?.map(withFeedback),
  };
}
