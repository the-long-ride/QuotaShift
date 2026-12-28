import { useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import {
  AGENT_NAMES,
  bucketDetails,
  formatUsageInterval,
  totalTokens,
  type Period,
  type UsageBucket,
  type UsageTimeZone,
} from "../../../../utils/common/usage/local-token-usage";
import { Tooltip } from "../../Tooltip";
import { UsageTimeLabel } from "./UsageTimeLabel";
import { SettingsCloseIcon } from "../../settings-controls/SettingsIcons";

const number = new Intl.NumberFormat();
const cacheNames = { hit: "Hit", miss: "Miss", unknown: "Not reported" };

interface Props {
  start: number;
  period: Period;
  zone: UsageTimeZone;
  rows: UsageBucket[];
  partial: boolean;
  onClose: () => void;
}

function cacheRate(cachedRead: number, knownInput: number) {
  return knownInput > 0 ? `${((cachedRead / knownInput) * 100).toFixed(1)}%` : "Unknown";
}

export function UsageDetail({ start, period, zone, rows, partial, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const details = useMemo(
    () => bucketDetails(rows, start, period, zone),
    [rows, start, period, zone],
  );
  const { totals, breakdown } = details;
  const metrics = [
    ["Total tokens", number.format(totalTokens(totals))],
    ["Input tokens", number.format(totals.input)],
    ["Output tokens", number.format(totals.output)],
    ["Cached input", number.format(totals.cachedRead)],
    ["Cache writes", number.format(totals.cacheWrite)],
    ["Cache hit rate", cacheRate(totals.cachedRead, totals.knownInput)],
    ["Input with known cache", number.format(totals.knownInput)],
    ["Recorded usage events", number.format(totals.requests)],
  ];

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    return () => node.close();
  }, []);

  return createPortal(
    <dialog
      ref={dialog}
      className="dialog-box token-usage-modal token-usage-detail-modal"
      aria-labelledby="usage-detail-title"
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
          <h2 id="usage-detail-title">Token usage details</h2>
          <p>
            <UsageTimeLabel label={formatUsageInterval(start, start, period, zone)} />
          </p>
        </div>
        <button
          type="button"
          className="dialog-btn dialog-btn--secondary token-usage-icon-button"
          aria-label="Close usage details"
          data-tooltip="Close usage details"
          onClick={onClose}
        >
          <SettingsCloseIcon />
        </button>
      </header>
      <div className="token-usage-body">
        {partial && <p className="token-usage-note">Partial history · Results may change.</p>}
        <div className="token-usage-summary">
          {metrics.map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
        <h3 className="token-usage-detail-heading">Usage breakdown</h3>
        {breakdown.length === 0 ? (
          <p className="token-usage-note">No recorded usage matches this column and filters.</p>
        ) : (
          <div className="token-usage-detail-table-wrap">
            <table className="token-usage-detail-table">
              <thead>
                <tr>
                  <th scope="col">Agent / model</th>
                  <th scope="col">Effort / cache</th>
                  <th scope="col">Total</th>
                  <th scope="col">Input</th>
                  <th scope="col">Output</th>
                  <th scope="col">Cached</th>
                  <th scope="col">Writes</th>
                  <th scope="col">Cache rate</th>
                  <th scope="col">Events</th>
                </tr>
              </thead>
              <tbody>
                {breakdown.map((row) => (
                  <tr key={JSON.stringify([row.agent, row.model, row.effort, row.cache])}>
                    <td>
                      <strong>{AGENT_NAMES[row.agent] ?? row.agent}</strong>
                      <small>{row.model}</small>
                    </td>
                    <td>
                      {row.effort}
                      <small>{cacheNames[row.cache]}</small>
                    </td>
                    <td>{number.format(totalTokens(row))}</td>
                    <td>{number.format(row.input)}</td>
                    <td>{number.format(row.output)}</td>
                    <td>{number.format(row.cachedRead)}</td>
                    <td>{number.format(row.cacheWrite)}</td>
                    <td>{cacheRate(row.cachedRead, row.knownInput)}</td>
                    <td>{number.format(row.requests)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="token-usage-note">
          Matches active dashboard filters. Cached reads and writes are included in input. Cache hit
          rate uses only input with reported cache counters. Events are usage entries, not
          necessarily distinct API requests.
        </p>
      </div>
      <Tooltip scope={dialog} />
    </dialog>,
    document.body,
  );
}
