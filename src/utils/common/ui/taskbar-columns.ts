import {
  isArgonPoolModel,
  isGeminiOnlyPool,
  normalizeAntigravityPoolLabel,
} from "../../antigravity/quota/antigravity-quota.js";
import type { OverlayAccountData, OverlayClaudeGuardrails } from "../overlay-types";
import { accountInitial } from "../accounts/account-initial.js";
import { listOverlayAccounts } from "../overlay/overlay-extra-accounts.js";
import { resolveOverlayPlatformName } from "../overlay/overlay-tooltip.js";

/** Model-family logo shown instead of a text label (Antigravity rows). */
export type TaskbarLineIcon = "gemini" | "claude" | "gemini-4" | null;

/** One taskbar text line: a short label (or family logo) and one or two percentages. */
export interface TaskbarLine {
  key: string;
  label: string;
  icon: TaskbarLineIcon;
  values: Array<number | null>;
}

export interface TaskbarMeter {
  label: string;
  percent: number | null;
  /** ISO time the window resets; formatted when drawn, like the account cards do. */
  resetAt: string | null;
  disabled: boolean;
}

/** One block of the hover card: a model family, or the account's own usage windows. */
export interface TaskbarSection {
  title: string | null;
  icon: TaskbarLineIcon;
  meters: TaskbarMeter[];
}

/** Everything the taskbar hover card shows; a smaller take on the expanded account card. */
export interface TaskbarTooltipDetails {
  provider: OverlayAccountData["provider"];
  accountId?: string | null;
  title: string;
  email: string;
  platform: string;
  tier: string | null;
  resetCount: number | null;
  monthlyBudgetRemainingLabel?: string | null;
  loading: boolean;
  refreshFeedback?: OverlayAccountData["refreshFeedback"];
  sections: TaskbarSection[];
  guardrails?: OverlayClaudeGuardrails | null;
}

export interface TaskbarColumn {
  key: string;
  accountId?: string | null;
  provider: OverlayAccountData["provider"];
  label: string;
  initial: string;
  email: string;
  avatarUrl: string | null;
  tier: string | null;
  lines: TaskbarLine[];
  argonWeeklyPercent?: number | null;
  details: TaskbarTooltipDetails;
  resetCount: number | null;
  loading: boolean;
}

export const MAX_TASKBAR_LINES = 2;

const finite = (value: number | null | undefined): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

/** Short window label as on the overlay bars: 5H, 7D or MO. */
export function shortWindowLabel(label: string): string {
  const l = label.toLowerCase();
  if (l.includes("month")) return "MO";
  if (l.includes("5h") || l.includes("5-hour") || l.includes("5 hour")) return "5H";
  if (l.includes("week") || l === "wk" || l === "7d") return "7D";
  return label.slice(0, 3).toUpperCase();
}

const familyIcon = (label: string): TaskbarLineIcon =>
  isArgonPoolModel(label) ? "gemini" : /gemini/i.test(label) ? "gemini" : "claude";

export function buildTaskbarSections(card: OverlayAccountData): TaskbarSection[] {
  if (card.quotaRows?.length) {
    const geminiOnly =
      card.provider === "antigravity" && isGeminiOnlyPool(card.quotaRows.map((row) => row.label));
    return card.quotaRows.map((row) => {
      const weeklyMeter: TaskbarMeter = {
        label: "7D",
        percent: finite(row.weeklyPercent),
        resetAt: row.weeklyResetAt ?? null,
        disabled: Boolean(row.weeklyDisabled),
      };
      const fiveHourMeter: TaskbarMeter = {
        label: "5H",
        percent: finite(row.fiveHourPercent),
        resetAt: row.fiveHourResetAt ?? null,
        disabled: Boolean(row.fiveHourDisabled),
      };
      return {
        title: geminiOnly
          ? null
          : card.provider === "antigravity"
            ? normalizeAntigravityPoolLabel(row.label)
            : row.label,
        icon: geminiOnly ? null : familyIcon(row.label),
        meters:
          isArgonPoolModel(row.label) || row.weeklyOnly
            ? [weeklyMeter]
            : [fiveHourMeter, weeklyMeter],
      };
    });
  }
  if (card.singleBars?.length) {
    const meters = card.singleBars.map((bar) => ({
      label: shortWindowLabel(bar.label),
      percent: finite(bar.percent),
      resetAt: bar.resetAt ?? null,
      disabled: Boolean(bar.disabled),
    }));
    return [{ title: null, icon: null, meters }];
  }
  const meters = [
    {
      label: "5H",
      percent: finite(card.fiveHourPercent),
      resetAt: card.fiveHourResetAt ?? null,
      disabled: false,
    },
    {
      label: "7D",
      percent: finite(card.weeklyPercent),
      resetAt: card.weeklyResetAt ?? null,
      disabled: false,
    },
  ];
  return [{ title: null, icon: null, meters }];
}

/** Families become one line each ("5H%/7D%"); otherwise one line per usage window. */
export function buildTaskbarLines(sections: TaskbarSection[]): TaskbarLine[] {
  const families = sections.filter((section) => section.title !== null);
  if (families.length) {
    return families.slice(0, MAX_TASKBAR_LINES).map((section, index) => ({
      key: `${section.title}-${index}`,
      label: section.title ?? "",
      icon: section.icon,
      values: section.meters.map((meter) => meter.percent),
    }));
  }
  return sections
    .flatMap((section) => section.meters)
    .slice(0, MAX_TASKBAR_LINES)
    .map((meter, index) => ({
      key: `${meter.label}-${index}`,
      label: meter.label,
      icon: null,
      values: [meter.percent],
    }));
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function buildTaskbarColumns(
  payload: OverlayAccountData | null | undefined,
): TaskbarColumn[] {
  return listOverlayAccounts(payload).map((card, index) => {
    const label = card.label?.trim() || card.email?.trim() || "Account";
    const email = card.email?.trim() || "";
    const tier = card.tier?.trim() || null;
    const resetCount = finite(card.resetCount);
    const loading = Boolean(card.loading);
    const monthlyBudget = finite(card.monthlyBudgetRemainingUsd);
    const sections = buildTaskbarSections(card);
    const argonSection =
      sections.length > 2
        ? sections.find((section) => Boolean(section.title && isArgonPoolModel(section.title)))
        : undefined;
    const argonWeeklyPercent = argonSection
      ? (argonSection.meters.find((m) => m.label === "7D")?.percent ??
        argonSection.meters[0]?.percent ??
        null)
      : undefined;
    return {
      key: card.accountId || `${card.provider}-${index}`,
      accountId: card.accountId ?? null,
      provider: card.provider,
      label,
      initial: accountInitial([label]),
      email,
      avatarUrl: card.avatarUrl || null,
      tier,
      lines: buildTaskbarLines(sections),
      ...(argonWeeklyPercent !== undefined ? { argonWeeklyPercent } : {}),
      details: {
        provider: card.provider,
        accountId: card.accountId ?? null,
        title: label,
        email,
        platform: resolveOverlayPlatformName(card.provider),
        tier,
        resetCount: resetCount !== null && resetCount > 0 ? resetCount : null,
        monthlyBudgetRemainingLabel:
          monthlyBudget !== null && monthlyBudget >= 0 ? usd.format(monthlyBudget) : null,
        loading,
        sections,
        ...(card.refreshFeedback ? { refreshFeedback: card.refreshFeedback } : {}),
        guardrails: card.claudeGuardrails ?? null,
      },
      resetCount,
      loading,
    };
  });
}

export function formatTaskbarPercent(percent: number | null): string {
  return percent === null ? "–" : `${Math.round(Math.max(0, Math.min(100, percent)))}%`;
}

export function formatTaskbarValues(values: Array<number | null>): string {
  return values.map(formatTaskbarPercent).join("/");
}

/** Plain-text summary (accessibility and fallback for the hover card). */
export function taskbarTooltipText(column: TaskbarColumn): string {
  const who =
    column.email && column.email !== column.label
      ? `${column.label} - ${column.email}`
      : column.label;
  const lines = column.lines.map((line) => `${line.label} ${formatTaskbarValues(line.values)}`);
  return [who, ...lines].join(" · ");
}
