import type { UsageReport } from "./local-token-usage";

export interface UsageCacheSnapshot {
  report: UsageReport | null;
  loading: boolean;
  partial: boolean;
  complete: boolean;
  fullRescan: boolean;
  error: string;
}

type Loader = (preview: (report: UsageReport) => void, fullRescan: boolean) => Promise<UsageReport>;

/** One app-session cache. A preview replaces, never adds to, the preceding snapshot. */
export function createUsageCache(load: Loader) {
  let state: UsageCacheSnapshot = {
    report: null,
    loading: true,
    partial: false,
    complete: false,
    fullRescan: false,
    error: "",
  };
  let pending: Promise<void> | null = null;
  const listeners = new Set<() => void>();

  function publish(next: Partial<UsageCacheSnapshot>) {
    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
  }

  function refresh(fullRescan = false): Promise<void> {
    if (pending) return pending;
    let active = true;
    const previous = state;
    publish({ loading: true, fullRescan, error: "" });
    pending = Promise.resolve()
      .then(() =>
        load((report) => {
          if (active && !previous.complete) {
            publish({ report, partial: report.lastFetchedAt == null });
          }
        }, fullRescan),
      )
      .then((report) => {
        active = false;
        publish({
          report,
          loading: false,
          partial: false,
          complete: true,
          fullRescan: false,
          error: "",
        });
      })
      .catch((error: unknown) => {
        active = false;
        publish({
          loading: false,
          fullRescan: false,
          error:
            typeof error === "string"
              ? error
              : "Local usage could not be loaded completely. Try refreshing.",
        });
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  }

  return {
    getSnapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    ensure: () => (state.complete ? undefined : refresh()),
    refresh,
    rescan: () => refresh(true),
  };
}
