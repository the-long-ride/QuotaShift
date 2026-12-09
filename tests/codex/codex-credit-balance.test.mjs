import test from "node:test";
import assert from "node:assert/strict";
import {
  formatCodexCreditBalance,
  normalizeCodexCredits,
} from "../../.test-build/codex/codex-credit-balance.js";
import { buildMergedCodexUsageEntry } from "../../.test-build/codex/codex-usage-merge.js";

const show = (raw) => formatCodexCreditBalance(normalizeCodexCredits(raw));

test("numeric balance is formatted without a unit suffix or trailing .0", () => {
  assert.equal(show({ has_credits: true, unlimited: false, balance: 120 }), "120");
  assert.equal(show({ has_credits: true, unlimited: false, balance: 1234.0 }), "1,234");
  assert.equal(show({ has_credits: true, unlimited: false, balance: 12.5 }), "12.5");
});

test("numeric string balance is parsed", () => {
  assert.equal(show({ has_credits: true, unlimited: false, balance: "120.0" }), "120");
  assert.equal(show({ has_credits: true, unlimited: false, balance: "2500" }), "2,500");
});

test("unlimited shows Unlimited", () => {
  assert.equal(show({ has_credits: true, unlimited: true, balance: "0" }), "Unlimited");
});

test("no credits, zero or negative balances, and missing data show nothing", () => {
  for (const balance of [0, "0.0", -8, 0.001]) {
    assert.equal(show({ has_credits: true, unlimited: false, balance }), null);
  }
  assert.equal(show({ has_credits: false, unlimited: false, balance: "0" }), null);
  assert.equal(show({ has_credits: true, unlimited: false, balance: "abc" }), null);
  assert.equal(show({ has_credits: true, unlimited: false, balance: null }), null);
  assert.equal(show(undefined), null);
  assert.equal(show(null), null);
});

test("merged usage entry keeps normalized credits", () => {
  const entry = buildMergedCodexUsageEntry(
    { credits: { has_credits: true, unlimited: false, balance: "120" } },
    null,
    1,
  );
  assert.deepEqual(entry.credits, { hasCredits: true, unlimited: false, balance: 120 });
  assert.equal("credits" in buildMergedCodexUsageEntry({}, null, 1), false);
});
