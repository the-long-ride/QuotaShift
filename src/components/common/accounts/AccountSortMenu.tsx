import React, { useEffect, useRef, useState } from "react";
import type {
  AccountSortDirection,
  AccountSortField,
} from "../../../utils/account/capture/account-sort";
import type { PlatformId } from "../../../utils/common/ui/platform-visibility";

interface SortOption {
  field: AccountSortField;
  label: string;
}

const SORT_FIELDS: readonly SortOption[] = [
  { field: "alias", label: "Alias name" },
  { field: "email", label: "Email" },
  { field: "tier", label: "Tier" },
  { field: "usage", label: "Usage" },
  { field: "lastUsed", label: "Last used" },
];

const RESET_FIELDS: readonly SortOption[] = [
  { field: "reset5h", label: "5 hours" },
  { field: "reset7d", label: "7 days" },
];
const MONTHLY_RESET: SortOption = { field: "resetMonthly", label: "Monthly" };

const SortIcon: React.FC = () => (
  <svg viewBox="0 0 1024 1024" aria-hidden="true">
    <path
      fill="currentColor"
      d="M384 96a32 32 0 0 1 64 0v786.752a32 32 0 0 1-54.592 22.656L95.936 608a32 32 0 0 1 0-45.312h.128a32 32 0 0 1 45.184 0L384 805.632V96zm192 45.248a32 32 0 0 1 54.592-22.592L928.064 416a32 32 0 0 1 0 45.312h-.128a32 32 0 0 1-45.184 0L640 218.496V928a32 32 0 1 1-64 0V141.248z"
    />
  </svg>
);

export const AccountSortMenu: React.FC<{
  provider: PlatformId;
  disabled?: boolean;
  onSort: (field: AccountSortField, direction: AccountSortDirection) => void;
}> = ({ provider, disabled = false, onSort }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const applySort = (field: AccountSortField, direction: AccountSortDirection) => {
    onSort(field, direction);
    setOpen(false);
  };

  const renderRow = ({ field, label }: SortOption, reset = false) => (
    <div className="account-sort-menu-row" key={field}>
      <span className="account-sort-menu-label">{label}</span>
      {(["asc", "desc"] as const).map((direction) => {
        const order = direction === "asc" ? "ascending" : "descending";
        const description = reset
          ? `${label} reset time: ${direction === "asc" ? "soonest" : "latest"} first`
          : `Sort ${label} ${order}`;
        return (
          <button
            key={direction}
            type="button"
            className="account-sort-direction-btn"
            role="menuitem"
            onClick={() => applySort(field, direction)}
            aria-label={description}
            data-tooltip={description}
          >
            {direction === "asc" ? "Asc" : "Desc"}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="account-sort-menu-wrap" ref={rootRef}>
      <button
        type="button"
        className="account-action-btn account-action-btn--icon-only account-sort-trigger"
        onClick={() => setOpen((current) => !current)}
        disabled={disabled}
        aria-label="Sort accounts"
        aria-haspopup="menu"
        aria-expanded={open && !disabled}
        data-tooltip="Sort accounts"
      >
        <SortIcon />
      </button>
      {open && !disabled && (
        <div className="account-sort-menu" role="menu" aria-label="Sort accounts">
          {SORT_FIELDS.map((option) => renderRow(option))}
          <div role="group" aria-label="Reset time">
            <div className="account-sort-menu-heading" aria-hidden="true">
              Reset time
            </div>
            {RESET_FIELDS.map((option) => renderRow(option, true))}
            {provider === "codex" && renderRow(MONTHLY_RESET, true)}
          </div>
        </div>
      )}
    </div>
  );
};
