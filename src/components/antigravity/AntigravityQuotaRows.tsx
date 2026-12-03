import { useQuotaPercentMode } from "../../hooks/desktop/useQuotaPercentMode";
import { quotaPercentDisplay } from "../../utils/common/settings/quota-percent-mode";
import {
  isArgonPoolModel,
  isGeminiOnlyPool,
  isHiddenPoolModel,
  normalizeAntigravityPoolLabel,
} from "../../utils/antigravity/quota/antigravity-quota";
import React from "react";
import type { QuotaData, AntigravityModelQuota } from "../../utils/common/types";
import { AntigravityImageQuotaRow } from "./AntigravityImageQuotaRow";
import { formatUsageLimitTooltip } from "../../utils/common/ui/format-time";
import { formatCardResetLabel } from "../../utils/common/ui/reset-label";
import { formatCompactLimitLabel } from "../../utils/common/accounts/card-layout-mode";
import { getUsageTone } from "../../utils/common/accounts/usage-tone";
import { ModelPoolIcon } from "../common/icons/ModelLogos";

interface AntigravityQuotaRowsProps {
  quotas?: QuotaData[] | null;
  imageQuota?: AntigravityModelQuota | null;
}

export const AntigravityQuotaRows: React.FC<AntigravityQuotaRowsProps> = ({
  quotas,
  imageQuota,
}) => {
  const showUsed = useQuotaPercentMode();
  const validQuotas = (quotas || []).filter((q): q is QuotaData =>
    Boolean(q && typeof q === "object" && !isHiddenPoolModel(q.model)),
  );
  const geminiOnly = isGeminiOnlyPool(validQuotas.map((q) => q.model));
  if (!validQuotas.length && !imageQuota) return null;
  return (
    <div className={geminiOnly ? "codex-card-limits" : "codex-card-limits antigravity-quota-list"}>
      {validQuotas.map((quota, index) => {
        const isArgon = isArgonPoolModel(quota.model);
        const modelLabel = normalizeAntigravityPoolLabel(quota.model ?? "");
        const fiveKnown = quota.fiveHourPercent !== undefined && quota.fiveHourPercent !== null;
        const weeklyKnown = quota.weeklyPercent !== undefined && quota.weeklyPercent !== null;
        const fiveReset = formatCardResetLabel(
          "antigravity",
          quota.fiveHourReset,
          Boolean(quota.fiveHourDisabled),
        );
        const weeklyReset = formatCardResetLabel(
          "antigravity",
          quota.weeklyReset,
          Boolean(quota.weeklyDisabled),
        );
        const weeklyOnly = isArgon || quota.weeklyOnly === true;
        const lanes = weeklyOnly
          ? [
              {
                label: "Weekly",
                known: weeklyKnown,
                percent: quota.weeklyPercent,
                reset: weeklyReset,
              },
            ]
          : [
              {
                label: "5 hrs",
                known: fiveKnown,
                percent: quota.fiveHourPercent,
                reset: fiveReset,
              },
              {
                label: "Weekly",
                known: weeklyKnown,
                percent: quota.weeklyPercent,
                reset: weeklyReset,
              },
            ];
        return (
          <div
            key={`${quota.model || index}-${index}`}
            className={
              geminiOnly
                ? undefined
                : isArgon
                  ? "antigravity-quota-group antigravity-quota-group--argon"
                  : weeklyOnly
                    ? "antigravity-quota-group antigravity-quota-group--weekly"
                    : "antigravity-quota-group"
            }
          >
            {!geminiOnly && (
              <div className="quota-item-header">
                <span className="quota-model-name" data-tooltip={modelLabel}>
                  <span className="label-full">{modelLabel}</span>
                  {isArgon ? (
                    <span className="label-compact">Argon</span>
                  ) : (
                    <span className="label-compact model-icon-compact">
                      <ModelPoolIcon model={modelLabel} />
                    </span>
                  )}
                </span>
              </div>
            )}
            <div
              className="quota-limits-container"
              style={
                geminiOnly
                  ? {
                      display: "grid",
                      gridTemplateColumns: `repeat(${lanes.length}, 1fr)`,
                      gap: "8px",
                    }
                  : undefined
              }
            >
              {lanes.map((lane) => (
                <div className="quota-limit-col" key={lane.label}>
                  <div className="quota-limit-label-container">
                    <span className="quota-limit-name">
                      <span className="label-full">{lane.label}</span>
                      <span className="label-compact">{formatCompactLimitLabel(lane.label)}</span>
                    </span>
                    <span className="quota-limit-reset">
                      {lane.known ? lane.reset : "Unavailable"}
                    </span>
                  </div>
                  <div
                    className="quota-limit-bar-container"
                    data-usage-tone={getUsageTone(lane.known ? lane.percent : null)}
                    data-tooltip={`${showUsed ? "Used" : "Remaining"} - ${formatUsageLimitTooltip(lane.label, lane.known ? lane.reset : "Unavailable")}`}
                  >
                    {lane.known ? (
                      <>
                        <div className="progress-container">
                          <div
                            className="progress-bar"
                            style={{
                              width: `${quotaPercentDisplay(lane.percent ?? null, showUsed) ?? 0}%`,
                            }}
                          />
                        </div>
                        <span className="quota-value">
                          {quotaPercentDisplay(lane.percent ?? null, showUsed)}%
                        </span>
                      </>
                    ) : (
                      <span
                        className="quota-value"
                        style={{ width: "100%", textAlign: "left", color: "var(--text-secondary)" }}
                      >
                        Not available
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
      {imageQuota && <AntigravityImageQuotaRow quota={imageQuota} />}
    </div>
  );
};
