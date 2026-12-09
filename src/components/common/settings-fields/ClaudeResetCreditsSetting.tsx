import React, { useState } from "react";
import { ClaudeResetCreditsIcon } from "../icons/ClaudeResetCreditsIcon";
import { SettingsSwitchRow } from "../settings-controls/SettingsSwitchRow";
import {
  loadClaudeResetCreditsEnabled,
  saveClaudeResetCreditsEnabled,
} from "../../../utils/claude/claude-reset-credits";

/** Opt-in for the overlay's Claude reset badge. Kept self-contained so SettingsModal stays small. */
export const ClaudeResetCreditsSetting: React.FC = () => {
  const [enabled, setEnabled] = useState(() => loadClaudeResetCreditsEnabled());

  const toggle = () => {
    const next = !enabled;
    setEnabled(next);
    saveClaudeResetCreditsEnabled(next);
  };

  return (
    <SettingsSwitchRow
      icon={<ClaudeResetCreditsIcon />}
      label={<>Show Claude reset count</>}
      description="Shows Claude reset badges and the monthly budget on hover cards when available. OFF stops all reset-count queries and hides the budget badge. Uses an unofficial, read-only Claude endpoint that Anthropic may change or restrict."
      checked={enabled}
      onToggle={toggle}
    />
  );
};
