import test from "node:test";
import assert from "node:assert/strict";
import { createUsageCache } from "../../.test-build/common/usage/usage-cache.js";

const recent = { sources: [{ agent: "codex", warning: null }], buckets: [{ hourMs: 2 }] };
const full = { sources: recent.sources, buckets: [{ hourMs: 1 }, ...recent.buckets] };

test("first open progressively publishes recent then full history and caches on reopen", async () => {
  let calls = 0;
  let finish;
  const cache = createUsageCache((preview) => {
    calls++;
    preview(recent);
    return new Promise((resolve) => { finish = resolve; });
  });
  let updates = 0;
  const unsubscribe = cache.subscribe(() => updates++);
  const request = cache.ensure();
  assert.equal(cache.ensure(), request);
  await Promise.resolve();
  assert.equal(cache.getSnapshot().report, recent);
  assert.equal(cache.getSnapshot().partial, true);
  assert.equal(cache.getSnapshot().loading, true);
  unsubscribe();
  finish(full);
  await request;
  assert.equal(cache.getSnapshot().report, full);
  assert.equal(cache.getSnapshot().partial, false);
  assert.equal(cache.getSnapshot().complete, true);
  assert.equal(cache.ensure(), undefined);
  assert.equal(calls, 1);
  assert.equal(updates, 2);
});

test("explicit refresh retains complete cache and ignores incomplete preview and late callbacks", async () => {
  let calls = 0;
  let late;
  const cache = createUsageCache(async (preview) => {
    calls++;
    if (calls === 1) return full;
    preview(recent);
    late = preview;
    throw new Error("read failed");
  });
  await cache.ensure();
  await cache.refresh();
  assert.equal(calls, 2);
  assert.equal(cache.getSnapshot().report, full);
  assert.equal(cache.getSnapshot().complete, true);
  assert.equal(cache.getSnapshot().loading, false);
  assert.match(cache.getSnapshot().error, /could not be loaded/);
  late(recent);
  assert.equal(cache.getSnapshot().report, full);
});

test("initial partial failure remains labeled incomplete and can be retried", async () => {
  let calls = 0;
  const cache = createUsageCache(async (preview) => {
    calls++;
    if (calls > 1) return full;
    preview(recent);
    throw new Error("read failed");
  });
  await cache.ensure();
  assert.equal(cache.getSnapshot().partial, true);
  assert.equal(cache.getSnapshot().complete, false);
  assert.equal(cache.getSnapshot().report, recent);
  await cache.ensure();
  assert.equal(cache.getSnapshot().report, full);
  assert.equal(cache.getSnapshot().complete, true);
});


test("saved reports appear immediately and full rescan uses an explicit mode", async () => {
  const saved = { ...full, lastFetchedAt: 123 };
  const modes = [];
  const cache = createUsageCache(async (preview, fullRescan) => {
    modes.push(fullRescan);
    preview(saved);
    assert.equal(cache.getSnapshot().partial, false);
    return saved;
  });
  await cache.ensure();
  assert.equal(cache.ensure(), undefined);
  await cache.refresh();
  await cache.rescan();
  assert.deepEqual(modes, [false, false, true]);
  assert.equal(cache.getSnapshot().report.lastFetchedAt, 123);
});
