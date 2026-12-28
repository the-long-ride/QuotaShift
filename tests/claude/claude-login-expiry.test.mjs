import test from "node:test";
import assert from "node:assert/strict";
import * as jsxRuntime from "react/jsx-runtime";
import { createPollingHookHarness } from "../helpers/polling-hook-harness.mjs";

const { transpileAndLoadModule } = createPollingHookHarness();
const { ClaudeLoginExpiry } = transpileAndLoadModule(
  "src/components/claude/ClaudeLoginExpiry.tsx",
  {
    "react/jsx-runtime": jsxRuntime,
  },
);

test("expiry renders a local date followed by the clock, with an exact accessible tooltip", () => {
  for (const loginExpiresAt of [Date.UTC(2024, 0, 1, 0, 15), Date.UTC(2040, 11, 31, 23, 55)]) {
    const el = ClaudeLoginExpiry({ loginExpiresAt });
    assert.equal(el.type, "time");
    assert.equal(el.props.dateTime, new Date(loginExpiresAt).toISOString());
    assert.equal(el.props.children[0], new Date(loginExpiresAt).toLocaleDateString());
    assert.equal(el.props.children[1].type, "svg");
    assert.equal(el.props.children[1].props["aria-hidden"], "true");
    assert.equal(el.props.tabIndex, 0);
    assert.equal(el.props["data-tooltip-focus"], true);
    const exact = new Intl.DateTimeFormat(undefined, {
      dateStyle: "full",
      timeStyle: "long",
    }).format(loginExpiresAt);
    assert.ok(el.props["data-tooltip"].includes(exact));
    assert.match(el.props["data-tooltip"], /latest expected sign-in end/i);
    assert.match(el.props["data-tooltip"], /earlier/i);
    assert.equal(el.props["aria-label"], el.props["data-tooltip"]);
  }
});

test("absent, invalid, or nonpositive metadata never becomes an invented expiry", () => {
  for (const loginExpiresAt of [
    null,
    undefined,
    NaN,
    Infinity,
    "0",
    0,
    -1,
    2.5,
    1_800_000_000,
    8.65e15,
  ]) {
    assert.equal(ClaudeLoginExpiry({ loginExpiresAt }), null);
  }
});

test("signed-in cards use only the profile’s sign-in end, never the fresh access token or quota reset", () => {
  const { ClaudeAccountCards } = transpileAndLoadModule(
    "src/components/claude/ClaudeAccountCards.tsx",
    {
      "react/jsx-runtime": jsxRuntime,
      react: { useState: (value) => [value, () => {}] },
      "./ClaudeLoginExpiry": { ClaudeLoginExpiry },
      "../../hooks/accounts/useAccountCardGridColumns": { useAccountCardGridColumns: () => ({}) },
      "../../hooks/accounts/useAccountRename": { useAccountRename: () => ({}) },
      "../../hooks/desktop/useQuotaPercentMode": { useQuotaPercentMode: () => false },
      "../../utils/common/accounts/account-initial": { accountInitial: () => "C" },
      "../../utils/claude/claude-tier-summary": { resolveClaudeDisplayTier: () => "OTHER" },
      "../../utils/claude/claude-tier-tooltip": { buildClaudeTierTooltip: () => "" },
      "../../utils/claude/claude-extra-usage": { formatClaudeExtraUsage: () => null },
    },
  );
  const freshAccessExpiry = Date.UTC(2026, 11, 28, 15);
  const expiries = [Date.UTC(2027, 0, 20), Date.UTC(2027, 0, 25), null, undefined];
  const card = (loginExpiresAt, id, authenticated = true) => ({
    account: {
      id,
      email: id + "@example.test",
      configDir: id,
      expiresAt: freshAccessExpiry,
      loginExpiresAt,
      authenticated,
    },
    fiveHour: { resetsAt: 1_900_000_000, usedPercentage: 30 },
  });
  const tree = ClaudeAccountCards({
    accounts: [...expiries.map((ms, i) => card(ms, String(i))), card(expiries[0], "out", false)],
  });
  const props = [];
  function visit(node) {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node?.props) return;
    if (node.type === ClaudeLoginExpiry) props.push(node.props.loginExpiresAt);
    visit(node.props.children);
  }
  visit(tree);
  assert.deepEqual(props, expiries);
});
