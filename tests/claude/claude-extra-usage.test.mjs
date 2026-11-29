import test from "node:test";
import assert from "node:assert/strict";
import { formatClaudeExtraUsage } from "../../.test-build/claude/claude-extra-usage.js";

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
