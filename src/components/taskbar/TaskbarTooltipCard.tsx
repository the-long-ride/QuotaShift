import { useQuotaPercentMode } from "../../hooks/desktop/useQuotaPercentMode";
import { quotaPercentDisplay } from "../../utils/common/settings/quota-percent-mode";
import { useTooltipQuotaFeedback } from "./useTooltipQuotaFeedback";
import { QuotaRefreshFrame } from "../common/accounts/QuotaRefreshFeedback";
import React from "react";
import { LogicalSize, PhysicalPosition } from "@tauri-apps/api/dpi";
import type { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { ClaudeLogo } from "../claude/ClaudeLogo";
import {
  AntigravityLogo,
  GeminiFourLogo,
  OpenAILogo as SvgOpenAILogo,
} from "../common/icons/ModelLogos";
import { GuardrailShieldIcon } from "../common/icons/GuardrailShieldIcon";
import { getNativeScale } from "../../hooks/desktop/useNativeZoomCompensation";
import { anchorMonitor, moveOntoMonitor } from "./taskbar-monitor";
import {
  computeAnchoredPanelPosition,
  type PanelPlacement,
} from "../../utils/common/ui/taskbar-panel-placement";
import { GeminiLogo, barColor, resolveTierBadgeText } from "../overlay/OverlayCard";
import {
  formatTaskbarPercent,
  type TaskbarLineIcon,
  type TaskbarTooltipDetails,
} from "../../utils/common/ui/taskbar-columns";
import { formatResetCount, formatResetCountBadge } from "../../utils/common/ui/format-reset-count";
import { ResetGiftIcon } from "../common/icons/ResetGiftIcon";
import { formatCardResetLabel } from "../../utils/common/ui/reset-label";

export const TaskbarLineIconView: React.FC<{ icon: TaskbarLineIcon; size?: number }> = ({
  icon,
  size = 9,
}) => {
  if (icon === "gemini-4") {
    return (
      <span className="taskbar-line-icon">
        <GeminiFourLogo size={size} fill="white" />
      </span>
    );
  }
  if (icon === "gemini") {
    return (
      <span className="taskbar-line-icon">
        <GeminiLogo size={size} />
      </span>
    );
  }
  if (icon === "claude") {
    return (
      <span className="taskbar-line-icon">
        <ClaudeLogo size={size} className="taskbar-claude-logo" />
      </span>
    );
  }
  return null;
};

const clampPct = (value: number | null) =>
  value === null ? null : Math.max(0, Math.min(100, Math.round(value)));

/** Length of the card's fade/zoom-out; the window is hidden only after it has played. */
export const TASKBAR_TOOLTIP_EXIT_MS = 120;

/** A hide followed by a show within this long (moving between items) never plays the exit. */
export const TASKBAR_TOOLTIP_LEAVE_GRACE_MS = 150;

/** Hover card for a taskbar item: a smaller take on the expanded account card. */
export const TaskbarTooltipCard = React.forwardRef<
  HTMLDivElement,
  { details: TaskbarTooltipDetails; leaving?: boolean }
>(({ details, leaving = false }, ref) => {
  const showUsed = useQuotaPercentMode();
  const refreshFeedback = useTooltipQuotaFeedback(details);
  const tier = resolveTierBadgeText(details.provider, details.tier);
  const resets = details.resetCount;
  return (
    <div
      ref={ref}
      className={`taskbar-tooltip taskbar-tooltip--${details.provider}${leaving ? " taskbar-tooltip--leaving" : ""}`}
      role="tooltip"
      aria-busy={refreshFeedback?.phase === "loading" || undefined}
    >
      <QuotaRefreshFrame feedback={refreshFeedback} />
      <div className="taskbar-tooltip-header">
        <div className="taskbar-tooltip-identity">
          <div className="taskbar-tooltip-title">{details.title}</div>
          {details.email && details.email !== details.title && (
            <div className="taskbar-tooltip-email">{details.email}</div>
          )}
        </div>
        <div className="taskbar-tooltip-provider-logo" aria-hidden="true">
          {details.provider === "claude" ? (
            <ClaudeLogo size={28} />
          ) : details.provider === "codex" ? (
            <SvgOpenAILogo size={28} fill="currentColor" />
          ) : (
            <AntigravityLogo size={28} fill="currentColor" />
          )}
        </div>
      </div>
      <div className="taskbar-tooltip-chips">
        {tier && <span className="taskbar-tooltip-chip">{tier}</span>}
        {resets != null && resets > 0 ? (
          <span
            className="taskbar-tooltip-chip taskbar-tooltip-chip--reset"
            aria-label={formatResetCount(resets)}
          >
            <ResetGiftIcon size={10} />
            <span>{formatResetCountBadge(resets)}</span>
          </span>
        ) : null}
        {details.monthlyBudgetRemainingLabel && (
          <span
            className="taskbar-tooltip-chip"
            aria-label={`Monthly budget left: ${details.monthlyBudgetRemainingLabel}`}
            title="Monthly extra-usage spending cap minus reported usage. Not a prepaid credit balance."
          >
            Monthly budget left: {details.monthlyBudgetRemainingLabel}
          </span>
        )}
        {details.provider === "claude" && details.guardrails?.fiveHourEnabled && (
          <span className="taskbar-tooltip-chip taskbar-tooltip-chip--guardrail">
            <GuardrailShieldIcon size={10} />
            <span>5H {details.guardrails.fiveHourThresholdPct}%</span>
          </span>
        )}
        {details.provider === "claude" && details.guardrails?.weeklyEnabled && (
          <span className="taskbar-tooltip-chip taskbar-tooltip-chip--guardrail">
            <GuardrailShieldIcon size={10} />
            <span>7D {details.guardrails.weeklyThresholdPct}%</span>
          </span>
        )}
        {(details.loading || refreshFeedback?.phase === "loading") && (
          <span className="taskbar-tooltip-chip">Refreshing…</span>
        )}
      </div>
      <div className="taskbar-tooltip-meters">
        {details.sections.map((section, sectionIndex) => (
          <React.Fragment key={sectionIndex}>
            {section.title && (
              <div className="taskbar-tooltip-section-title">
                <TaskbarLineIconView icon={section.icon} size={10} />
                {section.title}
              </div>
            )}
            {section.meters.map((meter, meterIndex) => {
              const pct = clampPct(meter.percent);
              const displayedPct = quotaPercentDisplay(pct, showUsed);
              const tone =
                pct !== null && pct < 10
                  ? "critical"
                  : pct !== null && pct < 20
                    ? "warning"
                    : "normal";
              return (
                <div key={meterIndex} className="taskbar-tooltip-meter" data-usage-tone={tone}>
                  <span className="taskbar-tooltip-meter-label">{meter.label}</span>
                  <span className="taskbar-tooltip-track">
                    <span
                      className="taskbar-tooltip-fill"
                      style={{ width: `${displayedPct ?? 0}%`, background: barColor(pct) }}
                    />
                  </span>
                  <span
                    className="taskbar-tooltip-pct"
                    style={pct !== null && pct < 20 ? { color: barColor(pct) } : undefined}
                  >
                    {formatTaskbarPercent(displayedPct)}
                  </span>
                  <span className="taskbar-tooltip-divider" aria-hidden="true" />
                  <span className="taskbar-tooltip-reset">
                    {formatCardResetLabel(details.provider, meter.resetAt, meter.disabled)}
                  </span>
                </div>
              );
            })}
          </React.Fragment>
        ))}
      </div>
      <div className="taskbar-tooltip-hint">Double-click to open the dashboard</div>
    </div>
  );
});
TaskbarTooltipCard.displayName = "TaskbarTooltipCard";

/**
 * Sizes the tooltip window to the rendered card and centres it just above the taskbar item.
 * Placement is async; `isCurrent` turns false once the card was hidden or replaced, and the
 * window is then left alone: showing it for a card that is gone leaves an invisible window
 * that swallows clicks.
 */
export async function placeTaskbarTooltip(
  win: ReturnType<typeof getCurrentWebviewWindow>,
  card: HTMLElement,
  anchorX: number,
  anchorY: number,
  placement: PanelPlacement = "above",
  isCurrent: () => boolean = () => true,
): Promise<void> {
  if (!isCurrent()) return;
  const uiScale =
    parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue("--overlay-ui-scale") || "1",
    ) || 1;
  const measuredHeight = Math.max(card.offsetHeight, card.scrollHeight + 2);
  const width = Math.ceil(card.offsetWidth * uiScale);
  const height = Math.ceil(measuredHeight * uiScale);
  const monitor = await anchorMonitor(anchorX, anchorY);
  if (!isCurrent()) return;
  await moveOntoMonitor(win, monitor);
  const scale = monitor?.scaleFactor ?? getNativeScale();
  await win.setSize(new LogicalSize(width, height));
  const outerSize = await win.outerSize().catch(() => null);
  if (!isCurrent()) return;
  const outerWidth = outerSize ? outerSize.width : Math.round(width * scale);
  const outerHeight = outerSize ? outerSize.height : Math.round(height * scale);
  const clamped = computeAnchoredPanelPosition({
    placement,
    anchorX,
    anchorY,
    panelWidth: outerWidth,
    panelHeight: outerHeight,
    gapPx: 6,
    monitor,
    scale,
  });
  await win.setPosition(new PhysicalPosition(clamped.x, clamped.y));
  if (!isCurrent()) return;
  await win.show();
}

/** Sizes and positions the tooltip window to show the taskbar context menu adjacent to the strip. */
export async function placeTaskbarMenu(
  win: ReturnType<typeof getCurrentWebviewWindow>,
  menuEl: HTMLElement,
  anchorX: number,
  anchorY: number,
  placement: PanelPlacement = "above",
): Promise<void> {
  const uiScale =
    parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue("--overlay-ui-scale") || "1",
    ) || 1;
  const tooltipHeadroom = 28;
  const padX = 72;
  const nearEdgePad = 4;
  const baseMenuWidth = 120;
  const baseMenuHeight = 28;
  const rawWidth = menuEl && menuEl.offsetWidth > 50 ? menuEl.offsetWidth : baseMenuWidth;
  const rawHeight = menuEl && menuEl.offsetHeight > 10 ? menuEl.offsetHeight : baseMenuHeight;
  const horizontalPad =
    placement === "left" || placement === "right" ? padX + nearEdgePad : padX * 2;
  const verticalPad =
    placement === "left" || placement === "right" ? tooltipHeadroom * 2 : tooltipHeadroom + 6;
  const width = Math.ceil((rawWidth + horizontalPad) * uiScale);
  const height = Math.ceil((rawHeight + verticalPad) * uiScale);
  const monitor = await anchorMonitor(anchorX, anchorY);
  await moveOntoMonitor(win, monitor);
  const scale = monitor?.scaleFactor ?? getNativeScale();
  await win.setSize(new LogicalSize(width, height));
  const outerSize = await win.outerSize().catch(() => null);
  const outerWidth = outerSize ? outerSize.width : Math.round(width * scale);
  const outerHeight = outerSize ? outerSize.height : Math.round(height * scale);
  const clamped = computeAnchoredPanelPosition({
    placement,
    anchorX,
    anchorY,
    panelWidth: outerWidth,
    panelHeight: outerHeight,
    gapPx: 4,
    monitor,
    scale,
  });
  await win.setPosition(new PhysicalPosition(clamped.x, clamped.y));
  await win.setFocusable(true);
  await win.show();
  await win.setFocus();
}
