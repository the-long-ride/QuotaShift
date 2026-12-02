import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { normalizeClaudePreferences } from "../../.test-build/common/settings/claude-preferences.js";
import {
  parseStoredBoolean,
  sanitizeClaudePollInterval,
  sanitizeClaudeStopThreshold,
} from "../../.test-build/common/settings/claude-preference-types.js";

test("Claude preference validators accept stored values and recover from malformed limits", () => {
  assert.equal(parseStoredBoolean("true", false), true);
  assert.equal(parseStoredBoolean("false", true), false);
  assert.equal(parseStoredBoolean("unknown", true), true);
  assert.equal(sanitizeClaudePollInterval(" 1250 "), 1200);
  assert.equal(sanitizeClaudePollInterval(NaN), 20);
  assert.equal(sanitizeClaudePollInterval(null), 20);
  assert.equal(sanitizeClaudeStopThreshold(" 88 "), 88);
  assert.equal(sanitizeClaudeStopThreshold("invalid"), 98);
  assert.equal(sanitizeClaudeStopThreshold(Infinity), 98);
  assert.equal(sanitizeClaudeStopThreshold(null), 98);
});

const read = (path) => fs.readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("Claude preference normalization clamps values before UI state and persistence", () => {
  assert.deepEqual(
    normalizeClaudePreferences({
      pollIntervalSecs: 60,
      enabled: true,
      autoResumeAtReset: false,
      onlyWatchProcessingAccounts: true,
      fiveHour: { enabled: true, thresholdPct: 150 },
      weekly: { enabled: true, thresholdPct: 0 },
    }),
    {
      pollIntervalSecs: 60,
      enabled: true,
      autoResumeAtReset: false,
      onlyWatchProcessingAccounts: true,
      fiveHour: { enabled: true, thresholdPct: 100 },
      weekly: { enabled: true, thresholdPct: 1 },
    },
  );

  const controls = read("src/components/claude/ClaudeControls.tsx");
  assert.match(controls, /normalizeClaudePreferences/);
});
