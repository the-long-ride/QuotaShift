import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("Claude and Codex cards place the shared reset count right after the quota switch", () => {
  const claudeCard = read("src/components/claude/ClaudeAccountCards.tsx");
  const codexCard = read("src/components/codex/cards/CodexAccountCard.tsx");

  assert.ok(
    claudeCard.indexOf("<AccountQuotaPollingSwitch") < claudeCard.indexOf("<AccountResetCount"),
  );
  assert.ok(
    codexCard.indexOf("<AccountQuotaPollingSwitch") < codexCard.indexOf("<AccountResetCount"),
  );
  assert.match(codexCard, /onOpenResets\(event, acc, cache\)/);
  assert.match(claudeCard, /onOpenResets\(event, status\)/);
});

test("compact Codex account cards remove the empty info gutter beside quota bars", () => {
  const compactMode = read("src/styles/desktop/compact-mode.css");

  assert.match(
    compactMode,
    /\[data-card-mode="compact"\] \[id\^="codex-account-"\] \.codex-card-row \.codex-card-info\s*\{\s*display:\s*none !important;/,
  );
});

test("reset count is a pill button that opens the reset details", () => {
  const resetCount = read("src/components/common/accounts/AccountResetCount.tsx");
  const css = read("src/styles/codex/codex-cards.css");

  assert.match(resetCount, /Click to see detail/);
  assert.match(css, /.account-reset-count--action:hover/);
  assert.doesNotMatch(css, /account-reset-count--link/);
});

test("Claude reset details enumerate each returned grant and its expiry", () => {
  const dialog = read("src/components/claude/profiles/ClaudeResetCreditsDialog.tsx");
  const shared = read("src/components/common/dialogs/ResetCreditsDialog.tsx");

  assert.match(dialog, /credits\?\.grants/);
  assert.match(dialog, /grant\.resetsLeft/);
  assert.match(dialog, /grant\.expiresAt/);
  assert.match(dialog, /<ResetCreditsDialog/);
  assert.match(shared, /role="dialog"/);
  assert.doesNotMatch(shared, /className="reset-credits-footer"/);
});

test("Claude and Codex reset details use the same dialog without a footer close button", () => {
  const claude = read("src/components/claude/profiles/ClaudeResetCreditsDialog.tsx");
  const codex = read("src/components/codex/modals/CodexResetCreditsDialog.tsx");
  const shared = read("src/components/common/dialogs/ResetCreditsDialog.tsx");

  assert.match(claude, /<ResetCreditsDialog/);
  assert.match(codex, /<ResetCreditsDialog/);
  assert.match(shared, /className="codex-model-dialog-close"/);
  assert.doesNotMatch(shared, />\s*Close\s*<\/button>/);
});
