import type { UsageBucket, UsageReport } from "../../src/utils/common/usage/local-token-usage";

const HOUR = 3_600_000;
const models = [
  ["codex", "GPT sample", "high"],
  ["claude", "Claude sample", "standard"],
  ["antigravity", "Gemini sample", "unknown"],
  ["opencode", "OpenCode sample", "low"],
] as const;

export function buildDemoTokenUsage(now = Date.now()): {
  recent: UsageReport;
  complete: UsageReport;
} {
  const currentHour = Math.floor(now / HOUR) * HOUR;
  const sources = models.map(([agent]) => ({ agent, warning: null }));
  const row = (offset: number, index: number, variation: number): UsageBucket => {
    const [agent, model, effort] = models[index];
    const input = 1_200 + variation * 117;
    const cache = (["hit", "miss", "unknown"] as const)[variation % 3];
    return {
      hourMs: currentHour - offset * HOUR,
      agent,
      model,
      effort,
      cache,
      input,
      output: 180 + variation * 23,
      cachedRead: cache === "hit" ? Math.floor(input * 0.62) : 0,
      cacheWrite: agent === "claude" && cache === "miss" ? 320 : 0,
      knownInput: cache === "unknown" ? 0 : input,
      requests: 1 + (variation % 7),
    };
  };
  const recent = Array.from({ length: 23 }, (_, i) => row(i, i % 4, (i * 13) % 31));
  const history = Array.from({ length: 120 }, (_, day) =>
    models.map((_, i) => row((day + 1) * 24 + i, i, (day * 11 + i * 17) % 47)),
  ).flat();
  return {
    recent: { sources, buckets: recent },
    complete: { sources, buckets: [...recent, ...history], lastFetchedAt: now },
  };
}

export async function loadDemoTokenUsage(progress?: {
  onmessage: (report: UsageReport) => void;
}): Promise<UsageReport> {
  const { recent, complete } = buildDemoTokenUsage();
  await new Promise((resolve) => setTimeout(resolve, 150));
  progress?.onmessage(recent);
  await new Promise((resolve) => setTimeout(resolve, 300));
  return complete;
}
