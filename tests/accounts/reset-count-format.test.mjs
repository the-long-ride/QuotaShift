import test from "node:test";
import assert from "node:assert/strict";
import {
  formatResetCount,
  formatResetCountBadge,
  formatRetryAfterTime,
} from "../../.test-build/common/ui/format-reset-count.js";

test("reset counts use the same compact reset(s) label for every platform", () => {
  assert.equal(formatResetCount(0), "0 reset(s)");
  assert.equal(formatResetCount(1), "1 reset(s)");
  assert.equal(formatResetCount(4), "4 reset(s)");
});

test("the visible reset badge shows only the count, never reset(s) text", () => {
  assert.equal(formatResetCountBadge(1), "- 1");
  assert.equal(formatResetCountBadge(4), "- 4");
  assert.equal(formatResetCountBadge(-2), "- 0");
});

test("reset display rejects invalid counts and out-of-range retry times", () => {
  assert.equal(formatResetCount(NaN), "0 reset(s)");
  assert.equal(formatResetCountBadge(Infinity), "- 0");
  assert.equal(formatResetCount(3.9), "3 reset(s)");
  for (const invalid of [null, undefined, NaN, Infinity, 0, -1, 1e14]) {
    assert.equal(formatRetryAfterTime(invalid), null);
  }
});
