import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createPollingHookHarness } from "../helpers/polling-hook-harness.mjs";
import {
  isQuotaPollingEnabled,
  QUOTA_POLLING_DISABLED_KEY,
  loadDisabledQuotaPollingIds,
  enableAllQuotaPolling,
  eligibleFallbackQuotaAccountId,
  scheduledQuotaAccounts,
  setQuotaPollingEnabled,
} from "../../.test-build/common/accounts/quota-polling.js";

const read = (path) => fs.readFileSync(path, "utf8");
function makeStorage() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

test("a tracked Claude account can pause and resume automatic polling after guardrails turn off", () => {
  const store = makeStorage();
  store.setItem(
    "quotashift_overlay_tracked_v2",
    JSON.stringify([{ provider: "claude", id: "work" }]),
  );
  const harness = createPollingHookHarness();
  const jsx = (type, props) => ({ type, props });
  const jsxRuntime = { jsx, jsxs: jsx };
  const { AccountQuotaPollingSwitch } = harness.transpileAndLoadModule(
    "src/components/common/accounts/AccountQuotaPollingSwitch.tsx",
    {
      react: { useSyncExternalStore: (_, snapshot) => snapshot() },
      "react/jsx-runtime": jsxRuntime,
      "../CommonSwitch": { CommonSwitch: "polling-control" },
      "../../../utils/common/accounts/quota-polling": {
        isQuotaPollingEnabled: (provider, id) => isQuotaPollingEnabled(provider, id, store),
        setQuotaPollingEnabled: (provider, id, enabled) =>
          setQuotaPollingEnabled(provider, id, enabled, store),
      },
    },
  );
  const { ClaudeAccountCards } = harness.transpileAndLoadModule(
    "src/components/claude/ClaudeAccountCards.tsx",
    {
      react: { useState: (initial) => [initial, () => {}] },
      "react/jsx-runtime": jsxRuntime,
      "../../hooks/accounts/useAccountCardGridColumns": { useAccountCardGridColumns: () => ({}) },
      "../../hooks/accounts/useAccountRename": { useAccountRename: () => ({}) },
      "../../hooks/desktop/useQuotaPercentMode": { useQuotaPercentMode: () => false },
      "../../utils/claude/claude-tier-summary": { resolveClaudeDisplayTier: () => "OTHER" },
      "../../utils/claude/claude-tier-tooltip": { buildClaudeTierTooltip: () => "" },
      "../../utils/claude/claude-extra-usage": {
        formatClaudeExtraUsage: () => "",
        selectClaudeExtraUsage: () => null,
      },
      "../../utils/common/accounts/account-initial": { accountInitial: () => "W" },
      "../common/accounts/AccountQuotaPollingSwitch": { AccountQuotaPollingSwitch },
    },
  );
  const findPollingSwitch = (element) => {
    if (element?.type === AccountQuotaPollingSwitch) return element;
    const children = element?.props?.children;
    return (Array.isArray(children) ? children.flat(Infinity) : [children])
      .filter((child) => child?.props)
      .map(findPollingSwitch)
      .find(Boolean);
  };
  const render = (guardrailsActive) => {
    const cards = ClaudeAccountCards({
      accounts: [{ account: { id: "work", configDir: "fixture" } }],
      trackedAccountIds: ["work"],
      guardrailsActive,
    });
    return AccountQuotaPollingSwitch(findPollingSwitch(cards).props).props;
  };

  assert.equal(render(true).disabled, true);
  const unlocked = render(false);
  assert.equal(unlocked.disabled, false);
  assert.equal(unlocked.checked, true);
  unlocked.onToggle();
  const paused = render(false);
  assert.equal(paused.checked, false);
  assert.equal(paused.disabled, false);
  paused.onToggle();
  assert.equal(render(false).checked, true);
});

test("account quota polling defaults on and persists per provider + account independently", () => {
  const store = makeStorage();
  assert.equal(isQuotaPollingEnabled("antigravity", "one", store), true);
  setQuotaPollingEnabled("antigravity", "one", false, store);
  assert.equal(isQuotaPollingEnabled("antigravity", "one", store), false);
  assert.equal(isQuotaPollingEnabled("codex", "one", store), true);
  assert.equal(isQuotaPollingEnabled("antigravity", "two", store), true);
  setQuotaPollingEnabled("antigravity", "one", true, store);
  assert.deepEqual(loadDisabledQuotaPollingIds("antigravity", store), []);
});

test("quota polling defaults on when preferences are corrupt or storage is unavailable", () => {
  const store = makeStorage();
  for (const payload of ["[1]", "{bad", "42", JSON.stringify({ claude: false })]) {
    store.setItem(QUOTA_POLLING_DISABLED_KEY, payload);
    assert.deepEqual(loadDisabledQuotaPollingIds("claude", store), []);
    assert.equal(isQuotaPollingEnabled("claude", "a", store), true);
  }
  store.setItem(QUOTA_POLLING_DISABLED_KEY, JSON.stringify({ claude: ["", 12, "a", "a"] }));
  assert.deepEqual(loadDisabledQuotaPollingIds("claude", store), ["a"]);
  assert.equal(isQuotaPollingEnabled("claude", "a", store), false);
  store.setItem(QUOTA_POLLING_DISABLED_KEY, "[]");
  setQuotaPollingEnabled("claude", "a", false, store);
  assert.deepEqual(loadDisabledQuotaPollingIds("claude", store), ["a"]);
  assert.doesNotThrow(() => setQuotaPollingEnabled("claude", "a", true, null));
  const blocked = {
    ...store,
    setItem: () => {
      throw new Error("blocked");
    },
  };
  assert.doesNotThrow(() => setQuotaPollingEnabled("claude", "a", true, blocked));
  assert.equal(isQuotaPollingEnabled("claude", "a", store), false);
});

test("monitored entries override disabled preferences and unmonitor never disables polling", () => {
  const store = makeStorage();
  setQuotaPollingEnabled("codex", "tracked", false, store);
  store.setItem(
    "quotashift_overlay_tracked_v2",
    JSON.stringify([{ provider: "codex", id: "tracked" }]),
  );
  assert.equal(isQuotaPollingEnabled("codex", "tracked", store), true);
  store.setItem("quotashift_overlay_tracked_v2", "[]");
  assert.equal(isQuotaPollingEnabled("codex", "tracked", store), false);
  const tracked = read("src/hooks/app/tracking/useTrackedAccountIds.ts");
  assert.match(tracked, /setQuotaPollingEnabled\(entry.provider, entry.id, true\)/);
  assert.doesNotMatch(
    read("src/utils/common/accounts/tracked-accounts.ts"),
    /setQuotaPollingEnabled/,
  );
});

test("idle and bootstrap fetch paths are filtered, but manual refresh remains available", () => {
  const s = read("src/hooks/app/useAppEventListeners.ts");
  const bootstrap = read("src/hooks/app/useAppSessionBootstrap.ts");
  assert.match(s, /scheduledQuotaAccounts\("codex", loadCodexAccounts\(\)\)/);
  assert.match(s, /scheduledQuotaAccounts\("antigravity", loadAntigravityAccounts\(\)\)/);
  assert.match(bootstrap, /scheduledQuotaAccounts\("codex", cxAccounts\)/);
  assert.match(bootstrap, /scheduledQuotaAccounts\("antigravity", agAccounts\)/);
  assert.match(bootstrap, /const triggerRefresh = async/);
  assert.match(bootstrap, /fetchAccountUsage\(acc, force\)/);
});

test("keep-alive never derives its enabled state from account quota-polling switches", () => {
  const keepAlive = read("src/hooks/app/useKeepAliveStateSync.ts");
  assert.match(keepAlive, /isQuotaPollingEnabled\("antigravity", accountId\)/);
  assert.match(keepAlive, /isQuotaPollingEnabled\("codex", accountId\)/);
  assert.match(keepAlive, /fresh.token/);
  assert.match(keepAlive, /fresh.apiKey/);
  assert.match(read("src/utils/common/backup/app-constants.ts"), /loadKeepAlivePreference/);
});

test("Claude backend honors paused profiles during scheduled polling even while tracked", () => {
  const rust = read("src-tauri/src/claude/accounts.rs");
  assert.match(rust, /disabled_account_ids: Option<Vec<String>>/);
  assert.match(rust, /if !force\s*&& !guardrails_active.unwrap_or\(false\)/);
  assert.doesNotMatch(rust, /!monitored_ids\.contains\(&account.id\)/);
  assert.match(rust, /disabled_ids.contains\(&account.id\)/);
  const claudeHook = read("src/hooks/claude/useClaudeAccountMonitor.ts");
  assert.match(
    claudeHook,
    /disabledAccountIds: guardrailsActive \? \[\] : loadDisabledQuotaPollingIds\("claude"\)/,
  );
  const guardrails = read("src/hooks/claude/useClaudeMonitor.ts");
  assert.match(guardrails, /if \(guardrailsActive\)\s+enableAllQuotaPolling\("claude"/);
});

test("the Star/Donate prompt waits for an actual main-window activation", () => {
  const modal = read("src/components/common/support/SupportPromptModal.tsx");
  assert.match(modal, /mainWindow\.isVisible\(\)/);
  assert.match(modal, /mainWindow\.isFocused\(\)/);
  assert.match(modal, /mainWindow\s*\.onFocusChanged/);
  assert.match(modal, /listen\("window-shown", shown\)/);
  assert.match(modal, /scheduleEligibility\(\)/);
  assert.match(modal, /createSupportPromptActivationGate\(\)/);
  assert.match(modal, /window.addEventListener\("blur", blurred\)/);
  const timerBody = modal.slice(
    modal.indexOf("const scheduleEligibility"),
    modal.indexOf("const onMainWindowActivation"),
  );
  assert.doesNotMatch(timerBody, /setIsOpen\(true\)/);
});

test("scheduled quota list excludes only disabled unmonitored accounts", () => {
  const prior = globalThis.localStorage;
  const store = makeStorage();
  globalThis.localStorage = store;
  try {
    setQuotaPollingEnabled("codex", "off", false, store);
    const accounts = [{ id: "on" }, { id: "off" }, { id: "second" }];
    assert.deepEqual(
      scheduledQuotaAccounts("codex", accounts).map((account) => account.id),
      ["on", "second"],
    );
    store.setItem(
      "quotashift_overlay_tracked_v2",
      JSON.stringify([{ provider: "codex", id: "off" }]),
    );
    assert.deepEqual(
      scheduledQuotaAccounts("codex", accounts).map((account) => account.id),
      ["on", "off", "second"],
    );
  } finally {
    if (prior === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prior;
  }
});

test("Guardrails re-enable all disabled Claude profiles in one storage update", () => {
  const prevStorage = globalThis.localStorage;
  const prevWindow = globalThis.window;
  const store = makeStorage();
  const emitted = [];
  globalThis.localStorage = store;
  globalThis.window = { dispatchEvent: (event) => emitted.push(event.type) };
  try {
    setQuotaPollingEnabled("claude", "first", false, store);
    setQuotaPollingEnabled("claude", "second", false, store);
    emitted.length = 0;
    enableAllQuotaPolling("claude", ["first", "second", "third"]);
    assert.deepEqual(loadDisabledQuotaPollingIds("claude", store), []);
    assert.deepEqual(emitted, ["quotashift:quota-polling-changed"]);
  } finally {
    if (prevStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevStorage;
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});

test("legacy monitored cadence fallback respects the actual account switch", () => {
  const store = makeStorage();
  const accounts = [{ id: "first" }, { id: "second" }];
  setQuotaPollingEnabled("antigravity", "first", false, store);
  assert.equal(eligibleFallbackQuotaAccountId("antigravity", null, accounts, store), null);
  assert.equal(
    eligibleFallbackQuotaAccountId("antigravity", "stale-or-other-provider", accounts, store),
    null,
    "stale selected IDs must not bypass the disabled first card",
  );
  assert.equal(eligibleFallbackQuotaAccountId("antigravity", "second", accounts, store), "second");
  setQuotaPollingEnabled("antigravity", "first", true, store);
  assert.equal(eligibleFallbackQuotaAccountId("antigravity", null, accounts, store), "first");
  assert.equal(eligibleFallbackQuotaAccountId("codex", null, [], store), null);
  const eventListeners = read("src/hooks/app/useAppEventListeners.ts");
  assert.match(
    eventListeners,
    /eligibleFallbackQuotaAccountId\(provider, savedAccountId, accounts\)/,
  );
});
