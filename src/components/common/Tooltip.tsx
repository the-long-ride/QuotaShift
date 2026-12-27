import React, { useEffect, useRef, useState } from "react";
import { shortcutKeycaps } from "../../utils/common/settings/shortcuts";

interface TooltipProps {
  scope?: React.RefObject<HTMLElement | null>;
}

export const Tooltip: React.FC<TooltipProps> = ({ scope }) => {
  const [text, setText] = useState<string | null>(null);
  const [shortcut, setShortcut] = useState<string | null>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const [visible, setVisible] = useState<boolean>(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = scope ? scope.current : document.body;
    if (!root) return;
    const owns = (target: HTMLElement) =>
      target.closest("[data-tooltip-scope]") === (scope ? root : null);
    const getTarget = (event: Event) => {
      const target = (event.target as Element | null)?.closest<HTMLElement>("[data-tooltip]");
      return target && owns(target) ? target : null;
    };
    let activeTarget: HTMLElement | null = null;
    let hoverTimer: ReturnType<typeof setTimeout> | null = null;

    const showTooltip = (target: HTMLElement, overrideText?: string) => {
      const tooltipText = overrideText ?? target.getAttribute("data-tooltip");
      if (!tooltipText) return;

      setText(tooltipText);
      setShortcut(overrideText ? null : target.getAttribute("data-shortcut"));
      setPosition(null);
      setVisible(true);

      requestAnimationFrame(() => {
        if (!ref.current || activeTarget !== target || !target.isConnected) return;
        const rect = target.getBoundingClientRect();
        const tooltipRect = ref.current.getBoundingClientRect();

        let targetLeft = rect.left;
        let targetWidth = rect.width;

        try {
          if (target.textContent && target.textContent.trim().length > 0) {
            const range = document.createRange();
            range.selectNodeContents(target);
            const rangeRect = range.getBoundingClientRect();
            if (rangeRect.width > 0 && rangeRect.width <= rect.width) {
              targetLeft = rangeRect.left;
              targetWidth = rangeRect.width;
            }
          }
        } catch {
          // Fall back to the target bounds.
        }

        let left = targetLeft + (targetWidth - tooltipRect.width) / 2;
        let top = rect.top - tooltipRect.height - 6;

        const bounds = scope ? root.getBoundingClientRect() : null;
        const minLeft = (bounds?.left ?? 0) + 6;
        const maxRight = bounds ? bounds.right - 6 : window.innerWidth - 6;
        const minTop = (bounds?.top ?? 0) + 6;
        const maxBottom = bounds ? bounds.bottom - 6 : window.innerHeight - 6;
        left = Math.max(minLeft, Math.min(left, maxRight - tooltipRect.width));
        if (top < minTop) top = rect.bottom + 6;
        if (top + tooltipRect.height > maxBottom) {
          top = Math.max(minTop, maxBottom - tooltipRect.height);
        }

        setPosition({ left, top });
      });
    };

    const hideTooltip = () => {
      if (hoverTimer) {
        clearTimeout(hoverTimer);
        hoverTimer = null;
      }
      setVisible(false);
      activeTarget = null;
    };

    const handleMouseOver = (event: MouseEvent) => {
      const target = getTarget(event);
      if (!target) {
        if (hoverTimer) {
          clearTimeout(hoverTimer);
          hoverTimer = null;
        }
        if (activeTarget) hideTooltip();
        return;
      }

      if (target === activeTarget) return;
      if (hoverTimer) {
        clearTimeout(hoverTimer);
        hoverTimer = null;
      }
      if (activeTarget) hideTooltip();

      activeTarget = target;
      hoverTimer = setTimeout(() => {
        if (activeTarget === target) showTooltip(target);
        hoverTimer = null;
      }, 500);
    };

    const handleMouseOut = (event: MouseEvent) => {
      const target = getTarget(event);
      if (target && target === activeTarget) {
        const related = event.relatedTarget as HTMLElement;
        if (!related || !target.contains(related)) hideTooltip();
      }
    };

    const handleMouseDown = () => hideTooltip();

    const handleFocusIn = (event: FocusEvent) => {
      const target = getTarget(event);
      if (
        !target?.matches(":focus-visible") ||
        (!scope && !target.hasAttribute("data-tooltip-focus"))
      ) {
        return;
      }
      hideTooltip();
      activeTarget = target;
      showTooltip(target);
    };

    const handleFocusOut = (event: FocusEvent) => {
      const target = getTarget(event);
      if (scope || (target === activeTarget && target?.hasAttribute("data-tooltip-focus"))) {
        hideTooltip();
      }
    };

    const handleShowCustomTooltip = (event: Event) => {
      const customEvent = event as CustomEvent<{ target?: HTMLElement; text?: string }>;
      if (customEvent.detail?.target && owns(customEvent.detail.target)) {
        if (hoverTimer) {
          clearTimeout(hoverTimer);
          hoverTimer = null;
        }
        activeTarget = customEvent.detail.target;
        showTooltip(customEvent.detail.target, customEvent.detail.text);
      }
    };

    root.addEventListener("mouseover", handleMouseOver);
    root.addEventListener("mouseout", handleMouseOut);
    root.addEventListener("mousedown", handleMouseDown);
    if (scope) root.addEventListener("scroll", hideTooltip, true);
    root.addEventListener("focusin", handleFocusIn);
    root.addEventListener("focusout", handleFocusOut);
    window.addEventListener("show-tooltip", handleShowCustomTooltip);

    return () => {
      if (hoverTimer) clearTimeout(hoverTimer);
      root.removeEventListener("mouseover", handleMouseOver);
      root.removeEventListener("mouseout", handleMouseOut);
      root.removeEventListener("mousedown", handleMouseDown);
      if (scope) root.removeEventListener("scroll", hideTooltip, true);
      root.removeEventListener("focusin", handleFocusIn);
      root.removeEventListener("focusout", handleFocusOut);
      window.removeEventListener("show-tooltip", handleShowCustomTooltip);
    };
  }, [scope]);

  if (!text) return null;

  const keys = shortcut ? shortcutKeycaps(shortcut) : [];

  return (
    <div
      ref={ref}
      className="app-tooltip"
      style={{
        left: position ? `${position.left}px` : "0px",
        top: position ? `${position.top}px` : "0px",
        opacity: visible && position ? 1 : 0,
        visibility: visible && position ? "visible" : "hidden",
      }}
    >
      <span className="app-tooltip-text">{text}</span>
      {keys.length > 0 && (
        <span className="app-tooltip-shortcut" aria-label={keys.join(" + ")}>
          {keys.map((key, index) => (
            <React.Fragment key={`${key}-${index}`}>
              {index > 0 && <span className="app-tooltip-key-separator">+</span>}
              <kbd className="app-tooltip-keycap">{key}</kbd>
            </React.Fragment>
          ))}
        </span>
      )}
    </div>
  );
};
