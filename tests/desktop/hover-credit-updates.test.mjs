import test from "node:test";
import assert from "node:assert/strict";
import { createPollingHookHarness } from "../helpers/polling-hook-harness.mjs";
import { listOverlayAccounts } from "../../.test-build/common/overlay/overlay-extra-accounts.js";
import { quotaRefreshKey } from "../../.test-build/common/accounts/quota-refresh-feedback.js";

const badge = (remaining) => ({ remaining, used: remaining, tooltip: "balance" });

test("an open native hover follows refresh, opt-out and the exact hovered account", async (t) => {
  const harness = createPollingHookHarness();
  t.after(harness.unmount);
  const { useTooltipQuotaFeedback } = harness.transpileAndLoadModule(
    "src/components/taskbar/useTooltipQuotaFeedback.ts",
    {
      "../../utils/common/overlay/overlay-extra-accounts": { listOverlayAccounts },
      "../../utils/common/accounts/quota-refresh-feedback": { quotaRefreshKey },
    },
  );
  const original = { provider: "claude", accountId: "work", creditBadge: badge("$17.25 left") };
  harness.setRender((details) => useTooltipQuotaFeedback(details));
  assert.equal(
    ((await harness.mount(original))?.creditBadge ?? original.creditBadge).remaining,
    "$17.25 left",
  );
  await harness.emitEvent("overlay-data-update", {
    provider: "codex",
    accountId: "work",
    creditBadge: badge("800 credits"),
    additionalAccounts: [{ ...original, creditBadge: badge("$15.10 left") }],
  });
  assert.equal((await harness.flush()).creditBadge?.remaining, "$15.10 left");
  await harness.emitEvent("overlay-data-update", { ...original, creditBadge: undefined });
  assert.equal((await harness.flush()).creditBadge, undefined);
  // A new hover anchor may carry a fresher snapshot for the same account.
  assert.equal(
    (await harness.rerender({ ...original, creditBadge: badge("$13.00 left") })).creditBadge
      ?.remaining,
    "$13.00 left",
  );
  await harness.emitEvent("overlay-data-update", {
    provider: "claude",
    accountId: "personal",
    creditBadge: badge("$40.00 left"),
  });
  assert.equal((await harness.flush()).creditBadge, undefined);
});

test("the open web overlay hover uses updated data and hides a removed card", async (t) => {
  const harness = createPollingHookHarness();
  t.after(harness.unmount);
  harness.reactMock.useLayoutEffect = () => {};
  const columns = await import("../../.test-build/common/ui/taskbar-columns.js");
  const { useStageOverlayTooltip } = harness.transpileAndLoadModule(
    "site/hooks/useStageOverlayTooltip.ts",
    { "../../src/utils/common/ui/taskbar-columns": columns },
  );
  const props = {
    cards: [],
    stageRef: { current: null },
    cardRef: { current: null },
    orientation: "vertical",
    suppressed: false,
    repositionDeps: [],
  };
  const card = {
    provider: "claude",
    accountId: "work",
    label: "Work",
    creditBadge: badge("$17.25 left"),
  };
  harness.setRender(useStageOverlayTooltip);
  const hover = await harness.mount({ ...props, cards: [card] });
  hover.onHover(card, {});
  assert.equal((await harness.flush()).tooltipDetails?.creditBadge?.remaining, "$17.25 left");
  const newer = [{ ...card, creditBadge: badge("$15.10 left") }];
  assert.equal(
    (await harness.rerender({ ...props, cards: newer })).tooltipDetails?.creditBadge?.remaining,
    "$15.10 left",
  );
  assert.equal((await harness.rerender(props)).tooltipDetails, null);
});
