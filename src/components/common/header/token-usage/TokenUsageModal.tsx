import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  automaticPeriod,
  filterUsage,
  formatUsageTimestamp,
  formatUsageInterval,
  groupUsage,
  reconcileUsageFilters,
  summarizeUsage,
  totalTokens,
  type Period,
  type UsageFilters,
  type UsageTimeZone,
} from "../../../../utils/common/usage/local-token-usage";
import { usageCache } from "./usageSession";
import { Tooltip } from "../../Tooltip";
import { SettingsCloseIcon } from "../../settings-controls/SettingsIcons";
import { RefreshIcon } from "../HeaderIcons";
import { UsageChart } from "./UsageChart";
import { UsageFiltersPanel } from "./UsageFiltersPanel";
import { UsageTimeLabel } from "./UsageTimeLabel";
import { UsageLoading } from "./UsageLoading";
import { UsageActions, UsageAuxDialog } from "./UsageActions";
import "../../../../styles/shared/token-usage.css";

const format = new Intl.NumberFormat();

function options(values: string[]) {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

export function TokenUsageModal({
  onClose,
  demoPreview,
}: {
  onClose: () => void;
  demoPreview?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { report, error, loading, partial, complete, fullRescan } = useSyncExternalStore(
    usageCache.subscribe,
    usageCache.getSnapshot,
  );
  const [filters, setFilters] = useState<UsageFilters>({
    agent: "all",
    model: "all",
    effort: "all",
    cache: "all",
    range: "24h",
  });
  const [periodChoice, setPeriodChoice] = useState<Period | "auto">("auto");
  const [zone, setZone] = useState<UsageTimeZone>("utc");
  const [aux, setAux] = useState<"info" | "rescan" | null>(null);
  const period = periodChoice === "auto" ? automaticPeriod(filters.range) : periodChoice;

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    return () => node.close();
  }, []);

  useEffect(() => {
    void usageCache.ensure();
  }, []);

  useEffect(() => {
    if (report && complete && !loading) {
      setFilters((previous) => reconcileUsageFilters(previous, report));
    }
  }, [report, complete, loading]);

  const availableRows = useMemo(
    () =>
      (report?.buckets ?? []).filter(
        (row) => filters.agent === "all" || row.agent === filters.agent,
      ),
    [report, filters.agent],
  );
  const models = useMemo(() => options(availableRows.map((row) => row.model)), [availableRows]);
  const efforts = useMemo(() => options(availableRows.map((row) => row.effort)), [availableRows]);
  const filtered = useMemo(() => filterUsage(report?.buckets ?? [], filters), [report, filters]);
  const summary = useMemo(() => summarizeUsage(filtered, zone), [filtered, zone]);
  const buckets = useMemo(() => groupUsage(filtered, period, zone), [filtered, period, zone]);

  function update<K extends keyof UsageFilters>(key: K, value: UsageFilters[K]) {
    setFilters((previous) => ({
      ...previous,
      [key]: value,
      ...(key === "agent" ? { model: "all", effort: "all" } : {}),
    }));
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="dialog-box token-usage-modal"
      aria-labelledby="token-usage-title"
      data-no-window-drag
      data-tooltip-scope
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header className="token-usage-header token-usage-header--main">
        <div>
          <h2 id="token-usage-title">Local token usage</h2>
          <p>
            {demoPreview
              ? "Sample data only · no local history is read"
              : "Recorded usage on this device only"}
          </p>
        </div>
        <UsageActions
          loading={loading}
          zone={zone}
          onZoneChange={setZone}
          onInfo={() => setAux("info")}
          onRescan={() => setAux("rescan")}
        />
        <button
          type="button"
          className="dialog-btn dialog-btn--secondary token-usage-icon-button"
          data-tooltip="Refresh local token usage"
          aria-label="Refresh local token usage"
          data-loading={loading}
          onClick={() => void usageCache.refresh()}
          disabled={loading}
        >
          <RefreshIcon />
        </button>
        <button
          type="button"
          className="dialog-btn dialog-btn--secondary token-usage-icon-button"
          data-tooltip="Close token usage"
          onClick={onClose}
          aria-label="Close token usage"
        >
          <SettingsCloseIcon />
        </button>
      </header>
      {loading && (
        <div className="token-usage-status" role="status">
          <span className="token-usage-spinner" aria-hidden="true" />
          {fullRescan
            ? "Rebuilding all local usage history…"
            : partial
              ? "Recent history loaded · Reading older records…"
              : report
                ? "Checking for new and changed history…"
                : "Reading recent token history…"}
        </div>
      )}
      {error && (
        <p className="token-usage-status" role="alert">
          {error} {report && (partial ? "Showing partial results." : "Showing cached results.")}
        </p>
      )}
      {report?.lastFetchedAt != null && (
        <p className="token-usage-status">
          Last scan: <UsageTimeLabel label={formatUsageTimestamp(report.lastFetchedAt, zone)} />
        </p>
      )}
      <div className="token-usage-body" aria-busy={loading && !report}>
        {loading && !report?.sources.length && <UsageLoading />}
        {report && report.sources.length === 0 && !loading && (
          <p className="token-usage-status">No supported local agent data was detected.</p>
        )}
        {report && report.sources.length > 0 && (
          <>
            {partial && (
              <p className="token-usage-note">Partial history · Totals and peaks may change.</p>
            )}
            <UsageFiltersPanel
              report={report}
              filters={filters}
              models={models}
              efforts={efforts}
              periodChoice={periodChoice}
              setPeriodChoice={setPeriodChoice}
              update={update}
            />
            <div className="token-usage-summary">
              {[
                ["Total tokens", format.format(summary.total)],
                ["Input tokens", format.format(summary.input)],
                ["Output tokens", format.format(summary.output)],
                ["Cached input", format.format(summary.cachedRead)],
                ["Cache writes", format.format(summary.cacheWrite)],
                [
                  "Cache hit rate",
                  summary.cacheHitRate === null
                    ? "Unknown"
                    : `${(summary.cacheHitRate * 100).toFixed(1)}%`,
                ],
              ].map(([label, value]) => (
                <div key={label}>
                  <span>{label}</span>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
            <UsageChart
              key={`${JSON.stringify(filters)}-${period}-${zone}`}
              buckets={buckets}
              rows={filtered}
              period={period}
              zone={zone}
              partial={partial}
            />
            <div className="token-usage-summary">
              {summary.peaks
                .filter(({ period }) => period !== "year")
                .map(({ period, peak }) => (
                  <div key={period}>
                    <span>Peak / {period}</span>
                    <strong>{peak ? format.format(totalTokens(peak)) : "—"}</strong>
                    <small>
                      {peak ? (
                        <UsageTimeLabel
                          label={formatUsageInterval(peak.start, peak.start, period, zone)}
                        />
                      ) : (
                        "No data"
                      )}
                    </small>
                  </div>
                ))}
            </div>
          </>
        )}
      </div>
      {aux && (
        <UsageAuxDialog
          kind={aux}
          demoPreview={demoPreview}
          report={report}
          onClose={() => setAux(null)}
          onRescan={() => {
            setAux(null);
            void usageCache.rescan();
          }}
        />
      )}
      <Tooltip scope={dialog} />
    </dialog>,
    document.body,
  );
}
