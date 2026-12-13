import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL("../../" + path, import.meta.url), "utf8");

test("profile cards expose a named login terminal button even when signed out", () => {
  const cards = read("src/components/claude/ClaudeAccountCards.tsx");
  const ui = read("src/components/claude/ClaudeProfileTerminalButton.tsx");
  assert.match(cards, /<ClaudeProfileTerminalButton\s+account=\{account\}/);
  assert.ok(
    cards.indexOf("<ClaudeProfileTerminalButton") < cards.indexOf("<ClaudeUnauthenticatedCardBody"),
  );
  assert.match(ui, /aria-label=\{.*Open Claude Code terminal/);
  assert.match(
    ui,
    /data-tooltip=\{error \|\| `Open Claude Code CLI with profile \$\{profileLabel\} in Terminal`\}/,
  );
  assert.match(ui, /invoke\("open_claude_profile_terminal",\s*\{\s*configDir:\s*account.configDir/);
  assert.doesNotMatch(ui, /launcherCommand/);
});

test("the web demo previews login without using the native command", () => {
  const site = read("site/components/demo/DashboardDemoSurface.tsx");
  assert.match(site, /<ClaudeProfileTerminalContext.Provider/);
  assert.match(site, /no terminal was opened/i);
  assert.doesNotMatch(site, /invoke\("open_claude_profile_terminal"/);
});
