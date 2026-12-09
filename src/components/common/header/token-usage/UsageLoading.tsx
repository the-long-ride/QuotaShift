const FILTERS = ["Agent", "Model", "Reasoning effort", "Cache", "Range", "Group by"];
const METRICS = [
  "Total tokens",
  "Input tokens",
  "Output tokens",
  "Cached input",
  "Cache writes",
  "Cache hit rate",
];
const PEAKS = ["Peak / hour", "Peak / day", "Peak / week", "Peak / month"];
const BARS = [24, 40, 28, 52, 38, 64, 45, 70, 55, 34, 82, 60, 42, 74, 50, 31, 66, 48];

export function UsageLoading() {
  return (
    <div className="token-usage-skeleton" aria-hidden="true">
      <div className="token-usage-filters">
        {FILTERS.map((label) => (
          <div className="token-usage-skeleton-field" key={label}>
            <span>{label}</span>
            <span className="token-usage-placeholder token-usage-placeholder--field" />
          </div>
        ))}
      </div>
      <div className="token-usage-summary">
        {METRICS.map((label) => (
          <div key={label}>
            <span>{label}</span>
            <span className="token-usage-placeholder token-usage-placeholder--value" />
          </div>
        ))}
      </div>
      <div className="token-usage-chart">
        <span className="token-usage-placeholder token-usage-placeholder--label" />
        <div className="token-usage-bars token-usage-skeleton-bars">
          {BARS.map((height, index) => (
            <span
              className="token-usage-placeholder"
              key={index}
              style={{ height: `${height}%` }}
            />
          ))}
        </div>
      </div>
      <div className="token-usage-summary">
        {PEAKS.map((label) => (
          <div key={label}>
            <span>{label}</span>
            <span className="token-usage-placeholder token-usage-placeholder--value" />
            <span className="token-usage-placeholder token-usage-placeholder--label" />
          </div>
        ))}
      </div>
    </div>
  );
}
