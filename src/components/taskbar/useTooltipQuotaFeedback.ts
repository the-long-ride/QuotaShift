import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import type { OverlayAccountData } from "../../utils/common/overlay-types";
import { listOverlayAccounts } from "../../utils/common/overlay/overlay-extra-accounts";
import { quotaRefreshKey } from "../../utils/common/accounts/quota-refresh-feedback";
import type { TaskbarTooltipDetails } from "../../utils/common/ui/taskbar-columns";

type LiveFields = Pick<TaskbarTooltipDetails, "refreshFeedback" | "creditBadge">;

/** Keep the refresh state and balance current without asking the user to re-hover. */
export function useTooltipQuotaFeedback(details: TaskbarTooltipDetails) {
  const { accountId, provider } = details;
  const key = accountId ? quotaRefreshKey(provider, accountId) : null;
  const [update, setUpdate] = useState<{ source: TaskbarTooltipDetails; fields: LiveFields }>();
  useEffect(() => {
    if (!key) return;
    let active = true;
    const subscription = listen<OverlayAccountData | null>("overlay-data-update", ({ payload }) => {
      if (!active) return;
      const card = listOverlayAccounts(payload).find(
        (item) => item.accountId && quotaRefreshKey(item.provider, item.accountId) === key,
      );
      setUpdate({
        source: details,
        fields: { refreshFeedback: card?.refreshFeedback, creditBadge: card?.creditBadge },
      });
    }).catch(() => undefined);
    return () => {
      active = false;
      void subscription.then((unlisten) => unlisten?.());
    };
  }, [key, details]);
  return update?.source === details ? update.fields : details;
}
