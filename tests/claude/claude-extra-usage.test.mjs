import test from "node:test";
import assert from "node:assert/strict";
import { createPollingHookHarness } from "../helpers/polling-hook-harness.mjs";
import {
  buildClaudeCreditBadge,
  formatClaudeExtraUsage,
  selectClaudeExtraUsage,
} from "../../.test-build/claude/claude-extra-usage.js";

// Amounts are minor units (cents, USD); the cap is 5000 cents = $50, used 1750 = $17.50.
const capped = { isEnabled: true, monthlyLimit: 5000, usedCredits: 1750, utilization: 35 };

test("remaining mode shows what is left of the monthly cap", () => {
  assert.equal(formatClaudeExtraUsage(capped, false), "$32.50");
});

test("used mode shows spend over the cap with two decimals and no suffix", () => {
  assert.equal(formatClaudeExtraUsage(capped, true), "$17.50/$50.00");
  assert.equal(formatClaudeExtraUsage({ ...capped, monthlyLimit: 5050 }, true), "$17.50/$50.50");
});

test("no cap shows only the used amount in both modes", () => {
  const uncapped = { ...capped, monthlyLimit: null, utilization: null };
  assert.equal(formatClaudeExtraUsage(uncapped, false), "$17.50");
  assert.equal(formatClaudeExtraUsage(uncapped, true), "$17.50");
});

test("exhausted, over-cap, and empty caps hide the badge in both modes", () => {
  for (const extra of [
    { ...capped, usedCredits: 5000 },
    { ...capped, usedCredits: 6000 },
    { ...capped, monthlyLimit: 0, usedCredits: null },
    { ...capped, monthlyLimit: -100, usedCredits: null },
    { ...capped, monthlyLimit: 5000.1, usedCredits: 5000 },
  ]) {
    assert.equal(formatClaudeExtraUsage(extra, false), null);
    assert.equal(formatClaudeExtraUsage(extra, true), null);
    assert.equal(buildClaudeCreditBadge(extra), null);
  }
});

test("uncapped usage hides a zero spend and keeps a positive spend", () => {
  const noSpend = { ...capped, monthlyLimit: null, usedCredits: 0 };
  assert.equal(formatClaudeExtraUsage(noSpend, false), null);
  assert.equal(formatClaudeExtraUsage(noSpend, true), null);
  assert.equal(buildClaudeCreditBadge(noSpend), null);
});

test("large amounts use separators", () => {
  assert.equal(
    formatClaudeExtraUsage({ ...capped, monthlyLimit: 250000, usedCredits: 123456 }, true),
    "$1,234.56/$2,500.00",
  );
});

test("disabled, missing or amount-less extra usage is hidden", () => {
  assert.equal(formatClaudeExtraUsage({ ...capped, isEnabled: false }, false), null);
  assert.equal(formatClaudeExtraUsage(null, true), null);
  assert.equal(formatClaudeExtraUsage(undefined, false), null);
  const bare = { isEnabled: true, monthlyLimit: null, usedCredits: null, utilization: null };
  assert.equal(formatClaudeExtraUsage(bare, false), null);
  assert.equal(formatClaudeExtraUsage(bare, true), null);
});

test("an enabled cap with a null used amount counts as nothing spent", () => {
  const unused = { ...capped, usedCredits: null, utilization: null };
  assert.equal(formatClaudeExtraUsage(unused, false), "$50.00");
  assert.equal(formatClaudeExtraUsage(unused, true), "$0.00/$50.00");
});

test("hover badges reuse both dashboard labels when an amount is displayable", () => {
  for (const extra of [
    capped,
    { ...capped, monthlyLimit: null },
    { ...capped, usedCredits: null },
  ]) {
    const badge = buildClaudeCreditBadge(extra);
    assert.equal(badge?.remaining, formatClaudeExtraUsage(extra, false));
    assert.equal(badge?.used, formatClaudeExtraUsage(extra, true));
    assert.match(badge?.tooltip, /budget left.*spend\/cap.*may be cached/);
  }
  assert.equal(buildClaudeCreditBadge({ ...capped, isEnabled: false }), null);
  assert.equal(buildClaudeCreditBadge({ ...capped, monthlyLimit: null, usedCredits: null }), null);
  assert.equal(buildClaudeCreditBadge(), null);
});

test("ClaudeAccountCards prefers CLI status.extraUsage and falls back to resetCredits.extraUsage", () => {
  const harness = createPollingHookHarness();
  const jsx = (type, props) => ({ type, props });
  const jsxRuntime = { jsx, jsxs: jsx };
  const AccountCreditMeta = (props) => ({ type: "credit-meta", props });
  let showUsed = false;
  const { ClaudeAccountCards } = harness.transpileAndLoadModule(
    "src/components/claude/ClaudeAccountCards.tsx",
    {
      react: { useState: (initial) => [initial, () => {}] },
      "react/jsx-runtime": jsxRuntime,
      "../../hooks/accounts/useAccountCardGridColumns": { useAccountCardGridColumns: () => ({}) },
      "../../hooks/accounts/useAccountRename": { useAccountRename: () => ({}) },
      "../../hooks/desktop/useQuotaPercentMode": { useQuotaPercentMode: () => showUsed },
      "../../utils/claude/claude-tier-summary": { resolveClaudeDisplayTier: () => "OTHER" },
      "../../utils/claude/claude-tier-tooltip": { buildClaudeTierTooltip: () => "" },
      "../../utils/claude/claude-reset-credits": { buildClaudeResetCountTooltip: () => "" },
      "../../utils/claude/claude-extra-usage": {
        CLAUDE_EXTRA_USAGE_TOOLTIP: "Claude extra usage this month",
        formatClaudeExtraUsage,
        selectClaudeExtraUsage,
      },
      "../../utils/common/accounts/account-initial": { accountInitial: () => "C" },
      "../common/accounts/AccountCreditMeta": { AccountCreditMeta },
    },
  );

  const findCreditMeta = (element) => {
    if (element?.type === AccountCreditMeta) return element;
    const children = element?.props?.children;
    return (Array.isArray(children) ? children.flat(Infinity) : [children])
      .filter((child) => child?.props)
      .map(findCreditMeta)
      .find(Boolean);
  };

  const resetCreditsByAccountId = {
    work: {
      extraUsage: { isEnabled: true, monthlyLimit: 5000, usedCredits: 3275, utilization: 65 },
    },
  };
  const cliExtra = { isEnabled: true, monthlyLimit: 2500, usedCredits: 1275, utilization: 51 };

  const renderCreditText = (extraUsage, usage = {}, credits = resetCreditsByAccountId) => {
    const tree = ClaudeAccountCards({
      accounts: [{ account: { id: "work", configDir: "fixture" }, extraUsage, ...usage }],
      resetCreditsByAccountId: credits,
    });
    return findCreditMeta(tree).props.text;
  };

  showUsed = false;
  assert.equal(renderCreditText(cliExtra), "$12.25");
  assert.equal(renderCreditText(null), "$17.25");

  showUsed = true;
  assert.equal(renderCreditText(cliExtra), "$12.75/$25.00");
  assert.equal(renderCreditText(undefined), "$32.75/$50.00");

  const now = Math.floor(Date.now() / 1000);
  const exhausted = { extraUsage: { ...capped, usedCredits: 5000 }, extraUsageObservedAt: now };
  const retained = { usageFetchedAt: now, extraUsageFetchedAt: now - 600 };
  assert.equal(renderCreditText(cliExtra, retained, { work: exhausted }), null);
  assert.equal(
    renderCreditText(cliExtra, retained, { work: { ...exhausted, stale: true } }),
    "$12.75/$25.00",
  );
  assert.equal(
    renderCreditText(cliExtra, retained, {
      work: { ...exhausted, extraUsageObservedAt: now - 900 },
    }),
    "$12.75/$25.00",
  );
});

test("only a recent direct observation can supersede a dated CLI amount", () => {
  const now = 40_000;
  const status = { extraUsage: capped, extraUsageFetchedAt: now - 4000, usageFetchedAt: now };
  const disabled = { isEnabled: false, monthlyLimit: null, usedCredits: null, utilization: null };
  const oauth = { extraUsage: disabled, extraUsageObservedAt: now - 1 };
  assert.equal(selectClaudeExtraUsage(status, oauth, now), disabled);
  assert.equal(selectClaudeExtraUsage(status, { ...oauth, stale: true }, now), capped);
  assert.equal(
    selectClaudeExtraUsage(status, { ...oauth, extraUsageObservedAt: null }, now),
    capped,
  );
  assert.equal(
    selectClaudeExtraUsage(status, { ...oauth, extraUsageObservedAt: now + 1 }, now),
    capped,
  );
  assert.equal(
    selectClaudeExtraUsage(
      { ...status, extraUsageFetchedAt: now - 4 * 3600 },
      { ...oauth, extraUsageObservedAt: now - 3 * 3600 },
      now,
    ),
    capped,
  );
  assert.equal(
    selectClaudeExtraUsage({ extraUsage: capped, usageFetchedAt: now }, oauth, now),
    capped,
  );
});

test("an expired CLI snapshot supplied by the backend cannot show a credit badge", () => {
  const now = 800_000;
  const status = { extraUsage: capped, usageFetchedAt: now - 8 * 24 * 60 * 60 };
  assert.equal(formatClaudeExtraUsage(selectClaudeExtraUsage(status, null, now), false), null);
});
