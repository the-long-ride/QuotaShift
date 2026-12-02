import test from "node:test";
import assert from "node:assert/strict";
import {
  CLAUDE_RESET_CREDITS_ENABLED_KEY,
  CLAUDE_RESET_CREDITS_CHANGED_EVENT,
  buildClaudeResetCountTooltip,
  loadClaudeResetCreditsEnabled,
  saveClaudeResetCreditsEnabled,
  resetCreditsToOverlayFields,
} from "../../.test-build/claude/claude-reset-credits.js";

test("reset credit tooltip shows cached state and a local retry time only when present", () => {
  const date = new Date(2026, 11, 2, 13, 45);
  const retry = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  assert.equal(buildClaudeResetCountTooltip(), "Click to see detail");
  assert.match(buildClaudeResetCountTooltip({ stale: true }), /temporarily rate limited/);
  assert.ok(
    buildClaudeResetCountTooltip({ stale: true, retryAfterAt: date.getTime() / 1000 }).includes(
      retry,
    ),
  );
  assert.deepEqual(resetCreditsToOverlayFields({ status: "available", count: null }), {
    resetCount: null,
    resetNearestExpiresAt: null,
  });
});

test("reset credit setting broadcasts its session value when persistence is unavailable", (t) => {
  const prior = globalThis.window;
  t.after(() => {
    if (prior === undefined) delete globalThis.window;
    else globalThis.window = prior;
  });
  globalThis.window = new EventTarget();
  const changes = [];
  window.addEventListener(CLAUDE_RESET_CREDITS_CHANGED_EVENT, (event) =>
    changes.push(event.detail),
  );
  saveClaudeResetCreditsEnabled(true, null);
  saveClaudeResetCreditsEnabled(false, null);
  assert.deepEqual(changes, [true, false]);
});

const memoryStorage = () => {
  const store = new Map();
  return {
    store,
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
  };
};

test("Claude reset count is off by default", () => {
  assert.equal(loadClaudeResetCreditsEnabled(memoryStorage()), false);
  assert.equal(loadClaudeResetCreditsEnabled(null), false);
});

test("Claude reset count preference round-trips under its own key", () => {
  const storage = memoryStorage();
  saveClaudeResetCreditsEnabled(true, storage);
  assert.equal(storage.store.get(CLAUDE_RESET_CREDITS_ENABLED_KEY), "true");
  assert.equal(CLAUDE_RESET_CREDITS_ENABLED_KEY, "quotashift_claude_reset_credits_enabled_v1");
  assert.equal(loadClaudeResetCreditsEnabled(storage), true);
  saveClaudeResetCreditsEnabled(false, storage);
  assert.equal(loadClaudeResetCreditsEnabled(storage), false);
  const origLocal = globalThis.localStorage;
  const memStore = memoryStorage();
  globalThis.localStorage = memStore;
  saveClaudeResetCreditsEnabled(true);
  assert.equal(loadClaudeResetCreditsEnabled(), true);
  globalThis.localStorage = origLocal;
  assert.equal(loadClaudeResetCreditsEnabled(storage), false);
});

test("broken storage never enables the feature or throws", () => {
  const broken = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  };
  assert.equal(loadClaudeResetCreditsEnabled(broken), false);
  assert.doesNotThrow(() => saveClaudeResetCreditsEnabled(true, broken));
});

test("only available credits reach the overlay badge", () => {
  const base = { reason: null, fetchedAt: 1 };
  assert.deepEqual(
    resetCreditsToOverlayFields({
      ...base,
      status: "available",
      count: 2,
      nearestExpiresAt: "2026-10-22T23:59:00Z",
    }),
    { resetCount: 2, resetNearestExpiresAt: "2026-10-22T23:59:00Z" },
  );
  const hidden = { resetCount: null, resetNearestExpiresAt: null };
  for (const status of ["none", "ineligible", "unavailable"]) {
    assert.deepEqual(
      resetCreditsToOverlayFields({ ...base, status, count: 0, nearestExpiresAt: null }),
      hidden,
    );
  }
  assert.deepEqual(resetCreditsToOverlayFields(null), hidden);
  assert.deepEqual(resetCreditsToOverlayFields(undefined), hidden);
});
