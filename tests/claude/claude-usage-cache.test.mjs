import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CLAUDE_USAGE_CACHE_KEY,
  CLAUDE_USAGE_CACHE_MAX_AGE_SECS,
  mergeClaudeUsageCache,
} from "../../.test-build/claude/claude-usage-cache.js";

const memory = (init = {}) => {
  const map = new Map(Object.entries(init));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
};
const status = (id, extra = {}) => ({
  account: { id },
  fiveHour: null,
  sevenDay: null,
  usageFresh: false,
  usageFetchedAt: null,
  suspended: false,
  suspendedProcessCount: 0,
  error: null,
  ...extra,
});
const win = (usedPercentage, resetsAt = null) => ({ usedPercentage, resetsAt });
const NOW = 1000;

test("good usage is remembered, then refills a status that arrives without data", () => {
  const storage = memory();
  const fresh = status("a", {
    fiveHour: win(20),
    sevenDay: win(5),
    usageFresh: true,
    usageFetchedAt: 100,
  });
  assert.deepEqual(mergeClaudeUsageCache([fresh], storage, NOW), [fresh]);
  assert.ok(storage.map.has(CLAUDE_USAGE_CACHE_KEY));

  const offline = status("a", { error: "no quota lines" });
  const [merged] = mergeClaudeUsageCache([offline], storage, NOW);
  assert.deepEqual(merged.fiveHour, win(20));
  assert.deepEqual(merged.sevenDay, win(5));
  assert.equal(merged.usageFetchedAt, 100);
  assert.equal(merged.usageFresh, false);
  assert.equal(merged.error, "no quota lines");
});

test("partial data keeps live windows and only fills the missing one", () => {
  const storage = memory();
  mergeClaudeUsageCache(
    [status("a", { fiveHour: win(30), sevenDay: win(9), usageFetchedAt: 7 })],
    storage,
    NOW,
  );
  const [merged] = mergeClaudeUsageCache([status("a", { fiveHour: win(31) })], storage, NOW);
  assert.deepEqual(merged.fiveHour, win(31));
  assert.deepEqual(merged.sevenDay, win(9));
});

test("windows past their reset and entries older than a week are not reused", () => {
  const storage = memory();
  mergeClaudeUsageCache(
    [status("a", { fiveHour: win(40, 900), sevenDay: win(8, 5000), usageFetchedAt: 800 })],
    storage,
    NOW,
  );
  const [merged] = mergeClaudeUsageCache([status("a")], storage, NOW);
  assert.equal(merged.fiveHour, null);
  assert.deepEqual(merged.sevenDay, win(8, 5000));
  const weekLater = 800 + 7 * 24 * 60 * 60 + 1;
  const [expired] = mergeClaudeUsageCache([status("a")], storage, weekLater);
  assert.equal(expired.sevenDay, null);
});

test("unknown accounts, broken storage and corrupt cache pass statuses through", () => {
  const empty = status("b");
  assert.deepEqual(mergeClaudeUsageCache([empty], memory()), [empty]);
  assert.deepEqual(
    mergeClaudeUsageCache([empty], memory({ [CLAUDE_USAGE_CACHE_KEY]: "{bad json" })),
    [empty],
  );
  const broken = {
    getItem: () => {
      throw new Error("denied");
    },
    setItem: () => {
      throw new Error("denied");
    },
  };
  const good = status("c", { fiveHour: win(1), sevenDay: win(2) });
  assert.deepEqual(mergeClaudeUsageCache([good, empty], broken), [good, empty]);
  assert.deepEqual(mergeClaudeUsageCache([empty], null), [empty]);
  assert.deepEqual(mergeClaudeUsageCache([empty]), [empty]);
});

test("monitor merges the cache and the overlay bars fall back to the last values", () => {
  const monitor = readFileSync(
    new URL("../../src/hooks/claude/useClaudeAccountMonitor.ts", import.meta.url),
    "utf8",
  );
  assert.match(monitor, /mergeClaudeUsageCache\(/);
  const helpers = readFileSync(
    new URL("../../src/utils/common/overlay/app-overlay-helpers.ts", import.meta.url),
    "utf8",
  );
  assert.match(helpers, /\{ label: "5H", percent: fiveHourPercent, resetAt: fiveHourResetAt \}/);
  assert.match(helpers, /\{ label: "7D", percent: weeklyPercent, resetAt: weeklyResetAt \}/);
});

test("CLI extraUsage is cached and restored across offline statuses", () => {
  const storage = memory();
  const extraUsage = {
    isEnabled: true,
    monthlyLimit: 2500,
    usedCredits: 1275,
    utilization: 51,
  };
  mergeClaudeUsageCache(
    [status("a", { fiveHour: win(57), sevenDay: win(48), extraUsage, usageFetchedAt: 500 })],
    storage,
    NOW,
  );
  const [merged] = mergeClaudeUsageCache([status("a", { error: "offline" })], storage, NOW);
  assert.deepEqual(merged.extraUsage, extraUsage);
  assert.equal(merged.fiveHour?.usedPercentage, 57);
});

test("live disabled extraUsage overrides cached balance and expires after 7 days", () => {
  const storage = memory();
  const enabledExtra = {
    isEnabled: true,
    monthlyLimit: 2500,
    usedCredits: 1275,
    utilization: 51,
  };
  mergeClaudeUsageCache(
    [
      status("a", {
        fiveHour: win(57),
        sevenDay: win(48),
        extraUsage: enabledExtra,
        usageFetchedAt: 500,
      }),
    ],
    storage,
    NOW,
  );

  const disabledExtra = {
    isEnabled: false,
    monthlyLimit: null,
    usedCredits: null,
    utilization: null,
  };
  const [disabledNow] = mergeClaudeUsageCache(
    [status("a", { fiveHour: win(10), sevenDay: win(10), extraUsage: disabledExtra })],
    storage,
    NOW,
  );
  assert.deepEqual(disabledNow.extraUsage, disabledExtra);

  const storage2 = memory();
  mergeClaudeUsageCache(
    [status("b", { fiveHour: win(20), extraUsage: enabledExtra, usageFetchedAt: 500 })],
    storage2,
    NOW,
  );
  const expiredAt = 500 + CLAUDE_USAGE_CACHE_MAX_AGE_SECS + 1;
  const [expired] = mergeClaudeUsageCache([status("b")], storage2, expiredAt);
  assert.equal(expired.extraUsage, undefined);
});

test("refreshing quota windows does not renew the retained extra-usage observation", () => {
  const storage = memory();
  const extraUsage = { isEnabled: true, monthlyLimit: 5000, usedCredits: 1750, utilization: 35 };
  const day = 24 * 60 * 60;
  mergeClaudeUsageCache([status("a", { extraUsage, usageFetchedAt: NOW })], storage, NOW);
  for (let elapsed = 1; elapsed <= 8; elapsed++) {
    const now = NOW + elapsed * day;
    const [merged] = mergeClaudeUsageCache(
      [status("a", { fiveHour: win(64), usageFresh: true, usageFetchedAt: now })],
      storage,
      now,
    );
    assert.deepEqual(merged.extraUsage, elapsed <= 7 ? extraUsage : undefined);
    assert.equal(merged.extraUsageFetchedAt, elapsed <= 7 ? NOW : undefined);
    assert.equal(merged.usageFetchedAt, now);
    assert.deepEqual(merged.fiveHour, win(64));
  }
});

test("legacy quota cache keeps its windows but drops extra usage of unknown age", () => {
  const storage = memory({
    [CLAUDE_USAGE_CACHE_KEY]: JSON.stringify({
      a: { fiveHour: win(10), extraUsage: { isEnabled: true, monthlyLimit: 5000 }, fetchedAt: NOW },
    }),
  });
  const [merged] = mergeClaudeUsageCache([status("a")], storage, NOW);
  assert.deepEqual(merged.fiveHour, win(10));
  assert.equal(merged.extraUsage, undefined);
});
