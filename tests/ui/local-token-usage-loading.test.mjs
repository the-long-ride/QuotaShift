import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = "src/components/common/header/token-usage";
const modal = fs.readFileSync(`${root}/TokenUsageModal.tsx`, "utf8");
const skeleton = fs.readFileSync(`${root}/UsageLoading.tsx`, "utf8");
const chart = fs.readFileSync(`${root}/UsageChart.tsx`, "utf8");
const tooltip = fs.readFileSync("src/components/common/Tooltip.tsx", "utf8");
const styles = fs.readFileSync("src/styles/shared/token-usage.css", "utf8");

test("local usage loading reserves dashboard structure and respects reduced motion", () => {
  assert.ok(modal.includes("aria-busy={loading && !report}"));
  assert.ok(modal.includes("loading && !report?.sources.length && <UsageLoading />"));
  assert.ok(modal.includes('role="status"'));
  assert.ok(skeleton.includes('aria-hidden="true"'));
  for (const section of ["token-usage-filters", "token-usage-summary", "token-usage-skeleton-bars"]) {
    assert.ok(skeleton.includes(section), section);
  }
  assert.ok(styles.includes("@keyframes token-usage-shimmer"));
  assert.ok(styles.includes("@media (prefers-reduced-motion: reduce)"));
});

test("refresh and close are accessible icon-only buttons with modal-scoped tooltips", () => {
  const buttons = [...modal.matchAll(/<button\b[\s\S]*?<\/button>/g)].map((match) => match[0]);
  assert.equal(buttons.length, 2);
  assert.match(buttons[0], /aria-label="Refresh local token usage"/);
  assert.match(buttons[0], /<RefreshIcon \/>/);
  assert.match(buttons[0], /disabled=\{loading\}/);
  assert.match(buttons[1], /aria-label="Close token usage"/);
  assert.match(buttons[1], /<SettingsCloseIcon \/>/);
  for (const button of buttons) {
    assert.match(button, /data-tooltip=/);
    assert.doesNotMatch(button, /\btitle=/);
  }
  assert.ok(modal.includes("<Tooltip scope={dialog} />"));
  assert.ok(modal.includes("data-tooltip-scope"));
  assert.ok(tooltip.includes('target.closest("[data-tooltip-scope]")'));
});

test("reopening uses the app-session cache and clicking a column opens a detail dialog", () => {
  assert.ok(modal.includes("usageCache.ensure()"));
  assert.ok(modal.includes("usageCache.refresh()"));
  assert.ok(modal.includes("reconcileUsageFilters(previous, report)"));
  assert.ok(chart.includes("chartOffset(timeline, visibleCount, anchor.current)"));
  assert.ok(chart.includes("anchor.current = null"));
  assert.ok(chart.includes("<UsageDetail"));
  assert.ok(chart.includes('aria-haspopup="dialog"'));
  assert.ok(!modal.includes('${period}-${refresh}'));
  const detail = fs.readFileSync(`${root}/UsageDetail.tsx`, "utf8");
  assert.ok(detail.includes("bucketDetails(rows, start, period, zone)"));
  assert.ok(detail.includes("event.stopPropagation()"));
  assert.ok(detail.includes("token-usage-detail-table"));
});


test("history uses shared dropdowns, native horizontal scrolling and header-only actions", () => {
  const panel = fs.readFileSync(`${root}/UsageFiltersPanel.tsx`, "utf8");
  const actions = fs.readFileSync(`${root}/UsageActions.tsx`, "utf8");
  const shared = fs.readFileSync("src/components/common/CommonDropdown.tsx", "utf8");
  assert.equal((panel.match(/<CommonDropdown\b/g) ?? []).length, 6);
  assert.doesNotMatch(panel, /<select\b/);
  assert.ok(shared.includes('rootRef.current?.closest("dialog[open]") ?? document.body'));
  assert.ok(chart.includes("chartMaximum(buckets)"));
  assert.ok(chart.includes("token-usage-chart-viewport"));
  assert.doesNotMatch(chart, /type="range"|Scroll through history|Select any column/);
  assert.ok(styles.includes("overflow-x: auto"));
  assert.ok(actions.includes('aria-label="Display time zone"'));
  assert.ok(actions.includes("Rescan all token history?"));
  assert.ok(actions.includes("Usage information and source limitations"));
  assert.ok(actions.includes("Confirm full history rescan"));
  assert.ok(modal.includes("usageCache.rescan()"));
  assert.ok(modal.includes('zone={zone}'));
  assert.doesNotMatch(modal, /source\.warning/);
});


test("chart navigation controls are icon-only, labeled, and reach both history ends", () => {
  const toolbarStart = chart.indexOf('<div className="token-usage-chart-toolbar">');
  const toolbarEnd = chart.indexOf('<div className="token-usage-chart-scale">', toolbarStart);
  const toolbar = chart.slice(toolbarStart, toolbarEnd);
  const iconButtons = toolbar.match(
    /className="dialog-btn dialog-btn--secondary token-usage-icon-button"/g,
  ) ?? [];
  assert.equal(iconButtons.length, 4);
  assert.ok(toolbar.includes('aria-label="Zoom in"'));
  assert.ok(toolbar.includes('aria-label="Zoom out"'));
  assert.ok(toolbar.includes('aria-label="Jump to oldest usage"'));
  assert.ok(toolbar.includes('data-tooltip="Jump to oldest usage"'));
  assert.ok(toolbar.includes('anchor.current = timeline[0]?.start ?? null'));
  assert.ok(toolbar.includes('node.scrollLeft = 0'));
  assert.ok(toolbar.includes('aria-label="Jump to latest usage"'));
  assert.ok(toolbar.includes('node.scrollLeft = node.scrollWidth'));
  assert.doesNotMatch(toolbar, />\\s*(Zoom in|Zoom out|Latest)\\s*</);
});

test("a fresh token usage modal opens with the 24-hour range selected", () => {
  const panel = fs.readFileSync(`${root}/UsageFiltersPanel.tsx`, "utf8");
  assert.match(modal, /useState<UsageFilters>\(\{[^}]*range: "24h"/);
  assert.match(panel, /ariaLabel="Range"\s+value=\{filters.range\}/);
  assert.match(panel, /\{ value: "24h", label: "24 hours" \}/);
});
