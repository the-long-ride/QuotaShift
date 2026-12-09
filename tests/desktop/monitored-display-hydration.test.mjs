import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { subscribeMonitoredData } from "../../.test-build/common/overlay/monitored-data-subscription.js";
import {
  buildActiveOverlayData,
  readPreviousOverlayData,
} from "../../.test-build/common/overlay/overlay-builder.js";

const settle = () => new Promise((resolve) => setImmediate(resolve));

test("late-mounted window receives a retained snapshot after registering its listener", async () => {
  const calls = [];
  const received = [];
  const stop = subscribeMonitoredData(
    async () => {
      calls.push("listen");
      return () => calls.push("cleanup");
    },
    async () => {
      calls.push("read");
      return { payload: { label: "Codex" } };
    },
    (data) => received.push(data),
  );
  await settle();
  assert.deepEqual(calls, ["listen", "read"]);
  assert.deepEqual(received, [{ label: "Codex" }]);
  stop();
  assert.equal(calls.at(-1), "cleanup");
});

test("a live update or clear wins over an older in-flight snapshot", async () => {
  let deliver;
  let finish;
  const received = [];
  const stop = subscribeMonitoredData(
    async (onData) => {
      deliver = onData;
      return () => {};
    },
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
    (data) => received.push(data),
  );
  await settle();
  deliver({ label: "new" });
  deliver(null);
  finish({ payload: { label: "old" } });
  await settle();
  assert.deepEqual(received, [{ label: "new" }, null]);
  stop();
});

test("closing before registration completes removes the late listener without reading", async () => {
  let registered;
  let cleaned = false;
  let reads = 0;
  const received = [];
  const stop = subscribeMonitoredData(
    () =>
      new Promise((resolve) => {
        registered = resolve;
      }),
    async () => {
      reads++;
      return null;
    },
    (data) => received.push(data),
  );
  stop();
  registered(() => {
    cleaned = true;
  });
  await settle();
  assert.equal(cleaned, true);
  assert.equal(reads, 0);
  assert.deepEqual(received, []);
});

test("an authoritative empty snapshot clears cached cards", async () => {
  const received = [];
  const stop = subscribeMonitoredData(
    async () => () => {},
    async () => ({ payload: null }),
    (data) => received.push(data),
  );
  await settle();
  assert.deepEqual(received, [null]);
  stop();
});

const params = {
  savedTrackedProvider: "codex",
  savedTrackedAccountId: "tracked",
  antigravityAccounts: [],
  codexAccounts: [{ id: "other", email: "other@example.test" }],
  activeAntigravityId: null,
  activeCodexId: "other",
  antigravityUsageCache: {},
  codexUsageCache: {},
  lastFullStatus: null,
  localAntigravitySession: null,
  prevOverlayData: null,
};

test("unhydrated tracked identity is not silently replaced with the active account", () => {
  for (const provider of ["codex", "antigravity"]) {
    const result = buildActiveOverlayData({
      ...params,
      savedTrackedProvider: provider,
      antigravityAccounts: [{ id: "other", email: "other@example.test" }],
      activeAntigravityId: "other",
    });
    assert.equal(result.payload.provider, provider);
    assert.equal(result.payload.accountId, "tracked");
    assert.equal(result.payload.loading, true);
    assert.equal(result.syncIdentity, undefined);
  }
});

test("previous quotas are reused only for the exact same monitored identity", () => {
  const previous = {
    provider: "codex",
    accountId: "other",
    label: "Other",
    weeklyPercent: 1,
    additionalAccounts: [
      { provider: "codex", accountId: "tracked", label: "Tracked", weeklyPercent: 42 },
    ],
  };
  const same = buildActiveOverlayData({ ...params, prevOverlayData: previous });
  assert.equal(same.payload.accountId, "tracked");
  assert.equal(same.payload.weeklyPercent, 42);
  assert.equal(same.payload.loading, true);
  const different = buildActiveOverlayData({
    ...params,
    savedTrackedAccountId: "new",
    prevOverlayData: previous,
  });
  assert.equal(different.payload.accountId, "new");
  assert.equal(different.payload.weeklyPercent, undefined);
});

test("stored display data is optional and malformed storage cannot block hydration", (t) => {
  let raw;
  let blocked = false;
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem(key) {
        assert.equal(key, "quotashift_overlay_data");
        if (blocked) throw new Error("storage unavailable");
        return raw;
      },
    },
  });
  assert.equal(readPreviousOverlayData(), null);
  raw = JSON.stringify({ provider: "codex", accountId: "tracked" });
  assert.deepEqual(readPreviousOverlayData(), { provider: "codex", accountId: "tracked" });
  raw = "{";
  assert.equal(readPreviousOverlayData(), null);
  blocked = true;
  assert.equal(readPreviousOverlayData(), null);
});

test("a saved Antigravity card uses its own quotas and reports loading independently", () => {
  const saved = { id: "saved", email: "saved@example.test", lastPlan: "Free" };
  const other = { id: "other", email: "other@example.test" };
  const input = {
    ...params,
    savedTrackedProvider: "antigravity",
    savedTrackedAccountId: "saved",
    antigravityAccounts: [other, saved],
    activeAntigravityId: "other",
  };
  const idle = buildActiveOverlayData(input);
  assert.equal(idle.payload.accountId, "saved");
  assert.equal(idle.payload.loading, false);
  assert.deepEqual(idle.syncIdentity, { provider: "antigravity", accountId: "saved" });

  const refreshing = buildActiveOverlayData({
    ...input,
    antigravityUsageCache: {
      saved: {
        loading: true,
        planTier: "Free",
        quotas: [{ model: "Gemini Models", weeklyPercent: 43 }],
      },
    },
  });
  assert.equal(refreshing.payload.loading, true);
  assert.equal(refreshing.payload.weeklyPercent, 43);
  assert.equal(
    buildActiveOverlayData({ ...input, savedTrackedAccountId: null }).payload.accountId,
    "other",
  );
  assert.equal(
    buildActiveOverlayData({
      ...input,
      savedTrackedProvider: null,
      savedTrackedAccountId: null,
      activeAntigravityId: "missing",
    }).payload.accountId,
    "other",
  );
});

test("Antigravity local selections stay local rather than borrowing a saved account", () => {
  for (const id of ["local", "local-antigravity-session"]) {
    const input = {
      ...params,
      savedTrackedProvider: "antigravity",
      savedTrackedAccountId: id,
      antigravityAccounts: [{ id: "saved", email: "saved@example.test" }],
      localAntigravitySession: {
        email: "local@example.test",
        planTier: "Free",
        quotas: [{ model: "Gemini Models", weeklyPercent: 51 }],
      },
    };
    const result = buildActiveOverlayData(input);
    assert.equal(result.payload.accountId, id);
    assert.equal(result.payload.email, "local@example.test");
    assert.equal(result.payload.weeklyPercent, 51);
    assert.equal(result.syncIdentity, undefined);
  }
  const cold = buildActiveOverlayData({
    ...params,
    savedTrackedProvider: null,
    savedTrackedAccountId: null,
    lastFullStatus: { quotas: [{ model: "Gemini Models", weeklyPercent: 31 }] },
  });
  assert.equal(cold.payload.provider, "antigravity");
  assert.equal(cold.payload.loading, true);
  assert.equal(cold.payload.weeklyPercent, 31);
});

test("Codex keeps same-card quotas while a fetch is pending and prefers fresh quota afterward", () => {
  const input = {
    ...params,
    codexAccounts: [{ id: "tracked", email: "tracked@example.test" }],
    prevOverlayData: {
      provider: "codex",
      accountId: "tracked",
      label: "Tracked",
      weeklyPercent: 42,
      creditBadge: { remaining: "88 credits", used: "88 credits", tooltip: "Balance" },
    },
  };
  const pending = buildActiveOverlayData({
    ...input,
    codexUsageCache: { tracked: { loading: true } },
  });
  assert.equal(pending.payload.weeklyPercent, 42);
  assert.equal(pending.payload.loading, true);
  assert.equal(
    pending.payload.creditBadge,
    undefined,
    "don't retain a credit badge after its input is cleared",
  );
  const pendingBalance = buildActiveOverlayData({
    ...input,
    codexUsageCache: {
      tracked: { loading: true, credits: { hasCredits: true, unlimited: false, balance: 17 } },
    },
  });
  assert.equal(pendingBalance.payload.creditBadge?.remaining, "17 credits");
  const pendingAccount = buildActiveOverlayData({ ...input, codexAccounts: [] });
  assert.equal(pendingAccount.payload.creditBadge, undefined);

  assert.deepEqual(pending.syncIdentity, { provider: "codex", accountId: "tracked" });

  const fresh = buildActiveOverlayData({
    ...input,
    codexUsageCache: {
      tracked: { rate_limit: { weekly_window: { window_minutes: 10080, used_percent: 25 } } },
    },
  });
  assert.deepEqual(fresh.payload.singleBars, [{ label: "7D", percent: 75, resetAt: null }]);
  assert.equal(fresh.payload.loading, false);
  assert.equal(
    buildActiveOverlayData({
      ...input,
      savedTrackedProvider: null,
      savedTrackedAccountId: null,
      activeCodexId: "tracked",
      lastFullStatus: { monitoredCodex: {} },
    }).payload.accountId,
    "tracked",
  );
  const empty = buildActiveOverlayData({
    ...input,
    savedTrackedAccountId: null,
    codexAccounts: [],
    isCodexTracked: true,
  });
  assert.equal(empty.payload.provider, "codex");
  assert.equal(empty.payload.loading, true);
});

test("snapshot failures notify while mounted and are ignored after unmount", async () => {
  const errors = [];
  const values = [];
  const unavailable = new Error("snapshot unavailable");
  const stop = subscribeMonitoredData(
    async () => () => {},
    async () => {
      throw unavailable;
    },
    (data) => values.push(data),
    (error) => errors.push(error),
  );
  await settle();
  assert.deepEqual(errors, [unavailable]);
  assert.deepEqual(values, []);
  stop();

  let fail;
  const cancel = subscribeMonitoredData(
    async () => () => {},
    () =>
      new Promise((_, reject) => {
        fail = reject;
      }),
    (data) => values.push(data),
    (error) => errors.push(error),
  );
  await settle();
  cancel();
  fail(unavailable);
  await settle();
  assert.deepEqual(errors, [unavailable]);
  assert.deepEqual(values, []);
});

test("an immediate live event avoids reading a redundant snapshot", async () => {
  let reads = 0;
  let late;
  const values = [];
  const stop = subscribeMonitoredData(
    async (onData) => {
      late = onData;
      onData("live");
      return () => {};
    },
    async () => {
      reads++;
      return null;
    },
    (data) => values.push(data),
  );
  await settle();
  stop();
  late("ignored");
  assert.equal(reads, 0);
  assert.deepEqual(values, ["live"]);
});

test("both display windows hydrate and native mode transitions share one owner", () => {
  const read = (path) => fs.readFileSync(path, "utf8");
  const native = read("src-tauri/src/window/taskbar_dock.rs");
  const secondary = read("src-tauri/src/window/secondary_windows.rs");
  const bootstrap = read("src/hooks/app/useAppSessionBootstrap.ts");
  assert.ok(
    native.indexOf("DISPLAY_MODE_LOCK.lock().await") <
      native.indexOf("apply_display_mode_windows(&app_handle"),
  );
  assert.doesNotMatch(secondary, /DISPLAY_MODE_GEN/);
  assert.doesNotMatch(bootstrap, /set_overlay_visible/);
  assert.ok(
    read("src/components/overlay/useOverlayDataAndWindow.ts").includes("useMonitoredOverlayData()"),
  );
  assert.ok(
    read("src/components/taskbar/useTaskbarWindowSync.ts").includes("useMonitoredOverlayData()"),
  );
  assert.ok(read("src-tauri/src/app/setup.rs").includes("register_monitored_snapshot"));
  assert.ok(read("src-tauri/src/lib.rs").includes("get_monitored_overlay_snapshot"));
});
