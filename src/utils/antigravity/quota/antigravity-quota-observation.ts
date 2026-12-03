/** Distinguish a current quota observation from an empty or fully retained snapshot. */
export function hasAntigravityQuotaObservation(quota: {
  fiveHourPercent?: number | null;
  fiveHourReset?: string | null;
  fiveHourDisabled?: boolean | null;
  weeklyPercent?: number | null;
  weeklyReset?: string | null;
  weeklyDisabled?: boolean | null;
  quotaCarried?: boolean;
}): boolean {
  return (
    !quota.quotaCarried &&
    (Number.isFinite(quota.fiveHourPercent) ||
      Number.isFinite(quota.weeklyPercent) ||
      Boolean(quota.fiveHourReset) ||
      Boolean(quota.weeklyReset) ||
      quota.fiveHourDisabled === true ||
      quota.weeklyDisabled === true)
  );
}
