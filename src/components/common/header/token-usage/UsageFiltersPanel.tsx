import { CommonDropdown } from "../../CommonDropdown";
import {
  AGENT_NAMES,
  PERIODS,
  type Period,
  type Range,
  type UsageFilters,
  type UsageReport,
} from "../../../../utils/common/usage/local-token-usage";

const RANGES: Array<{ value: Range; label: string }> = [
  { value: "24h", label: "24 hours" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "1y", label: "1 year" },
  { value: "all", label: "All time" },
];

interface Props {
  report: UsageReport;
  filters: UsageFilters;
  models: string[];
  efforts: string[];
  periodChoice: Period | "auto";
  setPeriodChoice: (period: Period | "auto") => void;
  update: <K extends keyof UsageFilters>(key: K, value: UsageFilters[K]) => void;
}

export function UsageFiltersPanel({
  report,
  filters,
  models,
  efforts,
  periodChoice,
  setPeriodChoice,
  update,
}: Props) {
  return (
    <div className="token-usage-filters">
      <div className="token-usage-filter-field">
        <span>Agent</span>
        <CommonDropdown
          ariaLabel="Agent"
          value={filters.agent}
          onChange={(value) => update("agent", value)}
          options={[
            { value: "all", label: "All detected agents" },
            ...report.sources.map((source) => ({
              value: source.agent,
              label: AGENT_NAMES[source.agent] ?? source.agent,
            })),
          ]}
        />
      </div>
      <div className="token-usage-filter-field">
        <span>Model</span>
        <CommonDropdown
          ariaLabel="Model"
          value={filters.model}
          onChange={(value) => update("model", value)}
          options={[
            { value: "all", label: "All models" },
            ...models.map((value) => ({ value, label: value })),
          ]}
        />
      </div>
      <div className="token-usage-filter-field">
        <span>Reasoning effort</span>
        <CommonDropdown
          ariaLabel="Reasoning effort"
          value={filters.effort}
          onChange={(value) => update("effort", value)}
          options={[
            { value: "all", label: "All efforts" },
            ...efforts.map((value) => ({ value, label: value })),
          ]}
        />
      </div>
      <div className="token-usage-filter-field">
        <span>Cache</span>
        <CommonDropdown<UsageFilters["cache"]>
          ariaLabel="Cache"
          value={filters.cache}
          onChange={(value) => update("cache", value)}
          options={[
            { value: "all", label: "All cache states" },
            { value: "hit", label: "Cache hit" },
            { value: "miss", label: "No cached input" },
            { value: "unknown", label: "Not reported" },
          ]}
        />
      </div>
      <div className="token-usage-filter-field">
        <span>Range</span>
        <CommonDropdown
          ariaLabel="Range"
          value={filters.range}
          onChange={(value) => update("range", value)}
          options={RANGES}
        />
      </div>
      <div className="token-usage-filter-field">
        <span>Group by</span>
        <CommonDropdown<Period | "auto">
          ariaLabel="Group by"
          value={periodChoice}
          onChange={setPeriodChoice}
          options={[
            { value: "auto", label: "Auto" },
            ...PERIODS.map((value) => ({ value, label: value })),
          ]}
        />
      </div>
    </div>
  );
}
