import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as jsxRuntime from "react/jsx-runtime";
import { createPollingHookHarness } from "../helpers/polling-hook-harness.mjs";

const read = (path) => fs.readFileSync(path, "utf8");

test("all provider account bars expose the shared right-most sort menu", () => {
  const ag = read("src/components/antigravity/AntigravityTab.tsx");
  const codexTab = read("src/components/codex/CodexTab.tsx");
  const codex = read("src/components/codex/cards/CodexAccountBar.tsx");
  const claude = read("src/components/claude/ClaudeTab.tsx");
  const menu = read("src/components/common/accounts/AccountSortMenu.tsx");
  const css = read("src/styles/accounts/account-sort-menu.css");
  const imports = read("src/styles.css");

  assert.match(ag, /<AccountSortMenu\s+provider="antigravity"/);
  assert.match(ag, /sortAntigravityAccountIds/);
  assert.ok(ag.lastIndexOf("<AccountSortMenu") > ag.lastIndexOf("Best"));

  assert.match(codexTab, /<CodexAccountBar/);
  assert.match(codex, /<AccountSortMenu\s+provider="codex"/);
  assert.match(codex, /sortCodexAccountIds/);
  assert.ok(codex.lastIndexOf("<AccountSortMenu") > codex.lastIndexOf("Best"));

  assert.match(claude, /<AccountSortMenu\s+provider="claude"/);
  assert.match(claude, /sortClaudeAccountIds/);
  assert.ok(claude.lastIndexOf("<AccountSortMenu") > claude.lastIndexOf("TrackCurrentAccountIcon"));

  for (const label of ["Alias name", "Email", "Tier", "Usage", "Last used"]) {
    assert.ok(menu.includes(label));
  }
  assert.match(menu, /aria-label="Sort accounts"/);
  assert.match(menu, /aria-haspopup="menu"/);
  assert.match(menu, /viewBox="0 0 1024 1024"/);
  assert.match(menu, /M384 96a32 32/);

  assert.match(imports, /account-sort-menu\.css/);
  assert.match(css, /\.account-sort-menu/);
  assert.match(css, /\.account-sort-direction-btn/);
});

test("Claude profiles use persistent pointer-card ordering like other provider tabs", () => {
  const tab = read("src/components/claude/ClaudeTab.tsx");
  const cards = read("src/components/claude/ClaudeAccountCards.tsx");
  const hook = read("src/components/claude/useClaudeTabReorder.ts");
  const monitor = read("src/hooks/claude/useClaudeAccountMonitor.ts");
  const ordering = read("src/hooks/claude/useClaudeAccountOrdering.ts");
  const constants = read("src/utils/common/backup/app-constants.ts");
  const app = read("src/App.tsx");
  const rust = read("src-tauri/src/claude/accounts.rs");

  assert.match(tab, /useClaudeTabReorder/);
  assert.match(cards, /CardDragHandle/);
  assert.match(cards, /data-sortable-account-id/);
  assert.match(cards, /account-card--dragging/);
  assert.match(hook, /usePointerCardReorder/);

  assert.match(constants, /CLAUDE_ORDER_KEY/);
  assert.match(constants, /CLAUDE_LAST_USED_KEY/);
  assert.match(monitor, /useClaudeAccountOrdering/);
  assert.match(ordering, /saveAccountOrder\(CLAUDE_ORDER_KEY/);
  assert.match(ordering, /loadAccountOrder\(CLAUDE_ORDER_KEY/);
  assert.match(ordering, /sortByOrderValue/);
  assert.match(ordering, /lastUsedAt/);
  assert.match(app, /onReorder=\{handleReorderClaudeAccounts\}/);

  assert.match(rust, /active: active_profile_keys\.contains\(&key\)/);
});

function nodesWithRole(tree, role) {
  if (Array.isArray(tree)) return tree.flatMap((child) => nodesWithRole(child, role));
  if (!tree?.props) return [];
  return [...(tree.props.role === role ? [tree] : []), ...nodesWithRole(tree.props.children, role)];
}

for (const provider of ["antigravity", "claude", "codex"]) {
  test(`${provider}: reset-time menu offers supported windows and dispatches both directions`, async (t) => {
    const harness = createPollingHookHarness();
    const { AccountSortMenu } = harness.transpileAndLoadModule(
      "src/components/common/accounts/AccountSortMenu.tsx",
      { "react/jsx-runtime": jsxRuntime },
    );
    const previousDocument = globalThis.document;
    globalThis.document = new EventTarget();
    t.after(() => {
      harness.unmount();
      if (previousDocument === undefined) delete globalThis.document;
      else globalThis.document = previousDocument;
    });

    const calls = [];
    harness.setRender((props) =>
      AccountSortMenu({ provider, onSort: (...args) => calls.push(args), ...props }),
    );
    let tree = await harness.mount({ disabled: true });
    assert.equal(tree.props.children[0].props.disabled, true);
    assert.equal(nodesWithRole(tree, "menu").length, 0);
    tree = await harness.rerender({ disabled: false });
    const expected = [
      ["5 hours", "reset5h"],
      ["7 days", "reset7d"],
      ...(provider === "codex" ? [["Monthly", "resetMonthly"]] : []),
    ];
    for (const [label, field] of expected) {
      for (const [direction, order] of [
        ["asc", "soonest"],
        ["desc", "latest"],
      ]) {
        tree.props.children[0].props.onClick();
        tree = await harness.flush();
        const [group] = nodesWithRole(tree, "group");
        assert.equal(group.props["aria-label"], "Reset time");
        const buttons = nodesWithRole(group, "menuitem");
        assert.equal(buttons.length, expected.length * 2);
        const button = buttons.find(
          (node) => node.props["aria-label"] === `${label} reset time: ${order} first`,
        );
        assert.equal(button.props.children, direction === "asc" ? "Asc" : "Desc");
        assert.equal(button.props["data-tooltip"], button.props["aria-label"]);
        button.props.onClick();
        tree = await harness.flush();
        assert.deepEqual(calls.pop(), [field, direction]);
        assert.equal(calls.length, 0);
        assert.equal(tree.props.children[0].props["aria-expanded"], false);
        assert.equal(nodesWithRole(tree, "menu").length, 0);
      }
    }
  });
}
