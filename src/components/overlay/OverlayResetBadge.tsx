import React from "react";

interface OverlayResetBadgeProps {
  count: number | null | undefined;
  className: string;
}

/** Reset-credit count shown at the top-left of the avatar; only the number, no icon. */
export const OverlayResetBadge: React.FC<OverlayResetBadgeProps> = ({ count, className }) => {
  if (typeof count !== "number" || count <= 0) return null;
  return <span className={className}>{count}</span>;
};
