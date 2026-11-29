import React from "react";

interface AccountCreditMetaProps {
  text: string | null;
  tooltip: string;
}

/** Credit figure pinned to the right end of the plan badge and email row. */
export const AccountCreditMeta: React.FC<AccountCreditMetaProps> = ({ text, tooltip }) => {
  if (!text) return null;
  return (
    <span className="account-card-credit-meta" data-tooltip={tooltip}>
      {text}
    </span>
  );
};
