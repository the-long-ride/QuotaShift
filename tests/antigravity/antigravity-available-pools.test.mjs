import test from "node:test";
import assert from "node:assert/strict";

import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve, dirname } from "node:path";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
const require = createRequire(import.meta.url);
const modules = new Map();
function load(relative) {
  const path = resolve(relative);
  if (modules.has(path)) return modules.get(path).exports;
  const module = { exports: {} };
  modules.set(path, module);
  const source = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  const localRequire = (specifier) => {
    if (!specifier.startsWith(".")) return require(specifier);
    const base = resolve(dirname(path), specifier).replace(/\.js$/, "");
    const candidate = [base + ".ts", base + ".tsx"].find(existsSync);
    return candidate ? load(candidate) : require(specifier);
  };
  new Function("require", "module", "exports", source)(localRequire, module, module.exports);
  return module.exports;
}
const { buildTaskbarColumns } = load("src/utils/common/ui/taskbar-columns.ts");
const { buildAntigravityOverlayRows } = load(
  "src/utils/common/overlay/app-overlay-quota-builders.ts",
);
const { aggregateCloudQuotasIntoPools, isGeminiOnlyPool, isHiddenPoolModel } = load(
  "src/utils/antigravity/quota/antigravity-quota.ts",
);
const { isWeeklyOnlyAntigravityPlan } = load(
  "src/utils/antigravity/quota/antigravity-tier-summary.ts",
);
const { AntigravityQuotaRows } = load("src/components/antigravity/AntigravityQuotaRows.tsx");
const { OverlayCard } = load("src/components/overlay/OverlayCard.tsx");
const { QuotaRefreshFrame } = load("src/components/common/accounts/QuotaRefreshFeedback.tsx");
const { TaskbarColumn } = load("src/components/taskbar/TaskbarColumn.tsx");
const { TaskbarTooltipCard } = load("src/components/taskbar/TaskbarTooltipCard.tsx");
const { resolveAntigravityCardDisplay } = load(
  "src/components/antigravity/modal/antigravity-card-helpers.ts",
);

const gemini = {
  family: "gemini",
  modelId: "gemini_pool",
  displayName: "Gemini Models",
  fiveHourPercent: 80,
  weeklyPercent: 40,
};
test("Gemini-only taskbar has two window lines without family icons or headings", () => {
  const rows = buildAntigravityOverlayRows([gemini]);
  const [column] = buildTaskbarColumns({ provider: "antigravity", label: "Test", quotaRows: rows });
  assert.deepEqual(
    column.lines.map((l) => [l.label, l.icon, l.values]),
    [
      ["5H", null, [80]],
      ["7D", null, [40]],
    ],
  );
  assert.equal(column.details.sections[0].title, null);
  assert.equal(column.details.sections[0].icon, null);
});
test("overlay aggregates per-model pool values instead of selecting the first model", () => {
  const rows = buildAntigravityOverlayRows([
    gemini,
    { ...gemini, modelId: "gemini-flash", fiveHourPercent: 20 },
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].fiveHourPercent, 20);
});

test("Gemini-only account card uses two Codex-style limits without model headers", () => {
  const markup = renderToStaticMarkup(
    React.createElement(AntigravityQuotaRows, {
      quotas: [{ model: "Gemini Models", fiveHourPercent: 80, weeklyPercent: 40 }],
    }),
  );
  assert.ok(!markup.includes("quota-item-header"));
  assert.ok(!markup.includes("Gemini"));
  assert.equal((markup.match(/class="quota-limit-col"/g) || []).length, 2);
  assert.ok(markup.includes("grid-template-columns:repeat(2, 1fr)"));
});
test("Gemini-only overlay has two bars without Gemini icon or wide layout", () => {
  const data = {
    provider: "antigravity",
    label: "Test",
    quotaRows: buildAntigravityOverlayRows([gemini]),
  };
  const markup = renderToStaticMarkup(
    React.createElement(OverlayCard, {
      data,
      avatarError: false,
      setAvatarError: () => {},
      showTooltip: false,
      tooltipText: null,
    }),
  );
  assert.ok(!markup.includes("overlay-family-logo"));
  assert.ok(!markup.includes("glass-card--wide"));
  assert.equal((markup.match(/class="overlay-progress-track"/g) || []).length, 2);
});
test("successful cloud response replaces obsolete exact quotas; errors retain cached quota", () => {
  const old = [{ model: "Claude & OpenAI Models", fiveHourPercent: 10 }];
  const account = { id: "test", quotas: old };
  assert.deepEqual(
    resolveAntigravityCardDisplay(account, {
      cloudQuotas: [gemini],
      quotas: old,
    }).displayQuotas.map((q) => q.model),
    ["Gemini Models"],
  );
  assert.deepEqual(
    resolveAntigravityCardDisplay(account, { cloudQuotas: [], quotas: old }).displayQuotas,
    [],
  );
  assert.deepEqual(
    resolveAntigravityCardDisplay(account, { error: "offline", quotas: old }).displayQuotas,
    old,
  );
});

test("grouped cloud summary also checks model availability before aggregation", () => {
  const source = readFileSync("src-tauri/src/antigravity/usage.rs", "utf8");
  const branch = source.slice(
    source.indexOf("if let Some(summary)"),
    source.indexOf("let (primary_quotas"),
  );
  assert.match(
    branch,
    /aggregate_antigravity_quotas\(\s*models_response\.as_ref\(\),\s*Some\(&summary\)/,
  );
});

test("legacy Claude pool uses Claude-only labels and icons across displays", () => {
  const quotas = [
    { model: "Gemini Models", fiveHourPercent: 80, weeklyPercent: 40 },
    { model: "Claude & OpenAI Models", fiveHourPercent: 60, weeklyPercent: 30 },
  ];
  const markup = renderToStaticMarkup(React.createElement(AntigravityQuotaRows, { quotas }));
  assert.equal((markup.match(/class="quota-item-header"/g) || []).length, 2);
  assert.match(markup, /data-tooltip="Claude Models"/);
  assert.match(markup, /viewBox="0 0 100 100"/);
  assert.doesNotMatch(markup, /OpenAI|viewBox="0 0 512 512"/);
  const rows = buildAntigravityOverlayRows([
    gemini,
    { ...gemini, modelId: "claude_pool", displayName: "Claude & OpenAI Models", family: "claude" },
  ]);
  assert.deepEqual(
    rows.map((row) => row.label),
    ["Gemini", "Claude"],
  );
  const [column] = buildTaskbarColumns({
    provider: "antigravity",
    label: "Test",
    quotaRows: [rows[0], { ...rows[1], label: "Claude & OpenAI" }],
  });
  assert.equal(column.details.sections[1].title, "Claude");
  assert.deepEqual(
    column.lines.map((line) => line.icon),
    ["gemini", "claude"],
  );
  const overlay = renderToStaticMarkup(
    React.createElement(OverlayCard, {
      data: { provider: "antigravity", label: "Test", quotaRows: rows },
      avatarError: false,
      setAvatarError: () => {},
      showTooltip: false,
    }),
  );
  assert.ok(overlay.includes("glass-card--wide"));
  assert.equal((overlay.match(/class="overlay-family-logo"/g) || []).length, 2);
  assert.match(overlay, /class="overlay-claude-logo"/);
  assert.doesNotMatch(overlay, /viewBox="0 0 512 512"/);
  const taskbar = renderToStaticMarkup(
    React.createElement(TaskbarColumn, {
      column,
      onClick: () => {},
      onMouseEnter: () => {},
      onMouseLeave: () => {},
    }),
  );
  assert.match(taskbar, /class="taskbar-claude-logo"/);
  assert.doesNotMatch(taskbar, /viewBox="0 0 512 512"/);

  const tooltip = renderToStaticMarkup(
    React.createElement(TaskbarTooltipCard, { details: column.details }),
  );
  assert.match(tooltip, /class="taskbar-claude-logo"/);
  assert.doesNotMatch(tooltip, /OpenAI|viewBox="0 0 512 512"/);

  const [codex] = buildTaskbarColumns({ provider: "codex", label: "Codex" });
  const codexTooltip = renderToStaticMarkup(
    React.createElement(TaskbarTooltipCard, { details: codex.details }),
  );
  assert.match(codexTooltip, /viewBox="0 0 512 512"/);
});
test("local exact Gemini pool preserves missing weekly values and disabled resets", () => {
  const rows = buildAntigravityOverlayRows([
    {
      model: "Gemini Models",
      fiveHourPercent: 0,
      fiveHourDisabled: true,
      fiveHourReset: "2026-10-10T00:00:00Z",
    },
  ]);
  assert.equal(rows[0].weeklyPercent, null);
  assert.equal(rows[0].fiveHourDisabled, true);
  assert.equal(rows[0].fiveHourResetAt, "2026-10-10T00:00:00Z");
});

test("saved cloud pools remain authoritative after restarting without an in-memory cache", () => {
  const old = [{ model: "Claude & OpenAI Models", fiveHourPercent: 10 }];
  assert.deepEqual(
    resolveAntigravityCardDisplay({
      id: "test",
      quotas: old,
      cloudQuotas: [gemini],
    }).displayQuotas.map((q) => q.model),
    ["Gemini Models"],
  );
  assert.deepEqual(
    resolveAntigravityCardDisplay({ id: "test", quotas: old, cloudQuotas: [] }).displayQuotas,
    [],
  );
});

test("hidden Argon pool: Pro drops the Argon weekly pool and Ultra no longer merges it into Gemini", () => {
  const proPools = aggregateCloudQuotasIntoPools([
    gemini,
    {
      family: "claude",
      modelId: "claude_gpt_pool",
      displayName: "Claude & OpenAI Models",
      fiveHourPercent: 60,
      weeklyPercent: 30,
    },
    {
      family: "argon",
      modelId: "argon_pool",
      displayName: "Gemini 4 Argon",
      weeklyPercent: 75,
      weeklyReset: "2026-10-30T00:00:00Z",
    },
  ]);
  assert.deepEqual(
    proPools.map((p) => [p.model, p.fiveHourPercent, p.weeklyPercent]),
    [
      ["Gemini Models", 80, 40],
      ["Claude Models", 60, 30],
    ],
  );

  const ultraPools = aggregateCloudQuotasIntoPools([
    {
      family: "gemini",
      modelId: "gemini-3-pro",
      displayName: "Gemini 3 Pro",
      remainingPercent: 85,
      resetAt: "2026-10-25T15:00:00Z",
    },
    {
      family: "argon",
      modelId: "gemini-4-argon",
      displayName: "Gemini 4 Argon",
      remainingPercent: 10,
      resetAt: "2026-10-25T15:00:00Z",
    },
  ]);
  assert.deepEqual(
    ultraPools.map((p) => [p.model, p.fiveHourPercent]),
    [["Gemini Models", 85]],
  );
  assert.equal(isHiddenPoolModel("Gemini 4 Argon"), true);
  assert.equal(isHiddenPoolModel("Gemini Models"), false);
});

test("window account card hides the Argon pool and shows Gemini alone without a family label", () => {
  const quotas = [
    { model: "Gemini Models", fiveHourPercent: 80, weeklyPercent: 40 },
    { model: "Gemini 4 Argon", weeklyPercent: 75, weeklyReset: "2026-10-30T00:00:00Z" },
  ];
  const markup = renderToStaticMarkup(React.createElement(AntigravityQuotaRows, { quotas }));
  assert.ok(!markup.includes("Argon"));
  assert.ok(!markup.includes("quota-model-name"));
  assert.equal((markup.match(/class="quota-limit-col"/g) || []).length, 2);
});

test("free and plus plans show only the weekly lane on the account card, overlay and taskbar", () => {
  const raw = [
    {
      family: "gemini",
      modelId: "gemini_pool",
      displayName: "Gemini Models",
      fiveHourPercent: 90,
      weeklyPercent: 40,
      weeklyReset: "2026-12-06T00:00:00Z",
    },
  ];
  const pools = aggregateCloudQuotasIntoPools(raw, Date.now(), { weeklyOnly: true });
  assert.equal(pools[0].weeklyOnly, true);
  assert.equal(pools[0].fiveHourPercent, undefined);
  assert.equal(pools[0].weeklyPercent, 40);

  const card = renderToStaticMarkup(React.createElement(AntigravityQuotaRows, { quotas: pools }));
  assert.equal((card.match(/class="quota-limit-col"/g) || []).length, 1);
  assert.ok(card.includes("repeat(1, 1fr)"));
  assert.ok(!card.includes("5 hrs"));
  assert.ok(card.includes("Weekly"));

  const rows = buildAntigravityOverlayRows(raw, "Free");
  assert.equal(rows[0].weeklyOnly, true);
  assert.equal(rows[0].fiveHourPercent, null);
  const overlay = renderToStaticMarkup(
    React.createElement(OverlayCard, {
      data: { provider: "antigravity", label: "Free", quotaRows: rows },
      avatarError: false,
      setAvatarError: () => {},
      showTooltip: false,
      tooltipText: null,
    }),
  );
  assert.equal((overlay.match(/class="overlay-metric-label"/g) || []).length, 1);
  assert.ok(overlay.includes(">7D<"));
  assert.ok(!overlay.includes(">5H<"));

  const [column] = buildTaskbarColumns({ provider: "antigravity", label: "Free", quotaRows: rows });
  assert.deepEqual(
    column.lines.map((line) => [line.label, line.values]),
    [["7D", [40]]],
  );
  assert.equal(column.details.sections[0].title, null);

  const proRows = buildAntigravityOverlayRows(raw, "Pro");
  assert.equal(proRows[0].fiveHourPercent, 90);
  assert.ok(!proRows[0].weeklyOnly);
  assert.equal(isWeeklyOnlyAntigravityPlan("Google AI Plus"), true);
  assert.equal(isWeeklyOnlyAntigravityPlan("Google AI Pro"), false);
  assert.equal(isWeeklyOnlyAntigravityPlan(null), false);
});

const manualArgonRows = [
  { label: "Gemini", fiveHourPercent: 80, weeklyPercent: 40 },
  { label: "Claude & OpenAI", fiveHourPercent: 60, weeklyPercent: 30 },
  { label: "Argon", fiveHourPercent: null, weeklyPercent: 75 },
];

test("overlay hides the Argon pool when building rows from cloud quotas", () => {
  const rows = buildAntigravityOverlayRows([
    gemini,
    {
      family: "claude",
      modelId: "claude_gpt_pool",
      displayName: "Claude & OpenAI Models",
      fiveHourPercent: 60,
      weeklyPercent: 30,
    },
    { family: "argon", modelId: "argon_pool", displayName: "Gemini 4 Argon", weeklyPercent: 75 },
  ]);
  assert.deepEqual(
    rows.map((row) => row.label),
    ["Gemini", "Claude"],
  );
});

test("overlay with >2 pools renders 3 columns with progress bars for all pools including Argon", () => {
  const rows = manualArgonRows;
  assert.equal(rows.length, 3);
  assert.equal(rows[2].label, "Argon");
  assert.equal(rows[2].fiveHourPercent, null);
  assert.equal(rows[2].weeklyPercent, 75);

  const markup = renderToStaticMarkup(
    React.createElement(OverlayCard, {
      data: { provider: "antigravity", label: "Pro", quotaRows: rows },
      avatarError: false,
      setAvatarError: () => {},
      showTooltip: false,
      tooltipText: null,
    }),
  );
  assert.ok(markup.includes("overlay-families-row--three-pools"));
  assert.equal((markup.match(/class="overlay-family-col/g) || []).length, 3);
  assert.equal((markup.match(/class="overlay-progress-track"/g) || []).length, 5);
  assert.equal((markup.match(/class="overlay-metric-label"/g) || []).length, 4);
  assert.ok(markup.includes("model-argon-logo"));
  assert.ok(markup.includes("25%"));

  const css = readFileSync("src/styles/desktop/overlay.css", "utf8");
  assert.match(
    css,
    /\.overlay-families-row--three-pools\s+\.overlay-progress-track\s*\{[\s\S]*?width:\s*20px;[\s\S]*?flex:\s*0\s+0\s+20px;/,
  );
  assert.match(
    css,
    /\.overlay-families-row--three-pools\s+\.overlay-family-col\s*\+\s*\.overlay-family-col\s*\{[\s\S]*?padding-left:\s*5px;[\s\S]*?margin-left:\s*4px;/,
  );
  assert.match(
    css,
    /\.overlay-families-row--three-pools\s+\.overlay-metric-row\s*\{[\s\S]*?gap:\s*3px;/,
  );
  assert.match(
    css,
    /\.overlay-families-row--three-pools\s+\.overlay-family-col--argon\s+\.overlay-metric-pct\s*\{[\s\S]*?width:\s*22px;/,
  );
});

test("taskbar with >2 pools shows Argon in a right-side column with divider, Gemini+4 logo, and weekly %", () => {
  const rows = manualArgonRows;
  const [column] = buildTaskbarColumns({ provider: "antigravity", label: "Pro", quotaRows: rows });
  assert.deepEqual(
    column.lines.map((line) => line.icon),
    ["gemini", "claude"],
  );
  assert.equal(column.argonWeeklyPercent, 75);
  assert.equal(column.details.sections[2].title, "Argon");
  assert.equal(column.details.sections[2].icon, "gemini");

  const markup = renderToStaticMarkup(
    React.createElement(TaskbarColumn, {
      column,
      onHover: () => {},
      onLeave: () => {},
      onOpen: () => {},
    }),
  );
  assert.ok(markup.includes("taskbar-argon-divider"));
  assert.ok(markup.includes("taskbar-argon-col"));
  assert.ok(markup.includes("model-argon-logo"));
  assert.ok(markup.includes("25%"));
});

test("legacy saved Argon Models pools are hidden too", () => {
  const pools = aggregateCloudQuotasIntoPools([
    gemini,
    { family: "argon", modelId: "argon_pool", displayName: "Argon Models", weeklyPercent: 75 },
  ]);
  assert.deepEqual(
    pools.map((p) => [p.model, p.weeklyPercent]),
    [["Gemini Models", 40]],
  );
  assert.equal(isGeminiOnlyPool(["Gemini 4 Argon"]), false);
  assert.equal(isGeminiOnlyPool(pools.map((p) => p.model)), true);
});

test("raw Argon cloud record with a 5-hour reset is not promoted into Argon weekly", () => {
  const now = Date.parse("2026-11-15T11:31:00Z");
  const fiveHourReset = "2026-11-15T15:30:00Z";
  const pools = aggregateCloudQuotasIntoPools(
    [
      {
        family: "gemini",
        modelId: "gemini_pool",
        displayName: "Gemini Models",
        fiveHourPercent: 75,
        fiveHourReset,
        weeklyPercent: 86,
        weeklyReset: "2026-11-22T05:30:00Z",
      },
      {
        family: "argon",
        modelId: "gemini-4-argon",
        displayName: "Gemini 4 Argon",
        remainingPercent: 75,
        resetAt: "2026-11-15T15:30:01Z",
      },
    ],
    now,
  );
  assert.deepEqual(
    pools.map((p) => p.model),
    ["Gemini Models"],
  );
});

test("overlay multi-family row stretches columns and vertically centers Argon single % value with aligned logo", () => {
  const css = readFileSync("src/styles/desktop/overlay.css", "utf8");
  assert.match(css, /\.overlay-families-row\s*\{[\s\S]*?align-items:\s*stretch;/);
  assert.match(css, /\.overlay-family-col--argon\s*\{[\s\S]*?justify-content:\s*flex-start;/);
  assert.match(
    css,
    /\.overlay-family-col--argon\s+\.overlay-metric-row\s*\{[\s\S]*?flex:\s*1;[\s\S]*?align-items:\s*center;/,
  );
});

test("TaskbarColumn in vertical mode hides Antigravity pool icons and omits % on pool rows while preserving dashes", () => {
  const verticalColumn = {
    id: "antigravity:test",
    provider: "antigravity",
    badge: "PRO",
    initial: "A",
    isActive: false,
    argonWeeklyPercent: 100,
    lines: [
      { key: "g", icon: "gemini", values: [97, 99], minValue: 97 },
      { key: "c", icon: "claude", values: [100, null], minValue: 100 },
      { key: "w", label: "7D", values: [13], minValue: 13 },
    ],
    details: { label: "Test", email: "test@example.com", sections: [] },
  };
  const verticalMarkup = renderToStaticMarkup(
    React.createElement(TaskbarColumn, {
      column: verticalColumn,
      vertical: true,
      onHover: () => {},
      onLeave: () => {},
      onOpen: () => {},
    }),
  );
  const textOnly = verticalMarkup
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  assert.ok(!verticalMarkup.includes("taskbar-line-icon"));
  assert.ok(!verticalMarkup.includes("model-argon-logo"));
  assert.ok(!verticalMarkup.includes("taskbar-argon-logo"));
  assert.ok(verticalMarkup.includes("taskbar-value--no-prefix"));
  assert.ok(!textOnly.includes("3%"));
  assert.ok(!textOnly.includes("1%"));
  assert.ok(!verticalMarkup.includes(">0%<"));
  assert.ok(textOnly.includes("3 / 1"));
  assert.ok(textOnly.includes("0 / –"));
  assert.ok(verticalMarkup.includes(">0<"));
  assert.ok(verticalMarkup.includes(">87%<"));
});

test("weekly-only plans keep the Claude pool's 5-hour lane and only trim Gemini", () => {
  const raw = [
    {
      family: "gemini",
      modelId: "gemini_pool",
      displayName: "Gemini Models",
      fiveHourPercent: 90,
      weeklyPercent: 40,
    },
    {
      family: "claude",
      modelId: "claude_gpt_pool",
      displayName: "Claude & OpenAI Models",
      fiveHourPercent: 60,
      weeklyPercent: 30,
    },
  ];
  const pools = aggregateCloudQuotasIntoPools(raw, Date.now(), { weeklyOnly: true });
  assert.equal(pools[0].weeklyOnly, true);
  assert.equal(pools[0].fiveHourPercent, undefined);
  assert.ok(!pools[1].weeklyOnly);
  assert.equal(pools[1].fiveHourPercent, 60);
  assert.equal(isWeeklyOnlyAntigravityPlan("Google AI Free"), true);
  assert.equal(isWeeklyOnlyAntigravityPlan("Standard"), false);
});

test("a weekly-only Gemini pool next to the Claude pool spans the full card width", () => {
  const quotas = [
    { model: "Gemini Models", weeklyPercent: 0, weeklyOnly: true },
    { model: "Claude & OpenAI Models", fiveHourPercent: 100, weeklyPercent: 100 },
  ];
  const markup = renderToStaticMarkup(React.createElement(AntigravityQuotaRows, { quotas }));
  assert.ok(markup.includes("antigravity-quota-group antigravity-quota-group--weekly"));
  const css = readFileSync("src/styles/antigravity/antigravity.css", "utf8");
  assert.match(
    css,
    /\.antigravity-quota-group--weekly \.quota-limits-container,[\s\S]*?\{\s*grid-template-columns:\s*1fr;/,
  );
});

test("quota refresh feedback remounts at the current flash time and does not replay an expired flash", (t) => {
  t.mock.method(Date, "now", () => 1900);
  const render = (feedback) =>
    renderToStaticMarkup(React.createElement(QuotaRefreshFrame, { feedback }));
  assert.match(render({ phase: "loading" }), /Refreshing quota/);
  assert.match(
    render({ phase: "success", expiresAt: 2000, flashId: 1 }),
    /--quota-refresh-elapsed:-900ms/,
  );
  assert.equal(render({ phase: "success", expiresAt: 1900, flashId: 1 }), "");
  assert.equal(render(undefined), "");
});
