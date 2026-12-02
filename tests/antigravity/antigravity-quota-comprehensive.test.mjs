import test from "node:test";
import assert from "node:assert/strict";
import { aggregateCloudQuotasIntoPools } from "../../.test-build/antigravity-quota.js";

test("Antigravity uses the earliest reset on tied pool quota and ignores unusable values", () => {
  const rows = [
    { modelId: "gemini-a", fiveHourPercent: 61, fiveHourDisabled: true, weeklyPercent: Infinity },
    { modelId: "gemini-b", fiveHourPercent: 61, fiveHourReset: "2026-12-02T04:00:00Z" },
    { modelId: "gemini-c", fiveHourPercent: 61, fiveHourReset: "2026-12-02T03:00:00Z" },
    { modelId: "gemini-d", fiveHourPercent: 61 },
    { modelId: "gemini-e", fiveHourPercent: 61, fiveHourReset: "unknown" },
    { modelId: "gemini-f", fiveHourPercent: 62, fiveHourReset: "2026-12-02T00:00:00Z" },
  ];
  const [pool] = aggregateCloudQuotasIntoPools(rows);
  assert.equal(pool.fiveHourPercent, 61);
  assert.equal(pool.fiveHourReset, "2026-12-02T03:00:00Z");
  assert.equal(pool.fiveHourDisabled, false);
  assert.equal(pool.weeklyPercent, undefined);
});

test("weekly-only legacy Gemini quotas use the sole reported window and omit retired Argon", () => {
  const resetAt = "2026-12-09T00:00:00Z";
  const pools = aggregateCloudQuotasIntoPools(
    [
      { family: "argon", remainingPercent: 0, resetAt },
      { modelId: "imagen-legacy", remainingPercent: 70, resetAt },
      { modelId: "unknown-model", family: "open_ai", remainingPercent: 25 },
    ],
    Date.parse("2026-12-02T00:00:00Z"),
    { weeklyOnly: true },
  );
  assert.deepEqual(
    pools.map(({ model, fiveHourPercent, weeklyPercent, weeklyReset, weeklyOnly }) => ({
      model,
      fiveHourPercent,
      weeklyPercent,
      weeklyReset,
      weeklyOnly,
    })),
    [
      {
        model: "Gemini Models",
        fiveHourPercent: undefined,
        weeklyPercent: 70,
        weeklyReset: resetAt,
        weeklyOnly: true,
      },
      {
        model: "Claude & OpenAI Models",
        fiveHourPercent: 25,
        weeklyPercent: undefined,
        weeklyReset: undefined,
        weeklyOnly: undefined,
      },
    ],
  );
  assert.equal(pools[0].percent, 70);
  assert.equal(pools[1].refreshTime, "Ready");
});

test("Antigravity preserves a reported pool with missing windows as unavailable", () => {
  const [pool] = aggregateCloudQuotasIntoPools([{ model: "Gemini Models" }]);
  assert.equal(pool.percent, 0);
  assert.equal(pool.fiveHourPercent, undefined);
  assert.equal(pool.weeklyPercent, undefined);
  assert.equal(pool.fiveHourDisabled, undefined);
  assert.equal(pool.weeklyDisabled, undefined);
});

test("aggregateCloudQuotasIntoPools groups quotas into Gemini and Claude/OpenAI pools", () => {
  const quotas = [
    {
      modelId: "gemini-2.5-pro",
      displayName: "Gemini 2.5 Pro",
      family: "gemini",
      remainingPercent: 75,
      resetAt: "2026-09-10T12:00:00Z",
      weeklyPercent: 85,
      weeklyReset: "2026-09-17T00:00:00Z",
    },
    {
      modelId: "claude-3-7-sonnet",
      displayName: "Claude 3.7 Sonnet",
      family: "claude",
      remainingPercent: 50,
      resetAt: "2026-09-10T11:00:00Z",
      weeklyPercent: 60,
      weeklyReset: "2026-09-17T00:00:00Z",
    },
  ];

  const pools = aggregateCloudQuotasIntoPools(quotas);
  assert.equal(pools.length, 2);

  const gemini = pools.find((p) => p.model === "Gemini Models");
  assert.ok(gemini);
  assert.equal(gemini.fiveHourPercent, 75);
  assert.equal(gemini.weeklyPercent, 85);
  assert.equal(gemini.refreshTime, "2026-09-10T12:00:00Z");

  const claude = pools.find((p) => p.model === "Claude & OpenAI Models");
  assert.ok(claude);
  assert.equal(claude.fiveHourPercent, 50);
  assert.equal(claude.weeklyPercent, 60);
});

test("aggregateCloudQuotasIntoPools handles backend pool items", () => {
  const backendPools = [
    {
      modelId: "gemini_pool",
      displayName: "Gemini Models",
      fiveHourPercent: 90,
      fiveHourReset: "2026-09-10T15:00:00Z",
      weeklyPercent: 95,
      weeklyReset: "2026-09-17T12:00:00Z",
    },
    {
      modelId: "claude_and_gpt_pool",
      displayName: "Claude & OpenAI Models",
      fiveHourPercent: 40,
      fiveHourReset: "2026-09-10T14:00:00Z",
      weeklyPercent: 50,
      weeklyReset: "2026-09-17T12:00:00Z",
    },
  ];

  const result = aggregateCloudQuotasIntoPools(backendPools);
  assert.equal(result.length, 2);
  assert.equal(result[0].fiveHourPercent, 90);
  assert.equal(result[1].fiveHourPercent, 40);
});

test("aggregateCloudQuotasIntoPools handles disabled states and unknown models", () => {
  const quotas = [
    {
      modelId: "unknown-custom-model",
      displayName: "Custom Model",
      remainingPercent: 100,
    },
    {
      modelId: "gemini-flash",
      displayName: "Gemini Flash",
      fiveHourDisabled: true,
      fiveHourPercent: 0,
    },
  ];

  const result = aggregateCloudQuotasIntoPools(quotas);
  // Unknown model ignored, Gemini included
  assert.equal(result.length, 1);
  assert.equal(result[0].model, "Gemini Models");
  assert.equal(result[0].fiveHourDisabled, true);
  assert.equal(result[0].refreshTime, "Disabled");
});
