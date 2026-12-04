import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  attachQuotaRefreshFeedback,
  createQuotaRefreshTracker,
  QUOTA_REFRESH_SUCCESS_MS,
} from "../../.test-build/common/accounts/quota-refresh-feedback.js";
import { hasAntigravityQuotaObservation } from "../../.test-build/antigravity/quota/antigravity-quota-observation.js";
import { createAntigravityCloudRefresh } from "../../.test-build/antigravity/quota/antigravity-cloud-refresh.js";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

test("a mixed bulk refresh shows loading for both and success only for its successful account", async () => {
  const states = {};
  const timers = [];
  const run = createQuotaRefreshTracker(
    (key, state) => {
      states[key] = state;
    },
    () => 1000,
    (fn, delay) => timers.push([fn, delay]),
  );
  const good = deferred();
  const bad = deferred();
  // The provider can return the same percentages; success is about a completed observation.
  const refreshes = [
    run("codex", "same-id", async () => {
      await good.promise;
      return true;
    }),
    run("claude", "same-id", async () => {
      await bad.promise;
      return true;
    }),
    run("antigravity", "unsupported", async () => false),
  ];
  assert.equal(states["codex:same-id"].phase, "loading");
  assert.equal(states["claude:same-id"].phase, "loading");
  assert.equal(states["antigravity:unsupported"].phase, "loading");
  good.resolve({ fiveHourPercent: 25 });
  bad.reject(new Error("network"));
  assert.deepEqual(await Promise.all(refreshes), [true, false, false]);
  assert.deepEqual(states["codex:same-id"], {
    phase: "success",
    expiresAt: 1000 + QUOTA_REFRESH_SUCCESS_MS,
    flashId: 1,
  });
  assert.equal(states["claude:same-id"], undefined);
  assert.equal(states["antigravity:unsupported"], undefined);
  assert.equal(timers[0][1], QUOTA_REFRESH_SUCCESS_MS);
  timers[0][0]();
  assert.equal(states["codex:same-id"], undefined);
});

test("overlapping single and bulk work for one account dedupes and old timers cannot clear loading", async () => {
  let calls = 0;
  const future = deferred();
  const states = {};
  const timers = [];
  const run = createQuotaRefreshTracker(
    (key, value) => {
      states[key] = value;
    },
    Date.now,
    (fn) => timers.push(fn),
  );
  const refresh = () => {
    calls++;
    return future.promise;
  };
  const first = run("antigravity", "local", refresh);
  const duplicate = run("antigravity", "local-antigravity-session", refresh);
  assert.equal(first, duplicate);
  future.resolve(true);
  await first;
  assert.equal(calls, 1);
  const next = run("antigravity", "local", async () => false);
  timers[0]();
  assert.equal(states["antigravity:local"].phase, "loading");
  assert.equal(await next, false);
  assert.equal(states["antigravity:local"], undefined);
});

test("overlay and taskbar receive feedback for the primary and only matching extra accounts", () => {
  const payload = {
    provider: "codex",
    accountId: "same",
    additionalAccounts: [
      { provider: "claude", accountId: "same" },
      { provider: "antigravity", accountId: "local-antigravity-session" },
      { provider: "codex" },
    ],
  };
  const loading = { phase: "loading" };
  const result = attachQuotaRefreshFeedback(payload, {
    "claude:same": loading,
    "antigravity:local": loading,
  });
  assert.equal(result.refreshFeedback, undefined);
  assert.deepEqual(
    result.additionalAccounts.map((acc) => acc.refreshFeedback),
    [loading, loading, undefined],
  );
  assert.equal(attachQuotaRefreshFeedback({ provider: "codex" }, {}).additionalAccounts, undefined);
  assert.equal(payload.additionalAccounts[0].refreshFeedback, undefined);
});

test("fresh Antigravity reset-only and exhausted observations are not mistaken for cached data", () => {
  for (const quota of [
    { fiveHourPercent: 0 },
    { weeklyPercent: 21 },
    { fiveHourReset: "2026-12-03T01:00:00Z" },
    { weeklyReset: "2026-12-07T01:00:00Z" },
    { fiveHourDisabled: true },
    { weeklyDisabled: true },
  ])
    assert.equal(hasAntigravityQuotaObservation(quota), true);
  assert.equal(hasAntigravityQuotaObservation({ fiveHourPercent: 90, quotaCarried: true }), false);
  assert.equal(hasAntigravityQuotaObservation({ quotaCarried: false }), false);
});

test("Antigravity reports cloud, exact fallback, and failure separately without clearing account data", async () => {
  const seen = [];
  const exactTargets = [];
  const activeAccounts = ["cloud", "exact", "failed", "suspended"].map((id) => ({ id }));
  const refresh = createAntigravityCloudRefresh(
    async (account, _force, _asFallback, _cache, _setCache, _setAccounts, _maxAge, observe) => {
      if (account.id === "cloud") {
        observe?.(true);
        return { accuracy: "exact_grouped" };
      }
      observe?.(false);
      return { error: "could not fetch" };
    },
    async (accounts) => {
      exactTargets.push(...accounts.map((a) => a.id));
      return new Set(["exact"]);
    },
    (_, id) => id === "suspended",
  );
  await refresh(
    activeAccounts,
    true,
    false,
    { current: {} },
    () => {},
    () => {},
    undefined,
    (id, ok) => seen.push([id, ok]),
  );
  assert.deepEqual(exactTargets, ["exact", "failed"]);
  assert.deepEqual(seen, [
    ["cloud", true],
    ["exact", true],
    ["failed", false],
    ["suspended", false],
  ]);
  await refresh(
    [],
    false,
    false,
    { current: {} },
    () => {},
    () => {},
  );
  await refresh(
    [{ id: "cloud" }],
    false,
    false,
    { current: {} },
    () => {},
    () => {},
  );
  assert.equal(seen.length, 4);
});

test("successful refresh traces one clockwise lap, with white shine only on Glass taskbar cards", () => {
  const css = readFileSync("src/styles/accounts/quota-refresh-feedback.css", "utf8");
  const success = css.match(
    /\.quota-refresh-feedback\[data-phase="success"\]::after \{([^}]+)\}/,
  )?.[1];
  const glass = css.match(
    /\.taskbar-root\[data-overlay-theme="glassmorphism"\]\s+\.taskbar-col\s*>\s*\.quota-refresh-feedback\[data-phase="success"\] \{([^}]+)\}/,
  )?.[1];
  assert.ok(success, "successful refresh must have a dedicated outline");
  assert.equal(QUOTA_REFRESH_SUCCESS_MS, 1000);
  assert.match(success, /animation: quota-refresh-success-lap 1000ms linear 1 both;/);
  assert.match(success, /animation-delay: var\(--quota-refresh-elapsed, 0ms\);/);
  assert.match(success, /conic-gradient\(\s*from var\(--quota-refresh-angle\)/);
  assert.match(success, /var\(--quota-refresh-beam-color, #c45b24\)/);
  assert.match(success, /padding: 1px;/);
  assert.match(success, /mask-composite: exclude/);
  assert.match(css, /--quota-refresh-angle: 1turn;\s*opacity: 0;/);
  assert.ok(glass, "white must be scoped to the Glass taskbar card");
  assert.match(glass, /--quota-refresh-beam-color: #fff;/);
  assert.match(glass, /filter: drop-shadow\([^;]+#fff\);/);
  const reducedMotion = css.split("@media (prefers-reduced-motion: reduce)")[1];
  assert.match(reducedMotion, /animation: none;/);
  assert.match(reducedMotion, /background: var\(--quota-refresh-beam-color, #c45b24\);/);
});
