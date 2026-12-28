# QuotaShift Software Specifications

Engineering and AI-agent reference for the current source tree. Incrementally synchronized for **v1.3.12** on **2026-12-28**. See [INDEX.md](INDEX.md) for the machine-indexed specification graph.

| # | File | Scope |
| --- | --- | --- |
| 01 | [System overview](01-system-overview.md) | Runtime planes, components, storage, and invariants |
| 02 | [Security and credentials](02-security-and-credentials.md) | Secure storage, credential boundaries, router security, dependency mitigation |
| 03 | [Provider monitoring and switching](03-provider-monitoring-and-switching.md) | Antigravity, Codex, Claude monitoring, account switching, refresh, and ordering |
| 04 | [Desktop shell and overlay](04-desktop-shell-and-overlay.md) | Main window, dialogs, zoom, tray, overlay, taskbar strip, and shortcut-visible UI |
| 05 | [Claude guardrails and process lifecycle](05-claude-guardrails-and-process-lifecycle.md) | Multi-profile polling, reset-credit fallback, gateway connect, suspension, resume, and safety gates |
| 06 | [Settings and configuration](06-settings-and-configuration.md) | Preference keys, defaults, global/in-app shortcuts, CLI rotation settings, and UI behavior |
| 07 | [Backup and recovery](07-backup-and-recovery.md) | Encrypted backup payload, credentials backup, compatibility, merge, and pool restore |
| 08 | [Codex routing and pools](08-codex-routing-and-pools.md) | Codex account sync, native SIWC, Model Pools V2, loopback HTTP gateway, Anthropic translation, and telemetry |
| 09 | [Agent API and CLI failover](09-agent-api-and-cli-failover.md) | Localhost Agent API gateway, skill installation, CLI pool rotation, idle probing, disambiguation, and resume recovery |

## Prior as-built snapshot

- `docs/superpowers/specs/2026-09-21-v1-1-1-as-built-sync.md` (v1.1.1 As-Built Specification, retained locally if present)

The v1.3.7 scoped documentation update covers local AI token usage, persistent history and chart controls, Codex process-ownership isolation, shared encrypted import dialogs, monitored-display recovery, and release-version alignment. Prior source-verification metadata is retained until full CI and native process testing are complete. The prior whole-repository inventory remains recorded separately in `.sync-state.json`; this scoped update does not advance its global baseline. When documentation and source disagree, the current source is authoritative.

**Reading order:** [INDEX](INDEX.md) → 01 → 09. **User setup/manual:** `GUIDELINE.md`.

## v1.3.12 implementation status

- [Sort accounts by quota reset time](03-provider-monitoring-and-switching.md#sort-accounts-by-quota-reset-time): choose the 5-hour or 7-day window, or Monthly on Codex. Unknown reset times stay last for both sort directions.

- [Local token usage](04-desktop-shell-and-overlay.md#local-token-usage-modal-v137) shows one compact range for the visible chart window. The UTC/Local header switch identifies the active time zone.

- [Claude account cards](05-claude-guardrails-and-process-lifecycle.md#profile-identity-and-visibility-model) display the latest expected sign-in end when the profile reports it. Hover or focus for the exact local time; sign-in may end earlier. No new credential reads or refreshes.

## v1.3.10 implementation status

- [Antigravity Unified Login switching & capture](03-provider-monitoring-and-switching.md#apply-and-restart-on-switch): Antigravity 2.40+ stores Unified Google Login sessions in `gemini:antigravity-unified` gated by `~/.gemini/antigravity-unified-session`. QuotaShift now reads the active slot (`id_token_email` fallback when `id_token` is absent), preserves `unified` across capture and keep-alive sync, writes the target slot while clearing the stale slot and toggling `~/.gemini/antigravity-unified-session` on switch, clears both slots and the marker on delete, resolves modern `language_server` binary OAuth credentials when `app/out/main.js` is absent, and preserves `"consumer"` `auth_method` when refreshing `flexible-api` unified tokens.
- [Claude profile terminal tooltip](05-claude-guardrails-and-process-lifecycle.md#profile-terminal-sign-in-v138): `ClaudeProfileTerminalButton` now labels its hover tooltip `Open Claude Code CLI with profile <profileName> in Terminal` (falling back to `this profile` when unnamed).

## v1.3.9 implementation status

- [Claude CLI `/usage` parser & usage credits](05-claude-guardrails-and-process-lifecycle.md#usage-sources-and-frontend-retention-cache): `claude -p /usage` now parses both legacy single-line and updated multi-line `/usage` output (`Current session`, `Current week (all models)`, and `Usage credits` / `Extra usage`), resolves time-only 5-hour reset timestamps (rolling to the next local calendar day when already passed) and date-only credit reset timestamps, ignores `What's contributing to your usage?` / `Subagents` percentages, and feeds CLI `extraUsage` to Claude cards, the retention cache, and hover/overlay credit badges (`status.extraUsage ?? resetCredits?.extraUsage`).
- [Compact credit badges](04-desktop-shell-and-overlay.md#tracked-trayoverlay-state-and-quota-presentation): Claude extra usage renders as `$X` (Remaining), `$X/$Y` (Used), or `$X` (uncapped spend), and Codex balances render as bare numbers or `Unlimited`, without word suffixes; exhausted, zero, and unavailable balances remain hidden across dashboard cards, taskbar/overlay hovers, and the showcase.

## v1.3.8 implementation status

- [Claude profiles](05-claude-guardrails-and-process-lifecycle.md#profile-terminal-sign-in-v138): the sign-in icon opens the installed Claude Code CLI in a new terminal for the selected profile. It also works on signed-out cards. The web showcase shows a simulation notice instead.
- [Desktop shell](04-desktop-shell-and-overlay.md): taskbar and overlay hovers mirror the exact tracked account’s dashboard credit badge, including updates and clearing while the hover is open. Claude shows extra usage in USD; Codex shows its native credits. Token Usage starts on **24 hours** in the desktop app and showcase.

## v1.3.7 implementation status

The header token-usage modal reads recorded local history for detected Antigravity, Codex, Claude Code, and OpenCode sources, with filtered summaries, UTC/local calendar grouping, peak ranges and zoomable horizontal scrolling. The first import prioritizes recent history; later launches and Refresh reuse a persistent usage-only JSON cache and reparse new or changed sources. Reopening uses the app-session cache. The six filters use CommonDropdown, header SVG actions offer UTC/local time, Info, confirmed full rescan, Refresh and Close, and chart columns open detailed breakdowns. SVG chart buttons zoom in/out and jump to the oldest/latest interval, and peak week includes both endpoints. No hooks or continuous watcher are installed. Both Data import actions use one shared file-drop/picker modal before the existing encrypted passphrase flow. The overlay and taskbar use a common subscription/snapshot hydration path with serialized native window transitions and preserved tracked identities. Codex Apply now distinguishes desktop/IDE-owned helpers from independent CLI sessions and avoids auto-selecting an unrelated conversation when its identity is missing. See [03](03-provider-monitoring-and-switching.md), [04](04-desktop-shell-and-overlay.md), and [09](09-agent-api-and-cli-failover.md) for details and limitations; see [06](06-settings-and-configuration.md) and [07](07-backup-and-recovery.md) for import behavior. Claude hover cards distinguish the reported monthly spending budget from prepaid credits. The browser showcase uses sample data and simulated switching and import; it does not exercise native desktop or process behavior. See [04](04-desktop-shell-and-overlay.md).

## v1.3.6 implementation status

Manual account refreshes report loading separately per account and show a one-second clockwise border sweep only after a fresh quota result. The Glass taskbar uses a shiny white beam instead of burnt orange. The Antigravity Claude Models pool shows Claude-only branding without changing saved pool identifiers. See [provider monitoring](03-provider-monitoring-and-switching.md) and [desktop shell](04-desktop-shell-and-overlay.md) for the exact behavior.

## v1.3.5 implementation status

Antigravity quota membership follows the offered model catalog, retaining disabled or exhausted values for offered models while preserving cache/source precedence on incomplete refreshes. Confirmed Google `invalid_grant` responses require reauthentication; transient refresh failures remain retryable. Legacy Antigravity poll suspensions no longer block retries, and tray tooltips omit absent third-party quota rows. Release version metadata is aligned at 1.3.5.

## v1.3.4 implementation status

v1.3.4 is a fix release on top of v1.3.3: Claude usage is read with `claude -p /usage` only (as in v1.3.2) and QuotaShift removes the statusLine bridge that v1.3.0–v1.3.3 installed into Claude Code settings, so a custom statusLine is no longer wrapped (see [05](05-claude-guardrails-and-process-lifecycle.md)). Sessions that still run the old bridge (`src-tauri/src/claude/monitor/shell.rs`) now bound the chained previous statusLine command with one 5 s deadline, kills its process tree when the deadline passes, and ends each bridge process after at most 10 s, so stuck chained commands no longer leave idle QuotaShift processes behind (see [05](05-claude-guardrails-and-process-lifecycle.md)). Non-Windows builds also drop Windows-only dead code that failed CI under `-D warnings`, with no behaviour change.

## v1.3.3 implementation status

The current spec set is synchronized across v1.3.0–v1.3.3 additions: scheduled **Auto Backup** in `Settings > Data` (encrypted Full or Credentials backups, `QSF1` vault passphrase storage, missed-schedule catch-up, atomic Rust writes), cross-provider tier precision & dark/light badge palettes (`PRO+`, `ENTERPRISE`, Codex `GO`/`Pro5x`/`Pro20x`/`Pro50x`/`STD`/`PRE`, Claude `Max 5x`/`Max 20x`/`STD`/`PRE`, multiline tier tooltips), Codex multi-workspace profile separation & rotated-token propagation, credential/backup freshness checks, default+managed Claude `statusLine` bridge monitoring & unauthenticated cards, shared HTTP pooling & reset-credit HTTP 429 cache/backoff resilience, per-account quota polling controls, lazy secondary window lifecycle, Windows 10 taskbar self-repair, and the interactive showcase site (`site/`).
