import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import {
  AGENT_NAMES,
  zoneLabel,
  type UsageReport,
  type UsageTimeZone,
} from "../../../../utils/common/usage/local-token-usage";
import { Tooltip } from "../../Tooltip";
import { SettingsCloseIcon } from "../../settings-controls/SettingsIcons";

function ActionIcon({ kind }: { kind: "info" | "rescan" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind === "info" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5m0-8h.01" />
        </>
      )}
      {kind === "rescan" && (
        <path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3M7 12h10" />
      )}
    </svg>
  );
}

interface ActionsProps {
  loading: boolean;
  zone: UsageTimeZone;
  onZoneChange: (zone: UsageTimeZone) => void;
  onInfo: () => void;
  onRescan: () => void;
}

export function UsageActions({ loading, zone, onZoneChange, onInfo, onRescan }: ActionsProps) {
  const groupName = useId();
  return (
    <>
      <span
        role="radiogroup"
        aria-label="Display time zone"
        className="settings-segmented-switch token-usage-zone-switch"
        data-segments="2"
        data-active-index={zone === "utc" ? 0 : 1}
      >
        {(["utc", "local"] as const).map((value) => (
          <label
            key={value}
            className={`settings-segment-btn ${zone === value ? "settings-segment-btn--active" : ""}`}
          >
            <input
              type="radio"
              name={groupName}
              value={value}
              checked={zone === value}
              onChange={() => onZoneChange(value)}
              data-tooltip={
                value === "utc" ? "Coordinated Universal Time" : "This device’s local time"
              }
            />
            {zoneLabel(value)}
          </label>
        ))}
      </span>
      <button
        type="button"
        className="dialog-btn dialog-btn--secondary token-usage-icon-button"
        aria-label="Usage information"
        data-tooltip="Usage information and source limitations"
        aria-haspopup="dialog"
        onClick={onInfo}
      >
        <ActionIcon kind="info" />
      </button>
      <button
        type="button"
        className="dialog-btn dialog-btn--secondary token-usage-icon-button"
        aria-label="Full rescan"
        data-tooltip="Rescan all local token history"
        aria-haspopup="dialog"
        disabled={loading}
        onClick={onRescan}
      >
        <ActionIcon kind="rescan" />
      </button>
    </>
  );
}

interface DialogProps {
  kind: "info" | "rescan";
  demoPreview?: boolean;
  report: UsageReport | null;
  onClose: () => void;
  onRescan: () => void;
}

export function UsageAuxDialog({ kind, demoPreview, report, onClose, onRescan }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    return () => node.close();
  }, []);
  const rescan = kind === "rescan";
  return createPortal(
    <dialog
      ref={dialog}
      className="dialog-box token-usage-modal token-usage-aux-dialog"
      aria-labelledby="usage-aux-title"
      data-no-window-drag
      data-tooltip-scope
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <header className="token-usage-header">
        <div>
          <h2 id="usage-aux-title">{rescan ? "Rescan all token history?" : "Usage information"}</h2>
        </div>
        <button
          type="button"
          className="dialog-btn dialog-btn--secondary token-usage-icon-button"
          aria-label="Close dialog"
          data-tooltip="Close dialog"
          onClick={onClose}
        >
          <SettingsCloseIcon />
        </button>
      </header>
      <div className="token-usage-body">
        {demoPreview && (
          <p className="token-usage-note">
            Demo only. Refresh and rescan use sample records and do not access your device.
          </p>
        )}
        {rescan ? (
          <>
            <p className="token-usage-note">
              This rebuilds saved usage from all supported local agent history and may take a while.
              Previously saved usage whose original history was deleted may be removed.
            </p>
            <p className="token-usage-note">
              The current report remains visible until the rebuild completes. A failed rebuild keeps
              the previous saved cache.
            </p>
            <div className="dialog-buttons">
              <button
                type="button"
                className="dialog-btn dialog-btn--cancel"
                data-tooltip="Keep current history"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="button"
                className="dialog-btn"
                data-tooltip="Confirm full history rescan"
                onClick={onRescan}
              >
                Rescan all history
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="token-usage-note">
              Usage is stored on this device as token metadata only. No prompts, responses, account
              credentials or agent configuration are saved or modified.
            </p>
            <p className="token-usage-note">
              Cached input is included in input. Cache hit rate uses only input with reported cache
              counters. All time covers imported local records, not provider-wide account usage.
            </p>
            <p className="token-usage-note">
              Local calendar groups use the device time zone. Source hours remain indivisible in
              fractional-offset zones.
            </p>
            {report?.sources
              .filter((source) => source.warning)
              .map((source) => (
                <p className="token-usage-note" key={source.agent}>
                  <strong>{AGENT_NAMES[source.agent] ?? source.agent}:</strong> {source.warning}
                </p>
              ))}
          </>
        )}
      </div>
      <Tooltip scope={dialog} />
    </dialog>,
    document.body,
  );
}
