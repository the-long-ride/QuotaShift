import { useState } from "react";
import {
  createQuotaRefreshTracker,
  type QuotaRefreshState,
} from "../../../utils/common/accounts/quota-refresh-feedback";

export function useQuotaRefreshFeedback() {
  const [refreshFeedback, setFeedback] = useState<QuotaRefreshState>({});
  const [runQuotaRefresh] = useState(() =>
    createQuotaRefreshTracker((key, feedback) => {
      setFeedback((previous) => {
        const next = { ...previous };
        if (feedback) next[key] = feedback;
        else delete next[key];
        return next;
      });
    }),
  );
  return { refreshFeedback, runQuotaRefresh };
}
