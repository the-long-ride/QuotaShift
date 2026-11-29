import test from "node:test";
import assert from "node:assert/strict";
import {
  formatResetCount,
  formatResetCountBadge,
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
