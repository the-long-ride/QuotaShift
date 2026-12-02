import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAntigravityOverlayPayload,
  buildAntigravityOverlayRows,
} from "../../.test-build/app-overlay-quota-builders.js";
import { selectDisplayedAntigravityQuotas } from "../../.test-build/antigravity-image-quota.js";
import { buildTaskbarSections } from "../../.test-build/taskbar-columns.js";
import {
  getSuccessfulAntigravityRefreshSince,
  isAntigravityReauthenticationRequired,
} from "../../.test-build/antigravity-auth-error.js";

test("quota failures only require sign-in after a confirmed Antigravity auth error", () => {
  assert.equal(
    isAntigravityReauthenticationRequired({
      code: "ANTIGRAVITY_REAUTH_REQUIRED",
      message: "Sign in again",
    }),
    true,
  );
  for (const error of [
    null,
    "Unauthorized (401)",
    { code: "ANTIGRAVITY_USAGE_FORBIDDEN", message: "Forbidden (403)" },
    { code: "ANTIGRAVITY_USAGE_UPSTREAM_ERROR", message: "Token refresh failed" },
    {},
  ]) {
    assert.equal(isAntigravityReauthenticationRequired(error), false);
  }
});

test("an older failure cannot overwrite a quota refresh that already succeeded", () => {
  const prior = { fetchedAt: 10 };
  const recovered = { fetchedAt: 20, loading: false };
  assert.equal(getSuccessfulAntigravityRefreshSince(prior, recovered, 20), recovered);
  assert.equal(getSuccessfulAntigravityRefreshSince(prior, prior, 10), undefined);
  assert.equal(getSuccessfulAntigravityRefreshSince(prior, undefined, 20), undefined);
  assert.equal(getSuccessfulAntigravityRefreshSince(prior, recovered, 21), undefined);
  assert.equal(getSuccessfulAntigravityRefreshSince(prior, {}, 20), undefined);
  assert.equal(
    getSuccessfulAntigravityRefreshSince(prior, { ...recovered, loading: true }, 20),
    undefined,
  );
  assert.equal(
    getSuccessfulAntigravityRefreshSince(prior, { ...recovered, error: "Failed" }, 20),
    undefined,
  );
});

test("overlay and taskbar payloads use fresh exact rows ahead of stale saved cloud rows", () => {
  const gemini = { model: "Gemini Models", fiveHourPercent: 70 };
  const claude = { modelId: "claude_gpt_pool", family: "claude", fiveHourPercent: 100 };
  const account = { cloudQuotas: [claude], quotas: [gemini] };
  const quotaRows = buildAntigravityOverlayRows(
    selectDisplayedAntigravityQuotas(account, { quotas: [gemini] }),
  );
  assert.deepEqual(
    quotaRows.map(({ label }) => label),
    ["Gemini"],
  );
  const payload = buildAntigravityOverlayPayload({ id: "ag" }, quotaRows, null);
  assert.equal(payload.fiveHourPercent, 70);
  assert.equal(payload.weeklyPercent, null);
  assert.equal(payload.loading, false);
  const sections = buildTaskbarSections(payload);
  assert.equal(sections.length, 1);
  assert.equal(sections[0].icon, null);
  assert.deepEqual(selectDisplayedAntigravityQuotas(account, { quotas: [] }), []);
  assert.deepEqual(selectDisplayedAntigravityQuotas(account, { cloudQuotas: [] }), []);
  assert.deepEqual(selectDisplayedAntigravityQuotas(account), [claude]);
  assert.deepEqual(selectDisplayedAntigravityQuotas({ quotas: [gemini] }), [gemini]);
  assert.equal(selectDisplayedAntigravityQuotas({}), undefined);
});
