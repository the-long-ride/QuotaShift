import assert from "node:assert/strict";
import test from "node:test";
import { buildDemoTokenUsage, loadDemoTokenUsage } from "../../site/data/demo-token-usage.ts";

test("demo token data covers recent and historical charts for all four sample agents", () => {
  const now = Date.UTC(2026, 11, 9, 7, 25);
  const { recent, complete } = buildDemoTokenUsage(now);
  assert.deepEqual(
    complete.sources.map(({ agent }) => agent),
    ["codex", "claude", "antigravity", "opencode"],
  );
  assert.equal(recent.lastFetchedAt, undefined);
  assert.equal(complete.lastFetchedAt, now);
  assert.ok(recent.buckets.length > 8 && complete.buckets.length > recent.buckets.length);
  assert.ok(recent.buckets.every((row) => row.hourMs <= now && row.hourMs > now - 86_400_000));
  assert.deepEqual(complete.buckets.slice(0, recent.buckets.length), recent.buckets);
  assert.deepEqual(
    new Set(complete.buckets.map((row) => row.cache)),
    new Set(["hit", "miss", "unknown"]),
  );
  assert.ok(
    complete.buckets.every(
      (row) => row.cachedRead <= row.knownInput && row.knownInput <= row.input,
    ),
  );
});

test("demo progressive loader publishes sample recent history before the complete report", async () => {
  const previews = [];
  const final = await loadDemoTokenUsage({ onmessage: (report) => previews.push(report) });
  assert.equal(previews.length, 1);
  assert.equal(previews[0].lastFetchedAt, undefined);
  assert.ok(Number.isFinite(final.lastFetchedAt));
  assert.deepEqual(final.buckets.slice(0, previews[0].buckets.length), previews[0].buckets);
});
