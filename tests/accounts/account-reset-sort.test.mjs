import assert from "node:assert/strict";
import test from "node:test";
import {
  sortAntigravityAccountIds,
  sortClaudeAccountIds,
  sortCodexAccountIds,
} from "../../.test-build/account-sort.js";

const day = (number) => "2026-12-" + String(number).padStart(2, "0") + "T00:00:00Z";
const epoch = (number) => Date.parse(day(number)) / 1000;
const accounts = (...ids) => ids.map((id) => ({ id }));

function assertSort(sort, field, asc, desc) {
  assert.deepEqual(sort(field, "asc"), asc);
  assert.deepEqual(sort(field, "desc"), desc);
}

test("Claude: each reported window sorts independently, with stable ties and missing last both ways", () => {
  const status = (id, five, seven) => ({
    account: { id, expiresAt: epoch(1), loginExpiresAt: epoch(1) },
    extraUsage: { monthlyLimit: 1000 },
    fiveHour: { resetsAt: five },
    sevenDay: { resetsAt: seven },
  });
  const rows = [
    status("invalid", Infinity, -1),
    status("late", epoch(18), epoch(2)),
    status("no-reset", undefined, null),
    status("early", epoch(2) * 1000, epoch(18)),
    status("equal", epoch(2), epoch(18) * 1000),
  ];
  const sort = (field, direction) => sortClaudeAccountIds(rows, field, direction);
  const missing = ["invalid", "no-reset"];
  const lowFirst = ["early", "equal", "late", ...missing];
  const highFirst = ["late", "early", "equal", ...missing];
  assertSort(sort, "reset5h", lowFirst, highFirst);
  assertSort(sort, "reset7d", highFirst, lowFirst);
  assertSort(
    sort,
    "resetMonthly",
    rows.map((r) => r.account.id),
    rows.map((r) => r.account.id),
  );
});

test("Codex: reported durations determine reset windows, including Free monthly in a different slot", () => {
  const rows = accounts("unknown", "free", "paid", "api", "loading", "error", "empty");
  const w = (days, date) => ({ limit_window_seconds: days * 86400, reset_at: epoch(date) });
  const cache = {
    unknown: {
      isOAuth: true,
      rate_limit: { monthly_window: { reset_at: epoch(1) }, primary_window: w(1, 1) },
      resetCredits: { available_count: 10 },
    },
    free: { isOAuth: true, planName: "free", rate_limit: { secondary_window: w(30, 5) } },
    paid: {
      isOAuth: true,
      rate_limit: {
        primary_window: w(7, 3),
        secondary_window: w(5 / 24, 6),
        monthly_window: w(31, 2),
      },
    },
    api: { isOAuth: false, rate_limit: { monthly_window: w(30, 1) } },
    loading: { isOAuth: true, loading: true, rate_limit: { weekly_window: w(7, 1) } },
    error: { isOAuth: true, error: "expired", rate_limit: { primary_window: w(5 / 24, 1) } },
  };
  const sort = (field, direction) => sortCodexAccountIds(rows, cache, field, direction);
  const oneReported = ["paid", "unknown", "free", "api", "loading", "error", "empty"];
  assertSort(sort, "reset5h", oneReported, oneReported);
  assertSort(sort, "reset7d", oneReported, oneReported);
  const missing = ["unknown", "api", "loading", "error", "empty"];
  assertSort(sort, "resetMonthly", ["paid", "free", ...missing], ["free", "paid", ...missing]);
});

test("Codex: earliest valid matching report wins; daily/annual, absent and out-of-range timestamps do not", () => {
  const rows = accounts("invalid", "middle", "earliest", "same");
  const w = (mins, reset_at) => ({ window_duration_mins: mins, reset_at });
  const entry = (rate_limit) => ({ isOAuth: true, rate_limit });
  const cache = {
    invalid: entry({
      primary_window: w(300, 0),
      secondary_window: w(300, 1e30),
      weekly_window: w(10080, NaN),
      monthly_window: w(525600, epoch(1)),
    }),
    middle: entry({ secondary_window: w(300, epoch(10)), weekly_window: w(10080, epoch(2)) }),
    earliest: entry({
      primary_window: w(300, epoch(25)),
      secondary_window: w(300, epoch(8)),
      weekly_window: w(10080, epoch(21)),
    }),
    same: entry({ primary_window: w(300, epoch(8) * 1000), weekly_window: w(10080, epoch(21)) }),
  };
  const sort = (f, d) => sortCodexAccountIds(rows, cache, f, d);
  assertSort(
    sort,
    "reset5h",
    ["earliest", "same", "middle", "invalid"],
    ["middle", "earliest", "same", "invalid"],
  );
  assertSort(
    sort,
    "reset7d",
    ["middle", "earliest", "same", "invalid"],
    ["earliest", "same", "middle", "invalid"],
  );
});

test("Antigravity: selected cached lanes only; hidden, disabled, generic, invalid and unzoned dates do not sort", () => {
  const rows = accounts("invalid", "later", "missing", "early", "weeklyOnly");
  const ag = (model, fiveHourReset, weeklyReset, extra = {}) => ({
    model,
    fiveHourReset,
    weeklyReset,
    ...extra,
  });
  rows[2].quotas = [ag("Gemini Models", day(1), day(1))];
  const cache = {
    invalid: {
      quotas: [
        ag("Gemini Models", "2026-02-30T01:00:00Z", "Ready"),
        ag("Claude Models", "2026-12-03T05:00:00", "not-a-reset"),
        ag("Gemini 4 Argon", day(1), day(1)),
      ],
    },
    later: {
      quotas: [
        ag("Claude Models", day(12), day(2)),
        ag("Gemini Models", day(1), day(1), { fiveHourDisabled: true, weeklyDisabled: true }),
      ],
    },
    missing: { cloudQuotas: [] },
    early: {
      quotas: [
        ag("Claude Models", day(25), day(18)),
        ag("Gemini Models", "2026-12-08T02:00:00+07:00", day(21)),
      ],
    },
    weeklyOnly: {
      quotas: [ag("Gemini Models", day(1), day(10), { weeklyOnly: true, refreshTime: day(1) })],
    },
  };
  const sort = (f, d) => sortAntigravityAccountIds(rows, cache, f, d);
  assertSort(
    sort,
    "reset5h",
    ["early", "later", "invalid", "missing", "weeklyOnly"],
    ["later", "early", "invalid", "missing", "weeklyOnly"],
  );
  assertSort(
    sort,
    "reset7d",
    ["later", "weeklyOnly", "early", "invalid", "missing"],
    ["early", "weeklyOnly", "later", "invalid", "missing"],
  );
  assertSort(
    sort,
    "resetMonthly",
    rows.map((a) => a.id),
    rows.map((a) => a.id),
  );
});

test("Antigravity: per-model and backend pool resets use their actual lanes, including Free/Plus Gemini", () => {
  const rows = accounts("free", "pro", "plus", "saved", "absent", "pooled");
  const model = (modelId, remainingPercent, resetAt, extra = {}) => ({
    modelId,
    displayName: modelId,
    remainingPercent,
    resetAt,
    ...extra,
  });
  rows[0].cloudQuotas = [model("gemini-fast", 20, day(5)), model("claude-4", 60, day(22))];
  rows[0].lastPlan = "Free";
  rows[3].quotas = [{ model: "Claude Models", fiveHourReset: day(7), weeklyReset: day(25) }];
  const cache = {
    pro: {
      planTier: "Pro",
      cloudQuotas: [model("gemini-pro", 5, day(24)), model("gemini-fast", 95, day(3))],
    },
    plus: {
      planTier: "Plus",
      cloudQuotas: [
        model("gemini-fast", 80, day(9)),
        model("gemini-4-argon", 30, day(1)),
        model("image_generation_pool", 40, day(1)),
      ],
    },
    pooled: {
      planTier: "Pro",
      cloudQuotas: [
        model("gemini_pool", 20, day(1), {
          fiveHourPercent: 80,
          fiveHourReset: day(18),
          weeklyPercent: 30,
          weeklyReset: day(15),
        }),
      ],
    },
  };
  const sort = (f, d) => sortAntigravityAccountIds(rows, cache, f, d);
  assertSort(
    sort,
    "reset5h",
    ["saved", "pooled", "free", "pro", "plus", "absent"],
    ["pro", "free", "pooled", "saved", "plus", "absent"],
  );
  assertSort(
    sort,
    "reset7d",
    ["free", "plus", "pooled", "saved", "pro", "absent"],
    ["saved", "pooled", "plus", "free", "pro", "absent"],
  );
});
