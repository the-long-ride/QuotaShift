import React, { useState, useEffect } from "react";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { PhysicalPosition } from "@tauri-apps/api/dpi";
import { OverlayAccountData } from "./OverlayApp";
import {
  clampPositionToScreen,
  isPositionOnActiveMonitor,
  getPrimaryMonitorBottomRight,
} from "./overlay-position";
import { availableMonitors } from "@tauri-apps/api/window";
import { STORAGE_OVERLAY_POS_KEY } from "./useOverlayDrag";
import {
  readCachedMonitoredData,
  useMonitoredOverlayData,
} from "../../hooks/desktop/useMonitoredOverlayData";

export { STORAGE_OVERLAY_DATA_KEY } from "../../hooks/desktop/useMonitoredOverlayData";

const LOADING_DATA: OverlayAccountData = {
  provider: "antigravity",
  label: "Loading...",
  loading: true,
};

export function loadInitialOverlayData(): OverlayAccountData {
  return readCachedMonitoredData() ?? LOADING_DATA;
}

export function useOverlayDataAndWindow(
  lastWindowPosRef: React.MutableRefObject<{ x: number; y: number } | null>,
  updateMonitorBounds: () => Promise<void>,
) {
  const { data: monitoredData, setData } = useMonitoredOverlayData();
  const data = monitoredData ?? LOADING_DATA;
  const [avatarError, setAvatarError] = useState(false);

  useEffect(() => {
    const win = getCurrentWebviewWindow();
    const initPos = async () => {
      let posToUse: { x: number; y: number } | null = null;
      try {
        const savedPos = localStorage.getItem(STORAGE_OVERLAY_POS_KEY);
        if (savedPos) {
          const parsed = JSON.parse(savedPos);
          if (typeof parsed?.x === "number" && typeof parsed?.y === "number") posToUse = parsed;
        }
      } catch {}
      if (!posToUse) {
        try {
          const currentOuter = await win.outerPosition();
          posToUse = { x: currentOuter.x, y: currentOuter.y };
        } catch {}
      }
      if (posToUse) {
        lastWindowPosRef.current = posToUse;
        const clamped = await clampPositionToScreen(posToUse);
        if (clamped) {
          lastWindowPosRef.current = clamped;
          await win.setPosition(new PhysicalPosition(clamped.x, clamped.y));
          try {
            localStorage.setItem(STORAGE_OVERLAY_POS_KEY, JSON.stringify(clamped));
          } catch {}
        }
      }
      await updateMonitorBounds();
    };
    void initPos().catch((error) => console.warn("Overlay position initialization failed:", error));

    let cancelled = false;
    let unlistenMoved: (() => void) | undefined, saveTimeout: number | undefined;
    win
      .onMoved((pos) => {
        lastWindowPosRef.current = { x: pos.payload.x, y: pos.payload.y };
        window.clearTimeout(saveTimeout);
        saveTimeout = window.setTimeout(() => {
          try {
            localStorage.setItem(
              STORAGE_OVERLAY_POS_KEY,
              JSON.stringify({ x: pos.payload.x, y: pos.payload.y }),
            );
          } catch {}
        }, 150);
      })
      .then((u) => {
        if (cancelled) u();
        else unlistenMoved = u;
      })
      .catch(() => {});

    let lastTopologyKey = "";
    const checkMonitorTopology = async () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      try {
        const monitors = (await availableMonitors()) || [];
        if (monitors.length === 0) return;
        const topologyKey = monitors
          .map((m) => `${m.position.x},${m.position.y},${m.size.width},${m.size.height}`)
          .join(";");
        if (lastTopologyKey && topologyKey === lastTopologyKey) return;
        lastTopologyKey = topologyKey;

        const currentPos = lastWindowPosRef.current;
        if (!currentPos) return;
        const winSize = await win.outerSize();
        if (!isPositionOnActiveMonitor(currentPos, winSize, monitors)) {
          const resetPos = await getPrimaryMonitorBottomRight(winSize);
          if (resetPos) {
            lastWindowPosRef.current = resetPos;
            await win.setPosition(new PhysicalPosition(resetPos.x, resetPos.y));
            try {
              localStorage.setItem(STORAGE_OVERLAY_POS_KEY, JSON.stringify(resetPos));
            } catch {}
          }
        }
      } catch {}
    };

    const handleVisibilityChange = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        lastTopologyKey = "";
        void checkMonitorTopology();
      }
    };
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }

    void checkMonitorTopology();
    const monitorCheckInterval = window.setInterval(checkMonitorTopology, 10000);

    return () => {
      cancelled = true;
      window.clearTimeout(saveTimeout);
      window.clearInterval(monitorCheckInterval);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }
      if (unlistenMoved) unlistenMoved();
    };
  }, []);

  useEffect(() => {
    setAvatarError(false);
  }, [data.avatarUrl]);

  return { data, setData, avatarError, setAvatarError };
}
