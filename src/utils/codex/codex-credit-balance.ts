/** Codex credit balance from the `credits` object of the wham/usage response. */

export interface CodexCreditBalance {
  hasCredits: boolean;
  unlimited: boolean;
  balance: number | null;
}

export const CODEX_CREDIT_TOOLTIP =
  "Codex credit balance (Codex reports only a balance, so this stays the same in Used mode)";

/** Normalizes raw `credits`; the balance may be a number or a numeric string. */
export function normalizeCodexCredits(raw: unknown): CodexCreditBalance | null {
  if (!raw || typeof raw !== "object") return null;
  const credits = raw as Record<string, unknown>;
  const parsed =
    typeof credits.balance === "string" && credits.balance.trim() !== ""
      ? Number(credits.balance)
      : credits.balance;
  return {
    hasCredits: credits.has_credits === true,
    unlimited: credits.unlimited === true,
    balance: typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null,
  };
}

/** Card text: `120`, `Unlimited`, or null when there is nothing to show. */
export function formatCodexCreditBalance(
  credits: CodexCreditBalance | null | undefined,
): string | null {
  if (!credits?.hasCredits) return null;
  if (credits.unlimited) return "Unlimited";
  if (credits.balance === null || credits.balance <= 0) return null;
  const amount = credits.balance.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return amount === "0" ? null : amount;
}
