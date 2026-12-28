const shortDate = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "numeric",
  day: "numeric",
});
const fullDateTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: "full",
  timeStyle: "long",
});

/** No fallback to access-token expiration: that token rotates within the sign-in. */
export function ClaudeLoginExpiry({ loginExpiresAt }: { loginExpiresAt?: number | null }) {
  if (
    typeof loginExpiresAt !== "number" ||
    !Number.isSafeInteger(loginExpiresAt) ||
    loginExpiresAt < 1_000_000_000_000
  ) {
    return null;
  }
  const date = new Date(loginExpiresAt);
  if (Number.isNaN(date.getTime())) return null;
  const tooltip = `Latest expected sign-in end: ${fullDateTime.format(date)}. You may need to sign in earlier.`;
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
