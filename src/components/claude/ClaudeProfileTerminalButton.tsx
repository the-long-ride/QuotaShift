import { createContext, useContext, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { ClaudeAccount } from "../../utils/common/types";

interface Props {
  account: ClaudeAccount;
}

export const ClaudeProfileTerminalContext = createContext<
  ((account: ClaudeAccount) => void) | null
>(null);

export function ClaudeProfileTerminalButton({ account }: Props) {
  const preview = useContext(ClaudeProfileTerminalContext);
  const opening = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const open = async () => {
    if (opening.current) return;
    opening.current = true;
    setBusy(true);
    setError("");
    try {
      if (preview) preview(account);
      else await invoke("open_claude_profile_terminal", { configDir: account.configDir });
    } catch (failure) {
      setError(typeof failure === "string" ? failure : "Could not open the Claude Code terminal.");
    } finally {
      opening.current = false;
      setBusy(false);
    }
  };
  const profileLabel = account.profileName?.trim() || "this profile";
  return (
    <span className="claude-profile-terminal">
      <button
        type="button"
        className="claude-account-folder-btn claude-profile-terminal-btn"
        aria-label={`Open Claude Code terminal for ${profileLabel}`}
        data-tooltip={error || `Open Claude Code CLI with profile ${profileLabel} in Terminal`}
        disabled={busy}
        onClick={(event) => {
          event.stopPropagation();
          void open();
        }}
        onDoubleClick={(event) => event.stopPropagation()}
      >
        <svg
          viewBox="0 0 24 24"
          width="12"
          height="12"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M3 12h13m-5-5 5 5-5 5" />
        </svg>
      </button>
      {error && (
        <span className="claude-terminal-error" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
