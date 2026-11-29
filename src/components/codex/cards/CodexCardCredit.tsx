import React from "react";
import { AccountCreditMeta } from "../../common/accounts/AccountCreditMeta";
import {
  CODEX_CREDIT_TOOLTIP,
  formatCodexCreditBalance,
  type CodexCreditBalance,
} from "../../../utils/codex/codex-credit-balance";

/** Codex credit balance; ignores the Remaining/Used setting because Codex reports only a balance. */
export const CodexCardCredit: React.FC<{ credits?: CodexCreditBalance | null }> = ({ credits }) => (
  <AccountCreditMeta text={formatCodexCreditBalance(credits)} tooltip={CODEX_CREDIT_TOOLTIP} />
);
