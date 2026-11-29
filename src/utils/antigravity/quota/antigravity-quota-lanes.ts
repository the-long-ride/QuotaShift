/** Per-pool lane bookkeeping shared by the Antigravity pool aggregation. */

export type LaneState = {
  percent?: number;
  reset?: string;
  contributors: number;
  allDisabled: boolean;
};

export type PoolState = {
  seen: boolean;
  fiveHour: LaneState;
  weekly: LaneState;
};

const createLane = (): LaneState => ({ contributors: 0, allDisabled: true });
export const createPool = (): PoolState => ({
  seen: false,
  fiveHour: createLane(),
  weekly: createLane(),
});

function isEarlierReset(candidate?: string | null, existing?: string): boolean {
  if (!candidate) return false;
  if (!existing) return true;
  const candidateTime = Date.parse(candidate);
  const existingTime = Date.parse(existing);
  if (Number.isFinite(candidateTime) && Number.isFinite(existingTime)) {
    return candidateTime < existingTime;
  }
  return candidate < existing;
}

export function considerLane(
  lane: LaneState,
  percent: number | null | undefined,
  reset: string | null | undefined,
  disabled: boolean | null | undefined,
): void {
  if (typeof percent !== "number" || !Number.isFinite(percent)) return;
  const normalized = Math.min(100, Math.max(0, Math.round(percent)));
  lane.contributors += 1;
  lane.allDisabled =
    lane.contributors === 1 ? disabled === true : lane.allDisabled && disabled === true;

  const shouldReplace =
    lane.percent === undefined ||
    normalized < lane.percent ||
    (normalized === lane.percent && isEarlierReset(reset, lane.reset));
  if (shouldReplace) {
    lane.percent = normalized;
    lane.reset = reset || undefined;
  }
}
