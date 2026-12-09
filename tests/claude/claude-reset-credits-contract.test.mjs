import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("reset credits command is registered and resolves the account through the account scan", () => {
  const lib = read("src-tauri/src/lib.rs");
  const accounts = read("src-tauri/src/claude/accounts.rs");
  assert.match(lib, /claude_monitor::get_claude_reset_credits/);
  assert.match(accounts, /pub async fn get_claude_reset_credits\(/);
  const command = accounts.slice(accounts.indexOf("pub async fn get_claude_reset_credits("));
  assert.match(command, /scan_claude_accounts_at\(/);
  assert.match(command, /account\.id == account_id/);
});

test("reset credits request identifies as the installed Claude CLI and is read-only", () => {
  const client = read("src-tauri/src/claude/accounts/resets/client.rs");
  assert.match(client, /api\/oauth\/usage\?cedar_ember=1"/);
  assert.match(client, /"anthropic-beta", "oauth-2025-04-20"/);
  assert.match(client, /claude-cli\/\{version\} \(external, cli\)/);
  assert.doesNotMatch(client, /claude-code\/\{version\}/);
  assert.match(client, /\.get\(RESET_CREDITS_URL\)/);
  assert.doesNotMatch(client, /\.post\(|refresh_token|redeem|consume/i);
});

test("reset credits never log tokens or response bodies", () => {
  const client = read("src-tauri/src/claude/accounts/resets/client.rs");
  const mod = read("src-tauri/src/claude/accounts/resets/mod.rs");
  for (const source of [client, mod]) {
    for (const line of source.split(/\r?\n/).filter((l) => /log_eprintln!/.test(l))) {
      assert.doesNotMatch(line, /token|body/i, `log line must stay token/body free: ${line}`);
    }
  }
  assert.doesNotMatch(client, /\.text\(\)/, "response body must not be read as text for errors");
});

test("tracked Claude overlay payload carries reset credits only through the mapper", () => {
  const helpers = read("src/utils/common/overlay/app-overlay-helpers.ts");
  const account = helpers.slice(
    helpers.indexOf("export const buildClaudeAccountOverlayPayload"),
    helpers.indexOf("export const buildTrackedClaudeOverlayPayload"),
  );
  assert.match(account, /resetCredits\?: ClaudeResetCredits \| null/);
  assert.match(account, /\.\.\.resetCreditsToOverlayFields\(resetCredits\)/);
  const tracked = helpers.slice(helpers.indexOf("export const buildTrackedClaudeOverlayPayload"));
  assert.match(tracked, /prev\?\.provider === "claude" \? prev : null,\s*resetCredits,/);
});

test("reset credits hook caches counts for Claude cards and the tracked overlay account", () => {
  const hook = read("src/hooks/claude/useClaudeResetCredits.ts");
  assert.match(hook, /loadClaudeResetCreditsEnabled\(\)/);
  assert.match(hook, /CLAUDE_RESET_CREDITS_CHANGED_EVENT/);
  assert.match(hook, /accountStatuses/);
  assert.match(hook, /trackedProvider === "claude"/);
  assert.match(hook, /trackedAccountId !== "claude-local"/);
  assert.match(hook, /requestedAccountId === "claude-local"/);
  assert.match(hook, /refreshAll/);
  assert.match(hook, /resetCreditsByAccountId/);
  assert.match(hook, /invoke<ClaudeResetCredits>\("get_claude_reset_credits"/);
  assert.match(hook, /RESET_CREDITS_POLL_MS = 3 \* 60 \* 60 \* 1000/);
  assert.match(hook, /isQuotaPollingEnabled\("claude"/);
  assert.match(hook, /document\.hidden/);
  assert.match(hook, /RESET_SWEEP_STAGGER_MIN_MS/);
  assert.match(hook, /authenticated === false/);
  assert.match(hook, /stale:\s*true/);
});

test("Claude reset count polling and all visible badges honor the same opt-in setting", () => {
  const hook = read("src/hooks/claude/useClaudeResetCredits.ts");
  assert.match(hook, /resetCreditsByAccountId: enabled \? resultsByAccountId : \{\}/);
  assert.match(hook, /const resetCredits = enabled && accountId/);
  assert.match(hook, /if \(!loadClaudeResetCreditsEnabled\(\)\) return null;/);
  assert.match(hook, /if \(!enabled\) return;/);
  const extras = read("src/hooks/app/tracking/overlayTrackedExtras.ts");
  assert.match(extras, /const showResets = loadClaudeResetCreditsEnabled\(\);/);
  assert.match(
    extras,
    /resetCredits: showResets \? \(resetCreditsByAccountId\[id\] \?\? null\) : null/,
  );
  const cards = read("src/components/claude/ClaudeAccountCards.tsx");
  assert.match(cards, /<AccountResetCount/);
});

test("overlay publisher wires the hook into the tracked Claude payload and overlay refresh", () => {
  const usage =
    read("src/hooks/app/tracking/useAppUsageAndOverlay.ts") +
    read("src/hooks/app/tracking/trackedAccountRefresh.ts") +
    read("src/hooks/app/tracking/overlayTrackedExtras.ts");
  assert.match(usage, /useClaudeResetCredits\(/);
  assert.match(usage, /resetCreditsByAccountId/);
  assert.match(usage, /buildTrackedClaudeOverlayPayload\(\{[\s\S]*?resetCredits,[\s\S]*?\}\)/);
  assert.match(usage, /refreshResetCredits\(true,\s*accountId/);
});

test("Settings > Monitoring offers an off-by-default opt-in with a risk note", () => {
  const modal = read("src/components/common/settings/SettingsModal.tsx");
  const row = read("src/components/common/settings-fields/ClaudeResetCreditsSetting.tsx");
  const icon = read("src/components/common/icons/ClaudeResetCreditsIcon.tsx");
  assert.match(modal, /<MonitoringToggles \/>/);
  assert.match(
    read("src/components/common/settings-fields/MonitoringToggles.tsx"),
    /<ClaudeResetCreditsSetting \/>/,
  );
  assert.match(row, /SettingsSwitchRow/);
  assert.match(row, /Show Claude reset count/);
  assert.match(row, /icon=\{<ClaudeResetCreditsIcon \/>\}/);
  assert.match(icon, /export const ClaudeResetCreditsIcon/);
  assert.match(icon, /viewBox="0 0 1024 1024"/);
  assert.match(icon, /M983\.902 815\.94/);
  assert.doesNotMatch(row, /Experimental/);
  assert.match(row, /unofficial/i);
  assert.match(row, /OFF stops these queries and hides the badges/);
  assert.match(row, /extra-usage amounts on account and hover cards when available/);
  assert.doesNotMatch(row, /<ExperimentalTag \/>/);
  assert.match(row, /useState\(\(\) => loadClaudeResetCreditsEnabled\(\)\)/);
  assert.match(row, /saveClaudeResetCreditsEnabled\(next\)/);
});

test("Claude behavior settings group Antigravity & ChatGPT Codex before Claude Code at bottom", () => {
  const behavior = read("src/components/common/settings/BehaviorSettingsSection.tsx");
  const agCodexPosition = behavior.indexOf("Antigravity & ChatGPT Codex");
  const claudeGroupPosition = behavior.indexOf("Claude Code");
  const lowUsagePosition = behavior.indexOf("Reduce frequency refresh claude code usage");
  const persistentMonitorPosition = behavior.indexOf("Persistent AG monitor");

  assert.notEqual(agCodexPosition, -1);
  assert.notEqual(claudeGroupPosition, -1);
  assert.notEqual(lowUsagePosition, -1);
  assert.notEqual(persistentMonitorPosition, -1);
  assert.ok(agCodexPosition < claudeGroupPosition);
  assert.ok(persistentMonitorPosition < lowUsagePosition);
});

test("reset credits hook explains skips and surfaces request failures in session logs", () => {
  const hook = read("src/hooks/claude/useClaudeResetCredits.ts");
  assert.match(hook, /logFrontend\(\s*"INFO",\s*"claude:resets"/);
  assert.match(hook, /no Claude account is tracked in the overlay/);
  assert.match(hook, /logFrontend\("WARN", "claude:resets", "Reset count request failed"/);
  const accounts = read("src-tauri/src/claude/accounts.rs");
  assert.match(accounts, /\[claude_resets\] unknown account/);
});

test("reset credits cache uses 90s failure TTL and invalidates on credentials mtime change", () => {
  const mod = read("src-tauri/src/claude/accounts/resets/mod.rs");
  assert.match(mod, /FAILURE_CACHE_TTL_SECS:\s*i64\s*=\s*90/);
  assert.match(mod, /credentials_mtime:\s*Option<u64>/);
  assert.match(mod, /\.credentials\.json/);
  assert.match(mod, /entry\.credentials_mtime != current_credentials_mtime/);
});

test("claude --version lookup includes npm, local bin, and homebrew fallbacks", () => {
  const client = read("src-tauri/src/claude/accounts/resets/client.rs");
  assert.match(client, /npm.*claude\.cmd/s);
  assert.match(client, /\.local.*bin/s);
  assert.match(client, /\/usr\/local\/bin\/claude/);
  assert.match(client, /\/opt\/homebrew\/bin\/claude/);
});

test("unavailable badge tooltip always includes reason and clarifies RC? is not zero", () => {
  const badge = read("src/components/claude/ClaudeResetUnavailableBadge.tsx");
  const tooltipMatches = badge.match(/this does not mean 0 remaining resets/g) ?? [];
  assert.equal(tooltipMatches.length, 2);
  const reasonMatches = badge.match(/\$\{reason\}/g) ?? [];
  assert.equal(reasonMatches.length, 2);
});

test("ClaudeResetCreditsDialog offers Open Claude Usage Settings when ineligible or unavailable", () => {
  const dialog = read("src/components/claude/profiles/ClaudeResetCreditsDialog.tsx");
  assert.match(dialog, /https:\/\/claude\.ai\/settings\/usage/);
  assert.match(dialog, /openUrl\(/);
  assert.match(dialog, /window\.open\(/);
  assert.match(dialog, /Open Claude Usage Settings/);
  assert.match(
    dialog,
    /credits\?\.status === "ineligible" \|\| credits\?\.status === "unavailable"/,
  );
});

test("Claude Desktop LevelDB fallback verifies account email and stays read-only", () => {
  const desktop = read("src-tauri/src/claude/accounts/resets/desktop.rs");
  const mod = read("src-tauri/src/claude/accounts/resets/mod.rs");
  assert.match(desktop, /pub fn read_verified_desktop_resets\(/);
  assert.match(desktop, /pub fn scan_desktop_leveldb_dir\(/);
  assert.match(desktop, /Local Storage/);
  assert.match(desktop, /leveldb/);
  assert.match(desktop, /"ldb".*"log"/);
  assert.doesNotMatch(desktop, /Cookies/i);
  assert.match(desktop, /"\\"cedar_ember\\""/);
  assert.match(desktop, /credits\.status == "available" \|\| credits\.status == "none"/);
  assert.match(mod, /desktop::read_verified_desktop_resets\(/);
  assert.match(mod, /result\.status == "ineligible" \|\| result\.status == "unavailable"/);
});

test("Claude reset dialog supports stale 429 notice, manual Refresh, and backend usage piggyback", () => {
  const dialog = read("src/components/claude/profiles/ClaudeResetCreditsDialog.tsx");
  const accounts = read("src-tauri/src/claude/accounts.rs");
  const resetCount = read("src/components/common/accounts/AccountResetCount.tsx");
  const badge = read("src/components/claude/ClaudeResetUnavailableBadge.tsx");

  assert.match(dialog, /CLAUDE_RESET_CREDITS_UPDATED_EVENT/);
  assert.match(dialog, /handleManualRefresh/);
  assert.match(dialog, /Showing cached reset count/);
  assert.match(accounts, /reset_credits_outcome_for_config\(/);
  assert.match(accounts, /scheduler\.ingest_api_snapshot\(/);
  assert.match(resetCount, /account-reset-count--stale/);
  assert.match(badge, /formatRetryAfterTime/);
});
