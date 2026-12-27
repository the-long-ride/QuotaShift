const shortDate = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "numeric",
  day: "numeric",
});
const fullDateTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: "full",
  timeStyle: "long",
});

/** The provider reports its OAuth access-token expiration in epoch milliseconds. */
export function ClaudeLoginExpiry({ expiresAt }: { expiresAt: number | null }) {
  if (typeof expiresAt !== "number" || !Number.isSafeInteger(expiresAt) || expiresAt <= 0) {
    return null;
  }
  const date = new Date(expiresAt);
  if (Number.isNaN(date.getTime())) return null;
  const tooltip = `Login access token expiry: ${fullDateTime.format(date)}. Claude Code may refresh it automatically.`;
  return (
    <time
      className="claude-login-expiry"
      dateTime={date.toISOString()}
      data-tooltip={tooltip}
      data-tooltip-focus
      aria-label={tooltip}
      tabIndex={0}
    >
      {shortDate.format(date)}
      <svg
        aria-hidden="true"
        focusable="false"
        width="11"
        height="11"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="8" cy="8" r="6" />
        <path d="M8 4.5V8l2.5 1.5" />
      </svg>
    </time>
  );
}
