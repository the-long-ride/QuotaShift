import test from "node:test";
import assert from "node:assert/strict";
import {
  claudeExtraUsageRemainingUsd,
  formatClaudeExtraUsage,
} from "../../.test-build/claude/claude-extra-usage.js";

import { getClaudeMonthlyBudgetRemainingUsd } from "../../.test-build/claude/claude-reset-credits.js";

// Amounts are minor units (cents, USD); the cap is 5000 cents = $50, used 1750 = $17.50.
const capped = { isEnabled: true, monthlyLimit: 5000, usedCredits: 1750, utilization: 35 };

test("remaining mode shows what is left of the monthly cap", () => {
  assert.equal(formatClaudeExtraUsage(capped, false), "$32.50 left");
});

test("used mode shows used over the cap and drops a trailing .00 on the cap", () => {
  assert.equal(formatClaudeExtraUsage(capped, true), "$17.50 / $50 used");
  assert.equal(
    formatClaudeExtraUsage({ ...capped, monthlyLimit: 5050 }, true),
    "$17.50 / $50.50 used",
  );
});

test("no cap shows only the used amount in both modes", () => {
  const uncapped = { ...capped, monthlyLimit: null, utilization: null };
  assert.equal(formatClaudeExtraUsage(uncapped, false), "$17.50 used");
  assert.equal(formatClaudeExtraUsage(uncapped, true), "$17.50 used");
});

test("remaining never goes below zero and large amounts use separators", () => {
  assert.equal(formatClaudeExtraUsage({ ...capped, usedCredits: 6000 }, false), "$0.00 left");
  assert.equal(
    formatClaudeExtraUsage({ ...capped, monthlyLimit: 250000, usedCredits: 123456 }, true),
    "$1,234.56 / $2,500 used",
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
  assert.equal(formatClaudeExtraUsage(unused, false), "$50.00 left");
  assert.equal(formatClaudeExtraUsage(unused, true), "$0.00 / $50 used");
});

test("the monthly budget requires both an enabled nonnegative cap and known nonnegative spend", () => {
  assert.equal(claudeExtraUsageRemainingUsd(capped), 32.5);
  assert.equal(claudeExtraUsageRemainingUsd({ ...capped, usedCredits: null }), null);
  assert.equal(claudeExtraUsageRemainingUsd({ ...capped, usedCredits: 6000 }), 0);
  assert.equal(claudeExtraUsageRemainingUsd({ ...capped, monthlyLimit: null }), null);
  assert.equal(claudeExtraUsageRemainingUsd({ ...capped, isEnabled: false }), null);
  assert.equal(claudeExtraUsageRemainingUsd({ ...capped, usedCredits: 0 }), 50);
  assert.equal(claudeExtraUsageRemainingUsd({ ...capped, usedCredits: -1 }), null);
  assert.equal(claudeExtraUsageRemainingUsd({ ...capped, usedCredits: Infinity }), null);
  assert.equal(claudeExtraUsageRemainingUsd({ ...capped, monthlyLimit: -1 }), null);
  assert.equal(claudeExtraUsageRemainingUsd({ ...capped, monthlyLimit: 0, usedCredits: 0 }), 0);
  assert.equal(claudeExtraUsageRemainingUsd(), null);
});

test("hover budget requires a recent direct observation and omits stale or fallback data", () => {
  const now = 1_786_000_000;
  const credits = { extraUsage: capped, extraUsageObservedAt: now };
  assert.equal(getClaudeMonthlyBudgetRemainingUsd(credits, now), 32.5);
  assert.equal(getClaudeMonthlyBudgetRemainingUsd(credits, now + 10_799), 32.5);
  assert.equal(getClaudeMonthlyBudgetRemainingUsd(credits, now + 10_800), null);
  assert.equal(getClaudeMonthlyBudgetRemainingUsd(credits, now - 1), null);
  assert.equal(getClaudeMonthlyBudgetRemainingUsd({ ...credits, stale: true }, now), null);
  assert.equal(
    getClaudeMonthlyBudgetRemainingUsd({ ...credits, extraUsageObservedAt: NaN }, now),
    null,
  );
  assert.equal(getClaudeMonthlyBudgetRemainingUsd({ extraUsage: capped }, now), null);
  assert.equal(getClaudeMonthlyBudgetRemainingUsd({ ...credits, extraUsage: null }, now), null);
  assert.equal(getClaudeMonthlyBudgetRemainingUsd(), null);
});
