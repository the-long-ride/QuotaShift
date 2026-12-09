import { Channel, invoke } from "@tauri-apps/api/core";
import { createUsageCache } from "../../../../utils/common/usage/usage-cache";
import type { UsageReport } from "../../../../utils/common/usage/local-token-usage";

export const usageCache = createUsageCache(async (preview, fullRescan) => {
  const progress = new Channel<UsageReport>();
  progress.onmessage = preview;
  const report = await invoke<UsageReport | null>("get_local_token_usage", {
    progress,
    fullRescan,
  });
  return report ?? { sources: [], buckets: [] };
});

// First install scans only when requested. Later launches reconcile the saved history.
export async function refreshSavedUsageOnLaunch() {
  try {
    if (await invoke<boolean>("has_local_token_usage_cache")) {
      await usageCache.ensure();
    }
  } catch {
    // Opening the modal can retry an unavailable startup check.
  }
}
