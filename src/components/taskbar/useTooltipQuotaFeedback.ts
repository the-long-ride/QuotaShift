import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import type { OverlayAccountData } from "../../utils/common/overlay-types";
import { listOverlayAccounts } from "../../utils/common/overlay/overlay-extra-accounts";
import {
  quotaRefreshKey,
  type QuotaRefreshFeedback,
} from "../../utils/common/accounts/quota-refresh-feedback";
import type { TaskbarTooltipDetails } from "../../utils/common/ui/taskbar-columns";

/** An already-open hover card receives app refresh changes without an extra pointer move. */
export function useTooltipQuotaFeedback(details: TaskbarTooltipDetails) {
  const { accountId, provider } = details;
  const key = accountId ? quotaRefreshKey(provider, accountId) : null;
  const [update, setUpdate] = useState<{ key: string; feedback?: QuotaRefreshFeedback }>();
  useEffect(() => {
    if (!key) return;
    let active = true;
    const subscription = listen<OverlayAccountData | null>("overlay-data-update", ({ payload }) => {
      if (!active) return;
      const card = listOverlayAccounts(payload).find(
        (item) => item.accountId && quotaRefreshKey(item.provider, item.accountId) === key,
      );
      setUpdate({ key, feedback: card?.refreshFeedback });
    }).catch(() => undefined);
    return () => {
      active = false;
      void subscription.then((unlisten) => unlisten?.());
    };
  }, [key, details.refreshFeedback]);
  return update && update.key === key ? update.feedback : details.refreshFeedback;
}
