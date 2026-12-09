import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { OverlayAccountData } from "../../utils/common/overlay-types";
import {
  subscribeMonitoredData,
  type MonitoredSnapshot,
} from "../../utils/common/overlay/monitored-data-subscription";

export const STORAGE_OVERLAY_DATA_KEY = "quotashift_overlay_data";

function parseCachedData(raw: string | null): OverlayAccountData | null {
  try {
    const data = raw ? JSON.parse(raw) : null;
    return data && ["antigravity", "codex", "claude"].includes(data.provider) ? data : null;
  } catch {
    return null;
  }
}

export function readCachedMonitoredData(): OverlayAccountData | null {
  try {
    return parseCachedData(localStorage.getItem(STORAGE_OVERLAY_DATA_KEY));
  } catch {
    return null;
  }
}

/** Both secondary displays use the same hydration and live-update path. */
export function useMonitoredOverlayData() {
  const [data, setData] = useState<OverlayAccountData | null>(readCachedMonitoredData);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      // Some preference updates (e.g. Claude guardrails) are storage-only.
      if (event.key === STORAGE_OVERLAY_DATA_KEY) setData(readCachedMonitoredData());
    };
    window.addEventListener("storage", onStorage);
    const unsubscribe = subscribeMonitoredData<OverlayAccountData>(
      (onData) =>
        listen<OverlayAccountData | null>("overlay-data-update", (e) => onData(e.payload)),
      () => invoke<MonitoredSnapshot<OverlayAccountData> | null>("get_monitored_overlay_snapshot"),
      setData,
      (error) => console.warn("Could not synchronize monitored display:", error),
    );
    return () => {
      unsubscribe();
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return { data, setData };
}
