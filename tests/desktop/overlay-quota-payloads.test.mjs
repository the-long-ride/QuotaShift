import test from "node:test";
import assert from "node:assert/strict";
import { obfuscate } from "../../.test-build/auth/auth.js";
import {
  buildAntigravityOverlayPayload,
  buildAntigravityOverlayRows,
  buildCodexOverlayPayload,
} from "../../.test-build/common/overlay/app-overlay-quota-builders.js";

test("Antigravity overlay shows a single Gemini window on weekly-only plans", () => {
  const rows = buildAntigravityOverlayRows(
    [
      { model: "Gemini Models", fiveHourPercent: 10, weeklyPercent: 40 },
      { model: "Claude & OpenAI Models", fiveHourPercent: 7 },
    ],
    "Free",
  );
  assert.deepEqual(
    rows.map(({ label, fiveHourPercent, weeklyPercent, weeklyDisabled, weeklyOnly }) => [
      label,
      fiveHourPercent,
      weeklyPercent,
      weeklyDisabled,
      weeklyOnly,
    ]),
    [
      ["Gemini", null, 40, false, true],
      ["Claude", 7, null, false, undefined],
    ],
  );
});

test("Antigravity overlay distinguishes loading, local sessions, and saved accounts", () => {
  const loading = buildAntigravityOverlayPayload(undefined, [], null);
  assert.deepEqual(loading, {
    provider: "antigravity",
    accountId: "local",
    label: "Antigravity",
    email: "Antigravity",
    avatarUrl: null,
    tier: "FREE",
    quotaRows: [],
    fiveHourPercent: null,
    weeklyPercent: null,
    fiveHourResetAt: null,
    weeklyResetAt: null,
    loading: true,
  });

  const profileUrl = obfuscate("https://example.test/avatar");
  const local = buildAntigravityOverlayPayload(
    undefined,
    [],
    null,
    {
      email: "local@example.test",
      planTier: "ai-ultra",
      capturedAccount: { profileUrl },
    },
    "Free",
  );
  assert.equal(local.label, "Local Session");
  assert.equal(local.email, "local@example.test");
  assert.equal(local.avatarUrl, "https://example.test/avatar");
  assert.equal(local.tier, "FREE");
  assert.equal(local.loading, false);

  const rows = [
    {
      label: "Gemini",
      fiveHourPercent: 0,
      weeklyPercent: 40,
      fiveHourResetAt: "2026-01-01T00:00:00Z",
      weeklyResetAt: "2026-01-08T00:00:00Z",
    },
  ];
  const saved = buildAntigravityOverlayPayload(
    {
      id: "saved",
      label: "Work",
      email: "saved@example.test",
      lastPlan: "ai-ultra",
      profileUrl,
    },
    rows,
    null,
  );
  assert.equal(saved.accountId, "saved");
  assert.equal(saved.email, "saved@example.test");
  assert.equal(saved.label, "Work");
  assert.equal(saved.tier, "ULTRA");
  assert.equal(saved.avatarUrl, "https://example.test/avatar");
  assert.equal(saved.fiveHourPercent, 0);
  assert.equal(saved.weeklyPercent, 40);
  assert.equal(saved.fiveHourResetAt, rows[0].fiveHourResetAt);
  assert.equal(saved.weeklyResetAt, rows[0].weeklyResetAt);
});

test("Codex overlay displays rate windows, reset credits, and account metadata", () => {
  const resetAt = 1767225600;
  const resetIso = "2026-01-01T00:00:00.000Z";
  const payload = buildCodexOverlayPayload(
    {
      id: "cx",
      email: "saved@example.test",
      apiKey: obfuscate("fixture-key"),
      profileUrl: obfuscate("https://example.test/codex"),
      lastPlan: "Plus",
    },
    {
      isOAuth: true,
      rate_limit: {
        primary_window: { window_minutes: 300, used_percent: 25.5, reset_at: resetAt },
        secondary_window: { window_minutes: 1440, used_percent: 40 },
        weekly_window: { window_minutes: 10080, used_percent: 100, reset_at: resetAt },
        monthly_window: { window_minutes: 43200, used_percent: 10 },
        reset_credits: { available_count: 0 },
      },
    },
    null,
  );
  assert.equal(payload.label, "saved@example.test");
  assert.equal(payload.avatarUrl, "https://example.test/codex");
  assert.equal(payload.tier, "PLUS");
  assert.equal(payload.loading, false);
  assert.equal(payload.resetCount, 0);
  assert.equal(payload.fiveHourResetAt, resetIso);
  assert.equal(payload.weeklyResetAt, resetIso);
  assert.deepEqual(payload.singleBars, [
    { label: "5H", percent: 75, resetAt: resetIso },
    { label: "Daily limit", percent: 60, resetAt: null },
    { label: "7D", percent: 0, resetAt: resetIso },
    { label: "MO", percent: 90, resetAt: null },
  ]);
});

test("Codex overlay keeps fallback percentages only from a previous Codex payload", () => {
  const empty = buildCodexOverlayPayload(undefined, {}, null);
  assert.equal(empty.accountId, "codex");
  assert.equal(empty.email, "ChatGPT");
  assert.equal(empty.label, "Codex");
  assert.equal(empty.resetCount, null);

  for (const [previous, expected] of [
    [{ provider: "antigravity", fiveHourPercent: 5, weeklyPercent: 9 }, [null, null]],
    [{ provider: "codex", fiveHourPercent: 0, weeklyPercent: 9 }, [0, 9]],
    [{ provider: "codex" }, [null, null]],
  ]) {
    const payload = buildCodexOverlayPayload({ id: "cx", label: "Work" }, {}, previous);
    assert.equal(payload.label, "Work");
    assert.deepEqual([payload.fiveHourPercent, payload.weeklyPercent], expected);
    assert.deepEqual(payload.singleBars, []);
  }
});

test("Codex overlay uses the selected account's credit units and omits absent credit data", () => {
  const account = { id: "codex-a", label: "Codex A" };
  const credits = { hasCredits: true, unlimited: false, balance: 42.25 };
  const payload = buildCodexOverlayPayload(account, { credits }, null);
  assert.equal(payload.creditBadge?.remaining, "42.25 credits");
  assert.equal(payload.creditBadge?.used, "42.25 credits");
  assert.equal(
    buildCodexOverlayPayload(account, { credits: { ...credits, hasCredits: false } }, payload)
      .creditBadge,
    undefined,
  );
  assert.equal(buildCodexOverlayPayload(undefined, { credits }, payload).creditBadge, undefined);
});
