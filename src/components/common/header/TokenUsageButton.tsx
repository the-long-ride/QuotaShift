import React, { useEffect, useState } from "react";
import { TokenUsageModal } from "./token-usage/TokenUsageModal";
import { refreshSavedUsageOnLaunch } from "./token-usage/usageSession";

export const TokenUsageButton: React.FC<{ demoPreview?: boolean }> = ({ demoPreview }) => {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    void refreshSavedUsageOnLaunch();
  }, []);
  return (
    <>
      <button
        type="button"
        className={`gear-menu-btn ${open ? "gear-menu-btn--active" : ""}`}
        onClick={() => setOpen(true)}
        aria-label="Open local token usage"
        aria-haspopup="dialog"
        aria-expanded={open}
        data-tooltip="Local AI token usage"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 3v18h18M7 17v-5m5 5V7m5 10v-8" />
        </svg>
      </button>
      {open && <TokenUsageModal demoPreview={demoPreview} onClose={() => setOpen(false)} />}
    </>
  );
};
