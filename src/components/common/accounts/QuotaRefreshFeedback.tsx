import { createContext, useContext, useMemo, type CSSProperties, type ReactElement } from "react";
import {
  QUOTA_REFRESH_SUCCESS_MS,
  quotaRefreshKey,
  type QuotaRefreshFeedback,
  type QuotaRefreshProvider,
  type QuotaRefreshState,
} from "../../../utils/common/accounts/quota-refresh-feedback";

export const QuotaRefreshContext = createContext<QuotaRefreshState>({});

export function provideQuotaRefreshFeedback(children: ReactElement, state: QuotaRefreshState) {
  return <QuotaRefreshContext.Provider value={state}>{children}</QuotaRefreshContext.Provider>;
}

export function useQuotaRefreshState(provider: QuotaRefreshProvider, accountId: string) {
  return useContext(QuotaRefreshContext)[quotaRefreshKey(provider, accountId)];
}

export function AccountQuotaRefreshFrame({
  provider,
  accountId,
}: {
  provider: QuotaRefreshProvider;
  accountId: string;
}) {
  return <QuotaRefreshFrame feedback={useQuotaRefreshState(provider, accountId)} />;
}

export function QuotaRefreshFrame({
  feedback,
}: {
  feedback?: QuotaRefreshFeedback;
}): ReactElement | null {
  const expiresAt = feedback?.phase === "success" ? feedback.expiresAt : null;
  const flashId = feedback?.phase === "success" ? feedback.flashId : undefined;
  // Republished payloads share a flash ID. Only actual remounts start partway through the fade.
  const style = useMemo(() => {
    if (expiresAt === null) return undefined;
    const elapsed = Math.max(0, QUOTA_REFRESH_SUCCESS_MS - (expiresAt - Date.now()));
    return { "--quota-refresh-elapsed": "-" + elapsed + "ms" } as CSSProperties;
  }, [expiresAt, flashId]);
  if (!feedback || (expiresAt !== null && expiresAt <= Date.now())) return null;
  return (
    <span
      key={flashId}
      className="quota-refresh-feedback"
      data-phase={feedback.phase}
      style={style}
    >
      <span className="quota-refresh-status" role="status">
        {feedback.phase === "loading" ? "Refreshing quota" : "Quota refreshed"}
      </span>
    </span>
  );
}
