interface Props {
  label: { compact: string; full: string };
  className?: string;
}

export function UsageTimeLabel({ label, className = "" }: Props) {
  return (
    <span
      className={`token-usage-time-label ${className}`.trim()}
      tabIndex={0}
      data-tooltip={label.full}
    >
      <span aria-hidden="true">{label.compact}</span>
      <span className="token-usage-time-label-sr">{label.full}</span>
    </span>
  );
}
