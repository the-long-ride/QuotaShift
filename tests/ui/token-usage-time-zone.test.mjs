import assert from "node:assert/strict";
import test from "node:test";
import * as jsxRuntime from "react/jsx-runtime";
import { createPollingHookHarness } from "../helpers/polling-hook-harness.mjs";

const { transpileAndLoadModule } = createPollingHookHarness();
const base = "src/components/common/header/token-usage";
const { zoneLabel } = transpileAndLoadModule("src/utils/common/usage/usage-time.ts");
const { UsageActions } = transpileAndLoadModule(`${base}/UsageActions.tsx`, {
  "react/jsx-runtime": jsxRuntime,
  react: { useId: () => "test-zone-group" },
  "../../../../utils/common/usage/local-token-usage": { zoneLabel },
});
const { UsageTimeLabel } = transpileAndLoadModule(`${base}/UsageTimeLabel.tsx`, {
  "react/jsx-runtime": jsxRuntime,
});

test("the displayed zone is an explicit, exclusive choice independent of scanner state", () => {
  let zone = "utc";
  for (const target of ["local", "local", "utc"]) {
    const [group, , rescan] = UsageActions({
      loading: true,
      zone,
      onZoneChange: (value) => {
        zone = value;
      },
    }).props.children;
    assert.equal(rescan.props.disabled, true);
    assert.equal(group.props.role, "radiogroup");
    assert.equal(group.props["aria-label"], "Display time zone");
    const labels = group.props.children;
    assert.deepEqual(
      labels.map((label) => label.props.children[1]),
      ["UTC", "Local"],
    );
    const inputs = labels.map((label) => {
      assert.equal(label.type, "label");
      return label.props.children[0];
    });
    assert.equal(new Set(inputs.map((radio) => radio.props.name)).size, 1);
    assert.ok(inputs.every((radio) => radio.type === "input" && radio.props.type === "radio"));
    assert.ok(inputs.every((radio) => !radio.props.disabled && radio.props["data-tooltip"]));
    assert.deepEqual(
      inputs.filter((radio) => radio.props.checked).map((radio) => radio.props.value),
      [zone],
    );
    assert.equal(group.props["data-active-index"], zone === "utc" ? 0 : 1);
    inputs.find((radio) => radio.props.value === target).props.onChange();
    assert.equal(zone, target);
  }
});

test("concise times keep one full, zone-aware value for hover, focus and assistive output", () => {
  const compact = "27 Dec · 08:00–22:00";
  const full = "2026-12-27 08:00 – 2026-12-27 22:00 UTC";
  const el = UsageTimeLabel({ label: { compact, full } });
  const [sighted, spoken] = el.props.children;
  assert.equal(el.props.tabIndex, 0);
  assert.equal(el.props["data-tooltip"], full);
  assert.equal(sighted.props.children, compact);
  assert.equal(sighted.props["aria-hidden"], "true");
  assert.equal(spoken.props.children, full);
  assert.equal(spoken.props.className, "token-usage-time-label-sr");
});

test("changing zones from the modal header updates timestamps and chart without a rescan", async (t) => {
  const harness = createPollingHookHarness();
  const load = harness.transpileAndLoadModule;
  const time = load("src/utils/common/usage/usage-time.ts");
  const usage = load("src/utils/common/usage/local-token-usage.ts", { "./usage-time.js": time });
  const lastFetchedAt = Date.UTC(2026, 11, 27, 21, 34);
  const Chart = () => null;
  const snapshot = {
    report: { lastFetchedAt, buckets: [], sources: [{ agent: "claude", warning: null }] },
    complete: true,
    partial: false,
    loading: false,
    error: null,
  };
  const originalDocument = globalThis.document;
  globalThis.document = { body: {} };
  t.after(() => {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  });
  const { TokenUsageModal } = load(`${base}/TokenUsageModal.tsx`, {
    react: { ...harness.reactMock, useEffect() {}, useSyncExternalStore: () => snapshot },
    "react-dom": { createPortal: (element) => element },
    "react/jsx-runtime": jsxRuntime,
    "./usageSession": { usageCache: {} },
    "./UsageChart": { UsageChart: Chart },
    "./UsageActions": { UsageActions },
    "./UsageTimeLabel": { UsageTimeLabel },
    "../../../../utils/common/usage/local-token-usage": usage,
  });
  function find(tree, type) {
    if (Array.isArray(tree)) return tree.map((child) => find(child, type)).find(Boolean);
    if (!tree?.props) return;
    return tree.type === type ? tree : find(tree.props.children, type);
  }
  harness.setRender(() => TokenUsageModal({ onClose() {} }));
  let tree = await harness.mount();
  for (const [expected, next] of [
    ["utc", "local"],
    ["local", "utc"],
    ["utc", null],
  ]) {
    const actions = find(tree, UsageActions);
    assert.equal(actions.props.zone, expected);
    assert.equal(find(tree, Chart).props.zone, expected);
    assert.deepEqual(
      find(tree, UsageTimeLabel).props.label,
      time.formatUsageTimestamp(lastFetchedAt, expected),
    );
    if (next) {
      const radios = UsageActions(actions.props).props.children[0].props.children;
      radios
        .map((label) => label.props.children[0])
        .find((radio) => radio.props.value === next)
        .props.onChange();
      tree = await harness.flush();
    }
  }
});
