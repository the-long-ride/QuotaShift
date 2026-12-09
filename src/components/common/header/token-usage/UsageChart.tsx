import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  chartMaximum,
  chartOffset,
  fillTimeline,
  formatBucketRange,
  totalTokens,
  type ChartBucket,
  type Period,
  type UsageBucket,
  type UsageTimeZone,
} from "../../../../utils/common/usage/local-token-usage";
import { UsageDetail } from "./UsageDetail";

const number = new Intl.NumberFormat();
const compact = new Intl.NumberFormat(undefined, { notation: "compact" });

type ChartAction = "zoom-in" | "zoom-out" | "oldest" | "latest";

function ChartActionIcon({ action }: { action: ChartAction }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {action === "zoom-in" && (
        <>
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m16 16 4.5 4.5M10.5 7.5v6m-3-3h6" />
        </>
      )}
      {action === "zoom-out" && (
        <>
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m16 16 4.5 4.5M7.5 10.5h6" />
        </>
      )}
      {action === "oldest" && <path d="M5 4v16M19 5l-9 7 9 7" />}
      {action === "latest" && <path d="M19 4v16M5 5l9 7-9 7" />}
    </svg>
  );
}

interface Props {
  buckets: ChartBucket[];
  rows: UsageBucket[];
  period: Period;
  zone: UsageTimeZone;
  partial: boolean;
}

export function UsageChart({ buckets, rows, period, zone, partial }: Props) {
  const timeline = useMemo(() => fillTimeline(buckets, period, zone), [buckets, period, zone]);
  const maximum = useMemo(() => chartMaximum(buckets), [buckets]);
  const viewport = useRef<HTMLDivElement>(null);
  const anchor = useRef<number | null>(null);
  const [limit, setLimit] = useState(30);
  const [width, setWidth] = useState(0);
  const [left, setLeft] = useState(0);
  const [selectedStart, setSelectedStart] = useState<number | null>(null);
  const hasTimeline = timeline.length > 0;
  const count = Math.max(1, Math.min(limit, timeline.length));
  // Bound physical width for extreme all-time/hourly views. Render only visible columns.
  const pitch = Math.min(width / count, 16_000_000 / Math.max(1, timeline.length));
  const contentWidth = Math.max(width, timeline.length * pitch);
  const from = pitch > 0 ? Math.min(timeline.length - 1, Math.floor(left / pitch)) : 0;
  const visibleCount = pitch > 0 ? Math.ceil(width / pitch) : count;
  const first = Math.max(0, from - 2);
  const visible = timeline.slice(first, Math.max(0, from) + visibleCount + 3);

  useLayoutEffect(() => {
    const node = viewport.current;
    if (!node) return;
    const measure = () => setWidth(node.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasTimeline]);

  useLayoutEffect(() => {
    const node = viewport.current;
    if (!node || pitch <= 0) return;
    const offset = chartOffset(timeline, visibleCount, anchor.current);
    node.scrollLeft = anchor.current === null ? contentWidth : offset * pitch;
    setLeft(node.scrollLeft);
  }, [timeline, pitch, contentWidth, visibleCount]);

  if (timeline.length === 0) return <p>No recorded tokens match these filters.</p>;

  function changeZoom(next: number) {
    setLimit(Math.max(5, Math.min(90, next)));
  }

  const firstVisible = timeline[Math.max(0, from)] ?? timeline[0];
  const lastVisible = timeline[Math.max(0, Math.min(timeline.length - 1, from + visibleCount - 1))];
  const windowLabel =
    firstVisible === lastVisible
      ? formatBucketRange(firstVisible.start, period, zone)
      : `${formatBucketRange(firstVisible.start, period, zone)} · ${formatBucketRange(lastVisible.start, period, zone)}`;

  return (
    <section className="token-usage-chart" aria-label="Token usage history">
      <div className="token-usage-chart-toolbar">
        <span>{windowLabel}</span>
        <button
          type="button"
          className="dialog-btn dialog-btn--secondary token-usage-icon-button"
          aria-label="Zoom in"
          data-tooltip="Zoom in"
          onClick={() => changeZoom(Math.ceil(limit / 2))}
          disabled={limit <= 5}
        >
          <ChartActionIcon action="zoom-in" />
        </button>
        <button
          type="button"
          className="dialog-btn dialog-btn--secondary token-usage-icon-button"
          aria-label="Zoom out"
          data-tooltip="Zoom out"
          onClick={() => changeZoom(limit * 2)}
          disabled={limit >= 90}
        >
          <ChartActionIcon action="zoom-out" />
        </button>
        <button
          type="button"
          className="dialog-btn dialog-btn--secondary token-usage-icon-button"
          aria-label="Jump to oldest usage"
          data-tooltip="Jump to oldest usage"
          onClick={() => {
            const node = viewport.current;
            anchor.current = timeline[0]?.start ?? null;
            if (node) {
              node.scrollLeft = 0;
              setLeft(0);
            }
          }}
        >
          <ChartActionIcon action="oldest" />
        </button>
        <button
          type="button"
          className="dialog-btn dialog-btn--secondary token-usage-icon-button"
          aria-label="Jump to latest usage"
          data-tooltip="Jump to latest usage"
          onClick={() => {
            anchor.current = null;
            const node = viewport.current;
            if (node) {
              node.scrollLeft = node.scrollWidth;
              setLeft(node.scrollLeft);
            }
          }}
        >
          <ChartActionIcon action="latest" />
        </button>
      </div>
      <div className="token-usage-chart-scale">Scale: 0 – {compact.format(maximum)} tokens</div>
      <div
        ref={viewport}
        className="token-usage-chart-viewport"
        role="region"
        aria-label="Scrollable token usage history"
        tabIndex={0}
        onScroll={(event) => {
          const node = event.currentTarget;
          setLeft(node.scrollLeft);
          if (pitch <= 0) return;
          const index = Math.floor(node.scrollLeft / pitch);
          const latest = node.scrollWidth - node.clientWidth - node.scrollLeft < 2;
          anchor.current = latest ? null : (timeline[index]?.start ?? null);
        }}
      >
        <div
          className="token-usage-bars token-usage-scroll-content"
          style={{ width: contentWidth }}
        >
          {visible.map((bucket, index) => {
            const total = totalTokens(bucket);
            const height = (total / maximum) * 100;
            const cached = Math.min(bucket.cachedRead, bucket.input);
            const description = `${formatBucketRange(bucket.start, period, zone)} · ${number.format(total)} tokens`;
            return (
              <button
                key={bucket.start}
                type="button"
                className="token-usage-bar"
                style={{ left: (first + index) * pitch, width: Math.max(1, pitch - 2) }}
                aria-haspopup="dialog"
                aria-label={`${description} · View details`}
                data-tooltip={`${description} · View details`}
                onClick={() => setSelectedStart(bucket.start)}
              >
                <span className="token-usage-bar-stack" style={{ height: `${height}%` }}>
                  <span className="token-usage-bar-output" style={{ flexGrow: bucket.output }} />
                  <span className="token-usage-bar-cached" style={{ flexGrow: cached }} />
                  <span
                    className="token-usage-bar-input"
                    style={{ flexGrow: bucket.input - cached }}
                  />
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="token-usage-chart-legend">
        <span>
          <i className="token-usage-bar-input" /> Uncached input / cache writes
        </span>
        <span>
          <i className="token-usage-bar-cached" /> Cached input
        </span>
        <span>
          <i className="token-usage-bar-output" /> Output
        </span>
      </div>
      {selectedStart !== null && (
        <UsageDetail
          start={selectedStart}
          period={period}
          zone={zone}
          rows={rows}
          partial={partial}
          onClose={() => setSelectedStart(null)}
        />
      )}
    </section>
  );
}
