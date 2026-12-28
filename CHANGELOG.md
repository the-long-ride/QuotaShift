# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

## [1.3.12] - 2026-12-28

### Added

- **Sort by quota reset time:** In any provider’s account tab, open **Sort → Reset time** and choose **5 hours** or **7 days**; Codex also offers **Monthly**. **Asc** puts the earliest reported reset first and **Desc** the latest. Accounts without a reset for that window stay last in either direction.

### Fixed

- Corrected the date beside a Claude Code profile’s email: it shows the latest expected end of the stored sign-in, not the short-lived access token that can expire on the day you log in. No date is shown when sign-in timing is unavailable.

### Changed

- **Local token usage:** Choose **UTC** or **Local** directly in the header. The chart now shows one range for the visible interval (for example, `27 Dec · 08:00–22:00`), without repeating the date or time zone. Hover or focus the range for full dates and the selected zone.

## [1.3.11] - 2026-12-27

### Added

- Claude Code account cards show the current login access token’s expiry date next to the email, followed by a clock. Hover or focus it for the full local date and time. Profiles without a reported expiry show no date.

## [1.3.10] - 2026-12-13

### Fixed

- **Antigravity Unified Login session switching & capture:** Support Antigravity 2.40+ dual-slot keyring storage (`gemini:antigravity-unified` + `~/.gemini/antigravity-unified-session` marker alongside legacy `gemini:antigravity` and `state.vscdb`). Switching accounts now updates the active slot, removes the opposite slot's stale keyring entry, and creates or removes `~/.gemini/antigravity-unified-session` to match the applied account across Windows, macOS, and Linux, while `delete_antigravity_session` clears both slots and the marker.
- **Antigravity unified account email & OAuth refresh:** Extract `id_token_email` when `id_token` is absent in `gemini:antigravity-unified`, preserve the `unified` flag through capture and keep-alive sync, fall back to scanning the installed `language_server` binary when `app/out/main.js` is absent, and preserve `"consumer"` `auth_method` when refreshing `flexible-api` unified tokens via the enterprise/unified OAuth client.

### Changed

- **Claude profile terminal tooltip:** Update the Claude card terminal sign-in button tooltip to `Open Claude Code CLI with profile <name> in Terminal`.
- **Release metadata and documentation:** Align app and showcase versions at 1.3.10 and synchronize specifications and the AI support guide.

## [1.3.9] - 2026-12-13

### Added

- **Claude CLI usage credits:** Parse the `Usage credits` / `Extra usage` section (`$spent / $limit spent` and uncapped `$spent`) from `claude -p /usage` and surface it on Claude account cards, the renderer retention cache, and hover/overlay credit badges (falling back to `/api/oauth/usage` when absent).

### Fixed

- **Claude Code `/usage` parser:** Support the updated multi-line `/usage` output format (heading, progress bar, and `Resets ...` on separate lines), time-only 5-hour session reset timestamps (e.g., `Resets 1:30am (Asia/Ho_Chi_Minh) · 4h 19m of 5h`, rolling over to the next local calendar day when the time has already passed), date-only credit reset timestamps, and ANSI escape sequences while ignoring percentages in `What's contributing to your usage?` and `Subagents`.

### Changed

- **Compact credit badges:** Show Claude extra usage as `$32.50` or `$17.50/$50.00` and Codex balances as a bare number or `Unlimited`. Hide exhausted, zero, or unavailable credit badges. The dashboard, taskbar and overlay hovers, and web demo use the same rules; tooltips still explain the amounts.
- **Release metadata and documentation:** Align app and showcase versions at 1.3.9 and synchronize specifications and the AI support guide.

## [1.3.8] - 2026-12-09

### Added

- **Claude profile login:** The sign-in icon on a Claude profile opens an interactive Claude Code terminal with that profile selected, including signed-out cards. It does not log in automatically or modify credentials.

### Fixed

- **Credit badges in hover cards:** Match the tracked account card’s Claude extra-usage amount or Codex credit balance in taskbar and overlay hovers, including the web demo. Claude follows Used/Remaining mode and keeps the last reported amount when the dashboard still displays it. An open hover updates when the amount changes or clears.

### Changed

- **Local token usage:** Open on the 24-hour range by default in both the app and the web demo.
- **Release metadata and documentation:** Align app and showcase versions at 1.3.8 and update the user guide, specifications, and AI support guide.

## [1.3.7] - 2026-12-08

### Added

- **Claude monthly budget in hover cards:** Show the monthly extra-usage spending cap minus reported spend on supported hover cards. Enable **Settings → Monitoring → Show Claude reset count** to fetch it. A recent direct observation is required; unknown, stale, and desktop-fallback amounts are hidden. A known zero shows as $0.00. This is not a prepaid credit balance.

- **Drag-and-drop imports:** Import credentials and Import backup now open a shared file-selection dialog before the passphrase step. Drop a single encrypted .json/.enc file or click the zone to open the native file picker, review the filename, and Continue. Invalid files or encrypted envelopes are rejected inline; Cancel returns to Settings without importing anything. No new filesystem permissions or backup format changes.
- **Local AI token usage:** Add a chart button between Settings and Background Services. The dashboard shows retained local token history for detected Antigravity, ChatGPT Codex, Claude Code, and OpenCode data sources, with agent/model/reasoning-effort/cache filters, 24-hour through all-time ranges, automatic or hourly/daily/weekly/monthly/yearly grouping (UTC or device local time), summary cards, cache-hit rate, peak usage, zoom, and history navigation.
- **Persistent local token accounting:** Save usage-only data, hashed source identities, per-file size/modification checkpoints (including the OpenCode WAL), and last scan time in QuotaShift's local data directory. First import prioritizes recent files, then older history. When a saved cache exists, app startup automatically loads it and reconciles source metadata; normal Refresh does the same. Reuse stored contributions and reparse only new or changed sources. Replace contributions instead of adding cumulative counts. A separate confirmed Full rescan rebuilds from retained source history while leaving the prior cache intact on failure. No agent hooks, remote telemetry, or continuous watcher are introduced.

### Fixed

- **Windows CI:** Verify quoted Claude status-line stdin and EOF using a native single-thread test subprocess. Production status-line timeouts are unchanged.

- **Monitored cards on overlay and taskbar:** Serialize native display transitions and remove duplicate startup window creation. Retain the latest monitored-card payload in native memory so newly opened windows can hydrate immediately after registering their live listener. Preserve the ordered tracked list and keep matching cached cards while their accounts load instead of substituting the active account. Report native creation failures in logs and prevent stale snapshots from overwriting newer live updates.

- **Local token usage loading and navigation:** Use four SVG-only chart controls with tooltips and accessible labels for zoom in/out, jump to the oldest bucket, and jump to the latest bucket. The oldest action scrolls to the left edge; latest scrolls to the right edge. Display theme-aware animated skeletons with reduced-motion support, cached results while refreshing, and a last-scan timestamp. Use the shared CommonDropdown for all six filters, including native-dialog menu placement. Keep a single chart scale across scrolling and zoom, use native horizontal scrolling with bounded rendering, and preserve the date-anchored viewport during updates. Peak cards show interval ranges (including the start and end of the peak week). Chart columns open detailed breakdowns of the selected interval and its agents, models, effort, and cache status. Header SVG controls switch UTC/local calendar labels and grouping, show source limitations in an Info dialog, confirm full rescans, refresh incrementally, and close the modal.

- **Codex restart isolation:** Distinguish ChatGPT Desktop/IDE-owned Codex helpers from independent terminal CLI processes using ancestry, executable identity, and arguments. Plan termination and CLI restoration from the same snapshot; preserve terminal shells, do not launch a previously closed desktop, and leave unidentified app-server processes alone. Abort credential application if a selected process fails to exit. When the original CLI conversation cannot be identified, offer an explicit resume command instead of automatically using a potentially unrelated `--last` conversation.

### Changed

- **Interactive web showcase:** Explore sample Token Usage charts, Claude monthly-budget badges, the quota refresh animation, and simulated Codex switching and encrypted import. The browser demo does not scan local history, restart apps, or change credentials or backups.

- **Release metadata and specifications:** Align the frontend, Rust package and lockfile, Tauri configuration, and showcase shim to 1.3.7; synchronize relevant canonical specifications, source mappings, and AI support guide.
- **Local-history limitations:** OpenCode SQLite history requires a compatible local `sqlite3` reader; database-only Antigravity history is not supported. Copied/forked Codex history may overcount. Agent availability is inferred from local data roots rather than a complete installation inventory. All time refers to retained local records, not account-wide lifetime usage.

## [1.3.6] - 2026-12-03

### Added

- **Quota refresh feedback:** Refresh and Refresh All show loading for each eligible account across the dashboard, overlays, Windows taskbar, and hover cards. A successful quota refresh sends a single-color light clockwise around the card border once in one second. The Windows taskbar in Glass theme uses a shiny white beam; other surfaces use burnt orange. Failed, cached-only, and scheduled refreshes do not show the border. Reduced-motion mode shows the brief border without animation.

### Fixed

- **Antigravity Claude Models pool:** Removed the OpenAI label and icon from this Claude-only pool across account cards and monitored views. Existing pool IDs, saved data, and standalone Codex branding are unchanged.

## [1.3.5] - 2026-12-02

### Fixed

- **Antigravity quota availability and retry behavior:** Use the offered model catalog as the quota membership boundary while retaining disabled or exhausted quota entries, including reset-only `quotaInfo`, for models that remain offered. Preserve cached or saved quota according to source freshness when refresh data is incomplete, and let legacy Antigravity poll suspensions retry. A missing third-party quota row is omitted from the selected local/cloud payload, with grouped fallback when the model catalog is unavailable.
- **Antigravity sign-in errors:** Require sign-in for a structured Google HTTP 400 `invalid_grant` or when refresh is needed without a usable refresh token. Transient refresh failures remain retryable; quota 403 access denial is reported separately and stays eligible for later polling.
- **Claude quota polling:** Once both guardrails are off, monitored Claude accounts can pause or resume automatic quota polling directly from their cards. This keeps the account visible in monitoring and leaves manual refresh available.

### Changed

- **Frontend coverage in CI:** Require at least 95% coverage for lines, branches, and functions on Windows, Linux, and macOS.

### Security

- **Rust dependency update:** Update `cookie` to 0.18.3 to address [RUSTSEC-2026-0594](https://rustsec.org/advisories/RUSTSEC-2026-0594.html).

## [1.3.4] - 2026-11-30

### Fixed

- **Claude statusLine bridge no longer piles up processes:** Claude Code starts one `quotashift.exe --claude-statusline-bridge` per statusLine refresh, and a slow or stuck chained statusLine command (for example another tool's statusLine run through PowerShell) used to keep every bridge alive, leaving dozens of idle QuotaShift processes in Task Manager.
  - Writing the payload to the chained command, waiting for it and reading its output now share one 5 s deadline. Writing and reading run on their own threads, so a command that never reads its input or a background process that keeps its output open cannot stall the bridge.
  - When the deadline passes, the whole process tree is killed (`taskkill /F /T` on Windows; the shell runs in its own process group and the group is killed on macOS and Linux), and nothing from that command is printed.
  - Each bridge process exits after at most 10 s whatever it is waiting on, first killing a chained command that is still running.
  - On Windows, a process that the chained command left behind after its shell had already exited cannot be found to kill; the bridge itself still exits on time.

### Changed

- **Claude usage comes from `claude -p /usage` only, as in v1.3.2:** QuotaShift no longer installs its `--claude-statusline-bridge` into Claude Code `settings.json`, so it no longer wraps or hides a custom statusLine, and accounts used mostly in Claude Desktop no longer depend on a terminal session reporting usage. `statusLine` snapshots are no longer ingested.
  - Bridge entries installed by v1.3.0–v1.3.3 are removed from the default profile (`~/.claude`) and QuotaShift-managed profiles when Claude monitoring runs. The statusLine QuotaShift replaced is restored from its saved copy (`~/.quotashift/claude-statusline-previous*`), or the entry is dropped when nothing was replaced. A statusLine that is not QuotaShift's is never touched, and an unreadable `settings.json` is left unchanged.
  - Running or monitored accounts now re-probe on the fast interval instead of the idle interval, so their cards follow Claude Desktop within about a minute. Other accounts keep the idle interval, and manual Refresh still probes immediately.
  - The `--claude-statusline-bridge` command mode stays so a Claude Code session started before the cleanup keeps working with the new time limits.
- **Statusline runner moved to its own module:** the chained-command runner is now `src-tauri/src/claude/monitor/shell.rs` (`run_previous_statusline_command`, previously `run_shell_command` in `monitor.rs`), with `CREATE_NO_WINDOW` as one shared constant and dedicated tests in `monitor/shell_tests.rs`.

## [1.3.3] - 2026-11-28

### Added

- **Scheduled Auto Backup (`Settings > Data`):** Add automated encrypted backups (`Full Backup` or `Credentials Only`) configurable by local start time (`23:00` default) and repeat interval (`1–365` days or `1–168` hours), folder picker (`Browse` / `Open`), `Overwrite existing file` (`QuotaShift-Backup.json` vs. `QuotaShift-Backup-YYYY-MM-DD[_HH-mm].json` timestamped exports), `QSF1` OS-vault-stored backup password (`quotashift_auto_backup_passphrase_v1`), `Back up now`, atomic Rust file writes (`write_auto_backup_file`), and immediate catch-up execution on launch/focus when a scheduled run was missed (`>= 2` minutes overdue, with 5-minute failure backoff).
- **Codex workspace vs. personal profile separation & sub-tier badges (`Pro5x` / `Pro20x` / `Pro50x` / `STD` / `PRE`):** Decode OpenAI JWT `https://api.openai.com/auth` claims (`chatgpt_account_id`, `chatgpt_plan_type`, `chatgpt_user_id`, `organizations`) and `/backend-api/accounts` `structure` (`personal` vs. `workspace`), verify `usage.account_id` before updating a card's usage/tier, propagate rotated refresh tokens across sibling cards sharing the same prior refresh token without overwriting distinct `accountId`s, and map `openai/codex` plan slugs to `Pro5x` (`prolite`), `Pro20x` (`pro`), `Pro50x` (`promax`), `PRE` (`self_serve_business_prolite`), and `STD` (`team`/`business`/`self_serve_business*`).
- **Antigravity `PRO` vs. `PRO+` & `ENTERPRISE` detection:** Extract selectable, non-internal, non-disabled, non-media next-gen model names (`premiumModels`: `neon`, `argon`, `carbon`, and non-lightweight `gemini >= 4`, honoring `agentModelSorts` and populated `quotaInfo` in `src-tauri/src/antigravity/quota/premium.rs`) from `fetchAvailableModels` and IDE `clientModelConfigs` before pool aggregation, upgrading eligible Pro accounts to an orange `PRO+` badge while preserving cached `PRO+` / `premiumModels` across transient catalog failures, and recognizing `ENTERPRISE` plans (`15×` usage multiplier) alongside dark/light theme badge colors across Antigravity, Codex, and Claude.
- **Cross-provider tier badge hover tooltips & Claude sub-tiers:** Upgrade `.app-tooltip` and `Tooltip` for wrapped multiline copy with bottom-edge clamping and attach tier comparison tooltips across Antigravity, Codex, and Claude cards (distinguishing Codex `FREE` ~0.5× Go / ~0.25× Plus vs. `GO` ~2× Free 1-month usage caps). Claude cards prefer `userRateLimitTier` over `rateLimitTier` and resolve `Max 5x`, `Max 20x`, `STD` (standard/default Team seats such as `default_raven`), and `PRE` (premium `5x`/`20x` Team seats).
- **Official-first Claude multi-profile `statusLine` monitoring & collapsed Open Home Folder button:** Auto-install `--claude-statusline-bridge` across authenticated default (`~/.claude`) and QuotaShift-managed (`~/.quotashift/claude-profiles`) directories (preserving each profile's prior `statusLine` under `~/.quotashift/claude-statusline-previous/` without touching third-party profile stores), ingest per-profile snapshots under `~/.quotashift/claude-profile-sessions/` across all authenticated profiles, piggyback `five_hour`/`seven_day` usage from opt-in reset-credits responses, gate idle `claude -p "/usage"` CLI fallbacks with `idlePollInterval` and cached 5-hour `resets_at`, and add a 22×22px Open Home Folder button (`OpenLocationSvgIcon`) on the right-most action slot of collapsed Claude cards.
- **Immediate `~/.quotashift/claude-profiles` cards:** Automatically discover QuotaShift-managed Claude profiles under `~/.quotashift/claude-profiles`, surface newly created non-gateway profiles immediately as `"Not signed in"` cards with copyable launcher commands (`claude-<name>`) and folder access (skipping polling and reset queries until signed in, and hiding Model-Pool gateway-only profiles), trigger rescan on creation/close when a profile was created, and seamlessly upgrade the same card ID after sign-in (including OAuth profiles with `subscriptionType: null`).
- **Claude extra-usage and Codex credit balance on account cards:** The Claude card shows the `extra_usage` pay-as-you-go credit from `/api/oauth/usage` (fetched without `skip_spend` only when `Show Claude reset count` is ON, 3-hour shared cache, kept through desktop-fallback and 429/stale paths) as `$X left` / `$X / $Y used` / `$X used` following the Remaining/Used setting. The Codex card shows the `wham/usage` `credits` balance as `N credits` or `Unlimited`, hidden when the account has no credits and unaffected by the Remaining/Used setting.

### Changed

- **Version & showcase alignment (`1.3.3`):** Bump app version across `package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`, and `site/shims/tauri-api-shim.ts`.
- **Normalized sort multipliers & monitored tier ranks:** Updated cross-provider usage sort multipliers (Antigravity `ENTERPRISE` = `15`, `PRO+` = `3`; Codex `Pro50x` = `50`, `Pro20x` = `20`, `Pro5x`/`PRE` = `5`, `GO` = `0.5`, `PLUS`/`STD` = `1`; Claude `Max 20x`/`Max 5x`/`PRE`/`STD`) and `MonitoredAccountsModal` tier ranking, plus CSS badge modifier slugging via `tierBadgeSlug` (`PRO+` → `pro-plus`).
- **Context menu monitored-account shortcut:** Replace per-item `Untrack this account` in overlay and taskbar context menus with `Manage monitored accounts` when multi-tracking is enabled.
- **Docs/specs:** Synchronize the full specification suite (`docs/specs/01`–`09`, `INDEX.md`, `README.md`, and `.sync-state.json`) and [llm.txt](llm.txt) for v1.3.3.
- **Free/Plus Antigravity plans:** the Gemini pool shows only its weekly lane in account cards, overlay and taskbar (`weeklyOnly`); the Claude/OpenAI pool keeps both windows and unknown plans keep both.
- **Weekly-only Gemini lane width & `5H` label:** the weekly-only Gemini row spans the full card width (expanded and compact), and the compact `5HR` label is now `5H` everywhere (cards, Codex pools, tray tooltip).
- **Reset badge:** account cards and the taskbar hover card no longer show `N reset(s)` text. On account cards the reset count is a bordered pill (gift icon `14px` plus the bare count) placed right after the quota switch for both Claude and Codex; clicking it opens the reset-details dialog, and it is hidden at `0`. The taskbar hover card chip keeps the gift icon followed by `- N`, and the overlay reset tooltip reads `Reset credits - N`.
- **Overlay & taskbar reset badge:** `OverlayCard`, `OverlayCircleNode` and `TaskbarColumn` show only the reset number (no gift icon), pinned to the top-left of the avatar for every provider (Codex and Antigravity now match Claude, whose 5H guardrail owns the top-right corner).
- **Weekly short label `WK` → `7D`:** overlay, taskbar, cards, tooltips, circle arcs, Codex pools and tray tooltip, matching the `5H` width.

### Fixed

- **Overlay, taskbar & Claude summary tier badge parity:** Preserve exact account-card tier labels (`Max 5x`, `Max 20x`, `STD`, `PRE`) across `OverlayCard`, `OverlayCircleNode`, `TaskbarColumn`, `TaskbarTooltipCard` (using `formatResetCount`), overlay hover tooltips, and `ClaudeTab` summary/tier filters (`claudeAccountDisplayTier`), omitting unknown `"OTHER"`/`"PRO"` fallback badges and dropping `"Free"` fallback overrides on Codex/Antigravity overlay payloads.
- **Windows installer closes a running app first:** before copying or removing files the NSIS installer now force-kills every `quotashift.exe` (`taskkill /F /T`) and waits until the process is gone (up to about 10 s) so a running tray/overlay instance no longer causes `Error opening file for writing`.
- **Claude `statusLine` PowerShell command forwarding:** Pass prior `statusLine` commands on Windows via `cmd /D /S /C` with `.raw_arg(format!("\"{command}\""))` so commands containing inner quotes (such as `powershell -Command "..."`) execute instead of echoing their script text.
- **Windows NSIS installer finish-page autostart & shortcut order:** Move the default-checked `Start QuotaShift when device starts up` checkbox (`autoStartAtLogin`) to `MUI_FINISHPAGE_SHOWREADME` above the default-unchecked `Create desktop shortcut` checkbox (`FinishShow`/`FinishLeave`), running `EnableAutoStart` once while preserving existing `/UPDATE` autostart state.
- **CI & test log isolation:** Gate `logger.rs` disk writes behind `!cfg!(test)` so Rust unit tests keep warnings in memory without writing to `~/.quotashift/quotashift.log`, add `pnpm run test:rust` and `pnpm run check` scripts, include `scripts/*.{mjs,js}` in Prettier checks, and enforce formatting, `build:site`, and `RUSTFLAGS="-D warnings"` (`--all-targets`) in CI.

- **Reset-credit HTTP 429 rate-limit protection (Codex & Claude):** Decoupled Codex reset-credit polling into a dedicated persistent 3-hour cache (`~/.quotashift/codex-reset-cache.json`) with sharp-drop (`>=80% → <=20%`) and grant-expiry early refresh; raised Claude's persistent reset-credit cache (`~/.quotashift/claude-reset-cache.json`) to 3 hours, staggered multi-account sweeps, honored per-account polling switches and `document.hidden`, and restricted `.credentials.json` mtime invalidation to `token_expired` only. Both providers now parse `Retry-After` (300s minimum floor, 6h cap), apply persistent `15m→30m→1h→2h→4h` exponential backoff + shared 10-minute provider circuit breaking (falling back to read-only Claude Desktop LevelDB during cooldowns), preserve last-known valid reset counts as stale with retry timestamps (plus a manual Refresh action in `ClaudeResetCreditsDialog`), and fix `CodexTab` opening the reset-credits dialog when cached reset credits live on `account.rateLimits`.
- **Credential & backup import freshness protection:** Compare refresh-token timestamps (`lastRefresh`/JWT `iat`/`auth_time` for Codex, `tokenRefreshedAt`/`refreshTokenUpdatedAt`/`lastRefresh` for Antigravity, falling back to backup `createdAt`) during `restoreCredentialsData` and `restoreBackupData` so older imported credentials never overwrite newer local refresh tokens (and never collapse distinct Codex workspace/personal `accountId`s sharing an email).
- **Codex `self_serve_business_usage_based` & `enterprise_cbp_usage_based` classification:** Evaluate Business and Enterprise plan slugs before generic `usage` → `API` matching so metered workspace plans are no longer misclassified as `API`.
- **Claude Team seats in Monitored Accounts:** show the resolved `STD`/`PRE`/`Max 5x`/`Max 20x` badge instead of `TEAM`, matching the account cards (`resolveClaudeDisplayTier`).
- **Stale Claude `statusLine` usage:** `ClaudeUsageScheduler` ignores external usage windows whose `resets_at` already passed, that belong to an older window than the stored one, or (statusLine only) that report lower usage inside the same window, so a replayed old window (for example `8%` after a reset to `2%`) never overwrites fresh usage. Live API responses skip the same-window check because usage can fall after a reset credit.
- **Antigravity Argon pool:** hide the retired Argon pool through a single `HIDDEN_POOLS` list (neither shown nor merged into Gemini); Gemini-only accounts drop the Gemini label in the overlay, taskbar hover card and account card.
- **Auto Backup no longer replaces recovery points:** with `Overwrite existing file` off, `write_auto_backup_file` now keeps an earlier backup that has the same name (for example a manual `Run now` and the scheduled run of the same day) and saves the new one as `<name>-2.json`, `-3.json`, ...; the command takes an explicit `overwrite` flag (missing = keep) and the toast reports the saved file name.

## [1.3.2] - 2026-11-20

### Added

- **Per-account quota polling switches:** Every Antigravity, Codex, and Claude profile card has a leftmost switch for scheduled quota fetching. Disabled accounts are excluded from idle polling, while monitored accounts always poll and monitoring turns the switch back on; unmonitoring leaves the switch unchanged. Manual refresh and the global Keep-alive setting remain independent. Enabling Claude Guardrails turns polling on for every Claude profile.
- **Antigravity Image Generation quota:** Show a separate percentage-only Image Generation bar at the bottom of an account card when the model catalog provides an image-model quota. The row uses the compact image icon and the existing Remaining/Used percentage preference; the API-provided reset time is shown when present (no assumed daily limit).

### Fixed

- **Windows 10 taskbar strip drift:** The dock watcher compares the real Win32 strip rectangle against the desired taskbar-aligned rectangle on every pass and performs an atomic, non-activating reposition/resize if Windows Explorer moves it. Taskbar ownership is established before showing; geometry corrections preserve Z-order to avoid interfering with tray menus.
- **Exact quota limited to the applied Antigravity account:** Exact IDE workers now require an identity match against the local device session. Non-applied accounts use cloud quotas and never enter exact-worker preparation.
- **Unified polling-switch appearance and tooltips:** The new switches reuse QuotaShift's monochrome theme styles. Model/Image Generation icons and account email hover labels use app tooltips instead of native `title` bubbles.
- **Star/Donate startup overlay:** Keep an eligible support prompt pending in the background and display it only on a genuine post-startup main-window reactivation (ignoring initial launch focus), avoiding a startup-blocking modal.
- **More reliable Antigravity Apply/restart:** Refresh credentials before closing the running IDE, stop and verify a detected agy CLI before replacing local credentials, and verify shutdown/relaunch against the selected IDE executable even when multiple Antigravity installations are running; exclude isolated exact-quota workers from user IDE targeting. Recover previously running sessions when credential writes fail.
- **Apply error reporting:** Surface switch failures in a visible error toast instead of silently dropping a rejected confirmation promise.

### Changed

- **Docs/specs:** Synchronize provider monitoring, account-card quota behavior, and restart semantics for v1.3.2.


## [1.3.1] - 2026-11-18

### Added

- **Monitored Accounts Manager modal**: replaced the header Untrack All action (when multi-account tracking is enabled) with a Monitored Accounts modal showing the tracked count (`Monitored Accounts - N`), rank-above-platform rows with tier badge and email, pointer drag-and-drop reordering with a floating ghost card and drop-target shadow, top-right quick-sort chips (`Platform`, `Alias`, `Email`, `Tier`) with ascending/descending arrow indicators, per-account untrack buttons, and an inside-modal **Untrack All** confirmation flow (`Ctrl/Cmd+Shift+U` opens the modal).
- **Community Star & Donate prompt**: added a non-intrusive support modal shown after 24 hours of first use and every 7 days thereafter (with a **Don't show this again** preference persisted in `quotashift_support_prompt_v1`), plus compact outlined **Star** (with live GitHub star count) and **Donate** buttons in the Settings modal header.

### Changed

- **Independent same-provider unmonitoring**: decoupled **Unmonitor other accounts on the same platform** from **Auto-monitor applied account** in Settings (`AutoMonitorOnApplySetting`) and wired `applyTrackEntry` / `unmonitorOtherSameProviderAccounts` across account Apply, card double-click monitoring, and **Monitor Current Account** flows for Antigravity, Codex, and Claude Code.
- **WebView2 RAM & idle CPU optimizations**:
  - Lazy-created secondary WebView2 windows (`overlay`, `overlay-tooltip`, `taskbar`) via `"create": false` and async `WebviewWindowBuilder::build()` (`secondary_windows.rs`), destroying inactive secondary windows and tearing down idle `overlay-tooltip` windows after 20s.
  - Entry-point code splitting in `src/main.tsx` (`React.lazy` + dynamic imports for main-only store, crypto, secure-storage, and keep-alive bridges) so secondary windows load minimal JS chunks.
  - Windows WebView2 memory target trimming (`ICoreWebView2_19::SetMemoryUsageTargetLevel`) to `LOW` when hiding the main window to tray and `NORMAL` when restoring, without suspending background polling.
  - Disabled main-window transparency (`"transparent": false`), paused infinite CSS animations while the main window is hidden or unfocused (`useWindowActivityAttribute` + `data-window-inactive`), increased taskbar dock watcher cadence to `500ms`, and skipped redundant `set_size`/`set_position` calls when strip geometry is unchanged.
- **Backend HTTP & process polling reuse**: introduced a shared pooled `reqwest::Client` (`system/http_client.rs`) across OAuth, quota, model catalog, and keep-alive callers, and incremental `sysinfo` process refresh (`system/process.rs`).

### Fixed

- **Keep-alive & token refresh loops**: added singleflight consumer credential mutexing (`auth/credential_store/consumer.rs`), 5-minute refresh safety windows in Antigravity and Codex keep-alive workers, and live frontend state synchronization (`useKeepAliveStateSync`) so stale token-expired banners clear after refresh.
- **Multi-track current Codex monitoring**: fixed `handleTrackCurrentCodexAccount` saving the tracked entry right before `handleTrackCodexAccount` toggled it back off.
- **Build cleanliness**: guarded test-only `resolve_codex_rollout_file` in `cli_pools/idle.rs` with `#[cfg(test)]` to eliminate compiler dead-code warnings.

## [1.3.0] - 2026-11-16

### Added

- **Quota usage presentation**: choose Remaining or Used with a segmented selector and percent icon. The selected percentage appears consistently in account cards, desktop overlay and Windows taskbar, without changing remaining-based warning colors.
- **Tier filters**: click a plan-tier badge to filter accounts; combine with search while preserving saved account ordering.
- **Apply-to-monitor preference**: opt in to adding the newly applied Antigravity or Codex account to the monitoring list without evicting existing accounts. A separate opt-in can remove tracked accounts belonging to the same provider. Monitoring still has a three-account limit and informs the user when full.
- **Untrack All & Zoom keyboard shortcuts**: configurable `Ctrl/Cmd+Shift+U` default for Untrack All (preserving confirmation), plus configurable **Zoom in** (`Ctrl/Cmd+=`), **Zoom out** (`Ctrl/Cmd+-`), and **Reset zoom** (`Ctrl/Cmd+0`) in-app shortcut bindings with settings backup support.
- **4-edge Windows 11 taskbar support**: taskbar strip layout (horizontal on `bottom`/`top`, vertical stack with up/down navigation on `left`/`right`) and taskbar hover/context panels follow the active Windows taskbar edge (`bottom`, `top`, `left`, `right`).
- **Header Background Services monitor**: stacked indicator button left of Quit showing live states for **Model Routing** and **Agent API**, opening the `Background Services` modal with quick toggles, runtime metrics, and `Configure` shortcuts.
- **AI Agent API**: opt-in local loopback gateway (`http://localhost:<port>`, bound to `127.0.0.1`, default port `45692`) with an OS-keyring Bearer secret (`com.the-long-ride.quotashift.agent-api` / `agent-api-key-v1`), unified **API key** row with manual key entry (`16–512` characters while stopped) and inline icon-only buttons with tooltips (`Show`/`Hide`, `Copy`, `Rotate`, `Save`), modal-header enable/disable switch with confirmation dialog, `Allow account rotation` defaulting to ON (`quotashift_agent_api_write_v2`), inline `Endpoint` (with copy icon) + `Test API connection` row, a collapsible `API endpoints (4)` reference (`GET /v1/accounts`, `GET /v1/pools`, `POST /v1/rotation`, `GET /v1/operations/{id}`) with sticky header while scrolling and smooth scroll-to-toggle on collapse, automatic keyring-backed user-scope Terminal/PowerShell setup printing exact executed commands transparently, and per-agent install/uninstall switches (`Claude Code`, `Codex`, `Antigravity`, `OpenCode`) with selectable slash-command usage guidance (`/quotashift-rotation`, `$quotashift-rotation`, `/skills`), version-safe managed skill overwrites, and canonical `~/.agents/skills/quotashift-rotation` cleanup when all agents are disabled.
- **Windows uninstaller full-data cleanup option**: confirmation-page checkbox (`Clean all app data (includes temp files and all data written to this device)`) paired with a backup hint (`Settings > Data`), cleaning `%APPDATA%`/`%LOCALAPPDATA%`, `$PROFILE\.quotashift`, `%TEMP%` setup/injector artifacts, Windows Credential Manager secrets, `HKCU\Environment` Agent API variables, and unmodified managed skills when selected.
- **Experimental automatic CLI failover**: for an enabled active CLI pool, confirm two separate fresh exhausted quota samples, select the next fresh eligible account, perform strict native single-process and conversation preflight, apply with restart, and submit a PID-bound one-shot continuation prompt. Requires global CLI rotation and Restart on switch ON and idle-only OFF. Incomplete/ambiguous handoffs fail closed. Account identity and quota are validated before accepting a request.
- **Floating Circle quota display mode**: `Monitored Display Visibility` now supports `None`, `Card`, `Circle`, and `Taskbar`, rendering `58×58px` circular avatar nodes with segmented bottom-to-top radial quota arcs (equal top/bottom gap via `halfGapPx` on Antigravity parallel `outer`/`inner` rings plus a top-left-exhausted Gemini 4 Argon sector), `13px` non-overlapping `.overlay-circle-bottom-badges` (`gap: 2px`), a theme-matched bottom `%` pill (`5H%/WK%` or monthly `%`), `22×22px` square pagination arrows, hover `TaskbarTooltipCard` detail panels, and an enlarged (`28×28px`) unclipped external context menu with orientation swap.
- **Horizontal & Vertical overlay stack layout**: `Overlay stack layout` setting in Appearance (for both `Card` and `Circle` modes) with `24×24px` square Card pagination arrows centered at the top/bottom (vertical) and left/right (horizontal), `cols`-aware `resolveMeasuredOverlaySize`, **Card** overlay context-menu orientation swap (`OverlayMenuSwapOrientationItem`, `.overlay-context-menu` `max-width: none`), and **Card** overlay hover displaying the anchored `TaskbarTooltipCard` detail panel.
- **Configurable Max monitored account cards**: `1–20` setting (default `3`), backed by `quotashift_max_monitored_cards_v1` in Settings Backup v3, honored across Card overlay, Circle overlay, and Windows taskbar strip.

### Changed

- **Quota setting, defaults & segmented switch UX**: simplify the label to `How to show quota usage` (defaulting to **Used**), default **Monitored Display Visibility** to **Taskbar** on Windows and **Track multiple accounts** to **ON**, animate segmented switch selection with reduced-motion support, keep `font-weight: 600` uniform across segmented buttons so toggling never shifts widths, and group Monitoring settings by purpose (moving **Codex Model Routing** from Appearance to Monitoring alongside **Agent API**).
- **Provider tab layout**: align the Antigravity no-account empty state with Codex's empty-state layout and copy, and organize the Codex tab into `Accounts` and `Model Pools` subtabs.
- **Agent selection policy**: allow pool-based next-account rotation and explicit saved-account ID selection, including eligible accounts outside CLI pools when no pool ID is supplied.
- **Background Services modal**: move `Port` into the label/endpoint presentation (`Port <port>` for Agent API), make enabled port values clickable to copy the service URL, and prompt confirmation when turning off Model Routing or Agent API from the modal switches.
- **Account cards & form polish**: clearer default borders and monitored heartbeat across all providers, continuous 3s left-to-right gradient animation on the active account's alias, Antigravity card UI omitting the Track Current Account icon button (keeping backend support), expanded-mode account card avatars matching compact view (`18px × 18px`, `4px` radius), and smaller theme-matched number input spinner arrows.
- **Claude reset-count setting**: no Experimental label; OFF prevents new optional reset-credit requests and hides the optional badges. External provider limitations can still make counts unavailable.
- **Antigravity sign-in**: prioritize capturing credentials from Antigravity's native unified sign-in and tag accounts with `authSource` (`native_capture` vs `browser_oauth`); capturing a matching email upgrades `authSource` to `native_capture` in-place while preserving `id`, `customLabel`, and saved account order, and the Capture tab auto-probes `read_antigravity_sessions` on mount to surface detected local Antigravity 2.0 sessions. `audit_granted_scopes` audits granted OAuth scope strings against `AG_GOOGLE_SCOPES`.
- **Antigravity reauthentication**: retain the account's saved ID, order, label and previous refresh token when the new token exchange does not return one.
- **Tray icon tooltip**: updated the system tray hover tooltip to `QuotaShift // the-long-ride`.
- **Appearance & Settings modal UX**: grouped into **General** (`Card view`, relocated `How to show quota usage`), **Platform** (borderless subsection), and **Monitored Display**; taller Settings modal (`min(560px, calc(100vh - 54px))`) with thin dividers between shortcut rows; **Keyboard Shortcuts** tooltip hints; **Claude** stacked initial+logo avatar fallback and expanded card alignment; account-bar tier filter tooltip suffix (`- click to filter accounts matched this tier`); and dashboard double-click untrack hint copy.
- **Header search alignment**: right-align the header search input (`Search accounts...`) next to the header action buttons (`margin: 0 6px 0 auto` on `.header-search`).

### Fixed

- **Agent rotation safety**: require a native acknowledgement before processing an API rotation; timeouts cannot release a still-running credential-write lock, and late claims are rejected.
- **Codex automated Apply**: incomplete Desktop relaunch or CLI restoration now reports an error to the agent rather than success.
- **Quota freshness and credits**: failed/cached/unverified quota cannot authorize agent rotation; Antigravity unavailable credit strings no longer appear on account cards.
- **Exact Antigravity pool freshness**: validated IDE quota refresh now replaces inherited cloud lanes and copies accuracy to the live cache; exact grouped quota becomes eligible for rotation while session-only readings remain blocked.
- **Live Agent API pool list**: saving or changing the active CLI pool immediately republishes the redacted pool snapshot, preventing stale agent selection.

- **Antigravity credit availability**: hide the credit line entirely when no valid balance exists, while retaining a real `$0.00` balance.
- **Argon depleted quota**: retain the last known 0%-remaining Argon entry if a later quota response omits the exhausted pool, bounded by a known future reset; do not treat this carried display as fresh exhaustion evidence.

- **Codex restart targeting**: distinguish ChatGPT desktop from the Codex CLI and IDE extensions; target only observed process IDs on Windows. Existing CLI resumption keeps `codex resume --last` or `codex resume <id>` semantics.
- **Antigravity restart**: target the selected Antigravity 2.0 or legacy IDE executable rather than killing both applications, prevent CLI process detection from stopping isolated quota-monitor workers or unrelated language servers, and verify that the selected application relaunches. Real-machine process lifecycle validation remains required.
- **Account monitoring on Apply**: stop testing an unprovided Rust `success` field and handle successful native switching.
- **Automatic CLI-pool failover reliability**: `switchWhenIdleOnly` preflight now probes live CLI idleness (`probe_cli_instance_idle`, failing closed on missing/reused PIDs, active descendant processes, two-sample CPU > 2.0%, or session/rollout activity within 10s) instead of unconditionally rejecting; multi-process environments disambiguate via `disambiguate_active_instance` by selecting the unique instance with a distinct normalized `cwd` and the most recent resolved Codex rollout or Agy history activity within 5 minutes (failing closed on ties, stale activity, or conflicting `cwd`s); post-restore (`type_into`/`respawn`) polls up to 2.5s (5×500ms) to verify the `codex` or `agy` process is running; and post-switch continuation failures best-effort copy `plan.commandSpec` to the clipboard with a toast (`Switched account. Resume command copied to clipboard.`).
- **Antigravity OAuth live scope-validation audit**: `exchange_antigravity_google_token` inspects the granted `scope` string in the token response (falling back best-effort to `https://oauth2.googleapis.com/tokeninfo?access_token=...`), runs `audit_granted_scopes`, returns `missingScopes` and `scopeAuditPassed`, and surfaces a warning toast and status prompt in the Add Account modal recommending Capture Local Session when `scopeAuditPassed === false`.
- **Claude unused-reset inventory reliability**: cache definitive results (`available`, `none`, `surface`) for 30m (`1800s`) and transient failures (`token_expired`, `cli_version_unknown`, `network_error`, `http_*`) for 90s, invalidating on `.credentials.json` mtime changes; expand `claude --version` binary lookup fallbacks (`%APPDATA%\npm\claude.cmd`, `~/.local/bin/claude(.exe)`, `/usr/local/bin/claude`, `/opt/homebrew/bin/claude`); fall back to verified same-account Claude Desktop `Local Storage/leveldb` (`.ldb`/`.log` read-only, never touching `Cookies` or credentials, verifying case-insensitive email match and parsing embedded `"cedar_ember"` JSON) via `read_verified_desktop_resets` when remote status is `ineligible` or `unavailable`; surface `credits.reason` in `RC?` tooltips while clarifying it does not mean `0` remaining resets; and add an `Open Claude Usage Settings` button (`https://claude.ai/settings/usage`) in `ClaudeResetCreditsDialog` when `ineligible` or `unavailable`.
- **Settings backup**: classify all new preferences and shortcut keys for export/import.
- **Rectangular OverlayCard 3-pool Argon layout parity**: keeps short (`20px`) progress bars visible across all three pools (`187px` inner width matching 2-pool no-Argon Antigravity cards in the same overlay).
- **Tray & Taskbar reliability**: multi-account primary selection, full-height/side taskbar edge docking, asymmetric tooltip/menu edge padding, and `placeTaskbarMenu` dynamic placement.
- **Overlay hover detail panel reliability**: wire live `isDraggingNow` and `onCloseMenu` state, restore hover via `activeHoverKeyRef` and `onMouseMove` after left-clicking, dragging, or closing the context menu, and reset `dataRef.current` in `OverlayTooltipApp`.

## [1.2.1] - 2026-10-28

### Added

- **Codex Router telemetry**: local token/cache totals, hourly history, per-model breakdowns, and selectable time ranges.
- **Session-aware routing and prompt-cache keys**: keep session traffic on a consistent account when possible and derive stable hashed cache keys for Claude Messages gateway requests.

### Changed

- **Model routing pool actions**: aligned `+ New Pool` button height to standard 20px action buttons and renamed button to `Add SWIC Account` with matching plus icon artwork.
- **Model Pools Router Server logs panel**: router server and logs card dynamically stretch to fill remaining Model Pools window height while enforcing a minimum 10-line view to avoid clipping.

### Fixed

- **Taskbar Antigravity hover card**: display clean Gemini logo + "Argon" without redundant "4" branding.
- **Token Usage & Cache Telemetry modal layout**: expanded modal dimensions responsively (`min(1080px, calc(100vw - 48px))` by `min(780px, calc(100vh - 72px))`), elevated window header titlebar, and anchored backdrop top margin (`top: 38px`) so the main window titlebar and controls remain visible and draggable while telemetry is open, and pinned the modal header with independent scrolling body so the header remains permanently visible while viewing metrics and telemetry.
- **Overlay Antigravity Argon pool alignment**: stretched multi-family columns so the Argon pool icon aligns horizontally with the Gemini and Claude/OpenAI logos at the top, and centered its single weekly percentage value vertically with respect to the two-row percentage values of neighboring pools.
- **Frontend build**: correct root `package.json` imports in Settings so TypeScript resolves the app version on all CI platforms.
- **Windows taskbar behavior**: harden strip Z-order and fullscreen detection while preserving tray/context-menu interaction.
- **Claude gateway defaults**: improve automatic mode, attribution headers, and experimental beta compatibility defaults.

## [1.2.0] - 2026-10-27

### Added

- **Model Pools V2 & Priority Member Ordering**: Multiple independently configured model pools run concurrently on loopback routing. Users can reorder accounts in the pool editor to establish a deterministic first-to-bottom failover priority. Requests route to the top member first, retrying up to 3 times on transient errors, and immediately switching to downstream members upon quota exhaustion (429 / quota reached).
- **Claude Code through Model Pools Gateway**: Claude Code can route via QuotaShift using native `/v1/messages` endpoint translation to OpenAI Responses streaming protocol (`sse`). Translates parallel tool calls, image tool results, and thinking effort parameters; `count_tokens` returns an estimate. Unmapped Claude models use the Default slot's pool.
- **Claude Code Connect Wizard & Launcher Integration**: Wizard provides "Launch once" and "Persist for this profile" modes using secure `apiKeyHelper` commands (`--claude-gateway-token <profile_id>`). Gateway bindings are encrypted at rest. The connections panel offers Connect, Disconnect, Clean up and Dismiss. Dedicated launcher wrappers are maintained in `.quotashift/bin/{profile_executable}`, with launcher path inspection and copy buttons in the Claude profile details dialog.
- **Model Routing Key Regeneration with Automatic Profile Sync**: Regenerating the routing key presents a confirmation modal with an automatic update switch (default ON). When confirmed, the new key updates `settings.json` across all QuotaShift-created Claude profiles and displays an informative notification listing updated profiles.
- **Enhanced Model Pools Management & Server Controls**: Model pools dialog includes real-time name search and active/inactive status filters, along with per-card enable switches and a 2-row layout. The Router server toggle switch is relocated to the Router server card with a shutdown confirmation modal. Log viewer features SVG icon actions for Errors, Copy, and Clear Logs with contextual tooltips.

### Changed

- The `/v1/messages` route no longer returns 501.
- A new launch-once connect revokes the previous launch-once token. Connect refuses profiles whose `settings.json` env defines `ANTHROPIC_AUTH_TOKEN` or `ANTHROPIC_API_KEY`.
- Refactored model pools and router server components to strictly comply with LOC limits (`.tsx` <= 350, `.ts` <= 300, `.rs` <= 300, `.css` <= 600) with 100% test coverage maintained.

## [1.1.5] - 2026-10-09

### Added

- **Full settings backup & recovery (payload v3)**: backup exports now bundle every user preference alongside accounts and pools (`version: 3`), encompassing themes, card layouts, platform visibility, WebView zoom, UI scaling, display modes, multi-track settings, poll rates, keep-alive, persistent workers, restart-on-switch, Codex pool routing, Claude guardrails, aliases, and custom keyboard shortcuts. Restores merge preferences safely, reject arbitrary keys, and reload all windows while preserving machine-specific local states.
- **Antigravity CLI Windows Terminal tab & session restoration**: when "Restart running app on switch" is enabled on Windows, QuotaShift captures a live snapshot of the active `agy` CLI process, working folder, command arguments, and conversation ID before credential switching. It attempts to resume the active conversation directly inside the existing Windows Terminal tab or console window, or respawns with `--resume <id>`, and displays an informative summary in the post-switch toast notification.
- **Dynamic ChatGPT Codex model catalog versioning**: model catalog queries to `/backend-api/codex/models` dynamically resolve the newest published Codex release tag from GitHub with an in-memory cache and retry policy, falling back to installed CLI versions or a stable floor without requiring local CLI presence.
- **Unified quota reset labels & taskbar hover meters**: account cards, desktop overlay HUD bars, and taskbar tooltip cards share unified reset time formatting ("Ready", "Disabled", or human-readable relative/absolute time). Taskbar hover cards feature aligned usage reset columns with meter dividers and section titles, and overlay progress bars provide contextual hover tooltips detailing quota window limits and model families.

### Changed

- **API-driven Antigravity pool visibility**: account cards, overlay, taskbar, and hover details display only pools available in the account's model catalog. Gemini-only accounts use a Codex-style 5-hour/weekly layout without model-family headings or icons. Fresh cloud responses replace obsolete pools; failed requests retain cached usage.

- **Multi-account Claude polling cadence**: the Claude monitoring scheduler passes all tracked account IDs to the backend instead of just the primary account, maintaining dedicated tracked polling intervals across multiple monitored Claude accounts.
- **Usage scheduler request-time anchoring**: polling interval calculations in the Claude usage scheduler anchor to request time rather than completion time, preventing slow network or CLI probes from skipping ticks or drifting to alternate cycles.
- **Cache jitter prevention**: introduced tracked cache slack calculations (`trackedCacheMaxAgeMs`) so accounts whose fetch completed slightly after a scheduled tick are not skipped on the subsequent tick.
- **Untracked display mode notification**: attempting to toggle to Overlay or Taskbar when no accounts are tracked alerts the user with an informative toast explaining that an account must be tracked first.
- **Codebase modularization & LOC limits**: refactored monolithic overlay quota builders, settings backup handlers, and CLI restore processes into dedicated single-responsibility modules, keeping 100% of files within strict LOC limits.
- Aligned the frontend, Rust, lockfile, Tauri, support guide, and engineering specifications to **1.1.5**.

### Fixed

- **Cross-platform Prettier line endings**: configured Prettier `endOfLine: "auto"` to ensure smooth check and formatting workflows across Windows CRLF and Unix LF environments without spurious formatting failures.
- **Taskbar hover tooltip dead zone**: moving the pointer across the taskbar display could leave the hover-card window shown but empty, an invisible rectangle that swallowed clicks. A placement still in flight called `show()` after the hide event, and a hover whose position lookup finished after the pointer had left still published a visible card. Hovers are now sequenced and invalidated on leave, and placement abandons itself once the card is hidden or replaced.
- **CLI restore with several instances in one folder**: conversations are now assigned newest process first, so a later instance keeps its own rollout or history entry instead of the older instance claiming it and both resuming the same conversation.
- **CLI restore keeps Codex flag operands**: `--add-dir`, `--local-provider`, `--enable` and `--disable` keep their values when the resume command is rebuilt, instead of dropping the operand and breaking argument parsing.
- **Codex release lookup is single-flight**: concurrent cold-cache model scans share one unauthenticated GitHub request instead of each making their own.
- **Track-started shortcut formatting**: fixed operating system shortcut labels in track-started notifications to accurately format platform modifier keys (Ctrl vs Command) when cycling display modes.

## [1.1.4] - 2026-10-06

### Added

- **Display modes**: the Appearance settings tab (under Monitored Display) chooses **None**, **Overlay**, or **Taskbar**. The Windows taskbar strip docks inside the taskbar and shows each tracked account's avatar with overlay-style tier, reset and provider badges, plus compact usage lines (5H and WK, or MO; Antigravity shows a Gemini line and a Claude/OpenAI line as `5H%/WK%`). The strip and its hover card always use the glass look. Hovering an item opens a larger multi-line card with the account, plan, reset count and every usage window. Other platforms fall back to Overlay.
- **Track multiple accounts (experimental)**: one switch lets you track up to three accounts from any mix of providers. The overlay stacks one card per account and the taskbar shows one item per account. Interval polling refreshes every tracked Antigravity and Codex account. Left/right navigation arrows allow scrolling when items overflow.
- **Taskbar & overlay context menus**: clicking or right-clicking a taskbar item, or right-clicking an overlay card, opens a context menu with per-account refresh, dashboard navigation, light/dark theme toggle, untracking the specific account, and hiding the display. On Windows, a native watcher closes the taskbar menu on outside clicks, and the menu auto-dismisses after 5 seconds of idle without hover.
- **Untrack all accounts**: when multi-tracking is active and accounts are tracked, a header Untrack All button prompts for confirmation and untracks all accounts, resetting display mode to None.
- **Account card focus & smooth centering**: double-clicking an overlay card or taskbar item, or choosing "Open dashboard" from the context menu, navigates to the account's provider tab, smoothly centers the card in view, and applies an attention highlight.
- **Track-started toast notifications**: adding a tracked account displays an informative toast indicating how to view it in Overlay or Taskbar and formatting the cycle shortcut based on the active operating system.
- **Restart running app on switch (experimental)**: optionally restarts a running Antigravity or Codex app after Apply so it picks up the switched account.

### Changed

- **Settings tab consolidation**: the standalone "Overlay" settings tab was removed and merged into the **Appearance** tab under the **Monitored Display** subsection, which consolidates Quota display (None / Overlay / Taskbar), UI scale slider (80%–200%), overlay theme (Glassmorphism / Mono), and the Reset monitor display button. Settings now uses a streamlined 6-tab layout (Monitoring, Appearance, Keyboard Shortcuts, Data, Logs, Help).
- **Display shortcut cycles modes**: the toggle shortcut and header button now cycle None → Overlay → Taskbar (Windows only) → None, instead of only showing or hiding the overlay. When no accounts are tracked, display mode safely falls back to None.
- **Overlay refresh** refreshes only the tracked account(s).
- **Claude reset counts on account cards**: like Codex, every Claude account card shows its remaining reset count (hidden at 0) without the opt-in. The **Show Claude reset count** setting in Monitoring now only controls the overlay and taskbar badge.
- **Experimental tag**: every setting labelled Experimental, including Persistent AG monitor, Restart running app on switch, Track multiple accounts, and Show Claude reset count, uses the same Experimental tag.
- **Overlay and card polish**: the Free Codex overlay card is now the same width as the PLUS card, avatar placeholder initials are centred, and Codex/Claude cards hide the reset count when it is 0.
- Aligned the frontend, Rust, lockfile, Tauri, support guide, and engineering specifications to **1.1.4**.

### Fixed

- The taskbar strip and its hover card are no longer cut off when the main window is zoomed (Ctrl +/- or Ctrl+wheel). The zoom leaked into those windows, so the strip rendered larger than its native window and the card was clipped and placed too high; both now undo the leaked zoom. The card also fades in without sliding from the left.
- **Claude quota when offline or behind a VPN**: a `/usage` run that prints no quota lines is treated as an error. The last good snapshot is kept and marked stale instead of blanking the bars, a per-account local cache restores it on app start, and the overlay bars fall back to the previous values.
- **Re-authentication state** clears after a successful usage fetch.
- **Restart running app on switch (Codex)**: the running desktop app is now detected before anything is stopped, so the app is reopened after the switch. Microsoft Store builds are reopened through their app id instead of spawning the executable. When no Codex process is running, nothing is stopped, opened or touched.
- **Restart running app on switch (Antigravity)**: a running `agy` CLI is now reopened in a new terminal window, in the folder it was started in, instead of only being stopped. The confirmation dialog for Antigravity and Codex now spells out which running apps (IDE, desktop app, CLI, IDE extension) will be restarted and that apps that are not running are left alone.
- **Taskbar strip clipping**: the strip reports its full content width (rounded up at fractional display scales), stays right-aligned without overflowing on the left, and leaves room for badge overhang, so no tracked account is cut off.
- **Release version display in update dialog**: resolved an issue where clicking the update notification button passed a DOM mouse event into the update check handler, causing the dialog to render `([object Object])` instead of the fetched release version tag. Added safe tag resolution and event isolation to ensure the modal and header tooltip always format clean version strings.

## [1.1.3] - 2026-09-27

### Added

- **Multi-account Codex keep-alive**: background keep-alive now monitors and maintains all saved Codex accounts in the registry, automatically executing token refresh near expiry, handling token rotation (new access token + rotated refresh token), self-healing on 401 Unauthorized responses, syncing active CLI auth (`~/.codex/auth.json`), and supporting OpenAI API key health checks.
- **Windows installer autostart default**: added "Start QuotaShift when Windows starts" checkbox to the NSIS installer (checked by default) and set the desktop shortcut creation checkbox to unchecked by default.
- **Re-authentication flow UX**: displayed target account header and highlighted active re-authentication account row during re-authentication flows across providers.

### Changed

- **Backup and restore token preservation**: account exports and merge restores now strictly preserve `refreshToken` for both Google Antigravity and OpenAI Codex OAuth accounts, preventing restored accounts from losing background keep-alive capabilities.
- **Test coverage hardening**: added comprehensive test suites for Codex keep-alive bridge and Codex operations, bringing overall line coverage to >97%.
- Aligned the frontend, Rust, lockfile, Tauri, support guide, and engineering specifications to **1.1.3**.

### Fixed

- **Codex token refresh rotation**: securely captures and persists rotated refresh tokens from OAuth token refresh responses, preventing session invalidation during continuous background maintenance.
- **Codex 401 recovery**: automatically attempts token refresh recovery upon encountering 401 Unauthorized errors during usage checks.

## [1.1.2] - 2026-09-24

### Added

- **Claude reset credits**: optional, off-by-default reset counts for the tracked non-local Claude account in the overlay and account cards. A shared details dialog shows grant information; read-only requests are cached and failures hide unavailable counts.
- **Multi-source Antigravity capture**: Add Account discovers distinct signed-in accounts from Antigravity 2.0, agy, and older IDE profiles, imports them without applying an account, and reports new versus already-saved accounts.
- **Shared capture labels**: Antigravity and local Codex capture accept an optional label and derive a useful fallback. Existing account identities are reused; Antigravity capture retains saved credentials for accounts already present.
- **Claude running-account guardrail scope**: the default-on setting limits automatic guardrail checks to profiles mapped to running Claude processes; inactive accounts keep their idle refresh cadence.

### Changed

- **Overlay sizing and badges**: compact overlays fit their measured card content and react to card size changes. The Claude reset badge tooltip shows only the remaining count; Codex keeps its expiry detail.
- **Claude and account controls**: refined guardrail and reset-credit presentation, shared reset dialog and count components, responsive account cards, and clearer keep-alive wording.
- **Source organization**: grouped tests, hooks, and stylesheets by feature. Test and coverage runners discover nested tests while the stylesheet entry point retains its cascade order.
- Aligned the frontend, Rust, lockfile, Tauri, support guide, and engineering specifications to **1.1.2**.

### Fixed

- **Local session capture**: improved per-profile Antigravity credential extraction and deduplication, Codex capture completion feedback, and reset-badge geometry.
- **Claude polling**: guardrail checks respect the running-account setting while tracked and inactive profiles continue at their appropriate refresh intervals.

## [1.1.1] - 2026-09-21

### Added

- **Codex pool usage modal**: each pool now exposes an Account / Tier / Usage view backed by the existing account usage cache, with refresh-all for eligible members, tier-aware Free/Plus quota windows, body-only table scrolling, and global warning/critical usage tones.
- **Persistent Codex usage snapshots**: successful account usage is restored from `quotashift_codex_usage_cache_v1` on launch; transient loading/error state is excluded, per-account requests are deduplicated, and fresh cached usage reduces unnecessary network requests.
- **Rebindable in-app shortcuts**: Keyboard Shortcuts is split into Global and In app groups. Added defaults for Add account (`Ctrl+N`), theme (`Ctrl+L`), card view (`Ctrl+E`), search (`Ctrl+F`), reload usage (`Ctrl+R`), Settings (`Ctrl+,`), and confirmed Quit (`Ctrl+Shift+Q`).
- **Shortcut discoverability**: shortcut-aware controls show the current binding as keycaps in the shared tooltip; Search shows its live binding in the placeholder.
- **Codex pool state persistence**: active-pool selection is persisted independently from the standalone applied Codex account and restored only when the stored pool still exists.

### Changed

- **Codex Pool Routing**: removed legacy pool auto-switch/apply behavior. One explicit active pool is authoritative, exact model matching is enforced, stale quota/model snapshots are excluded from routing decisions, active-pool OAuth credentials are refreshed/persisted before snapshots, and same-request failover remains inside the authenticated loopback router.
- **Codex pool cards**: pool avatars are square, Edit is icon-only and matches the 22px action geometry, the redundant `Selected pool` badge is removed, `Routing` appears only for confirmed routed traffic, and auth composition displays only nonzero `OAuth: n` / `API Key: n` values with `Pool empty` as the empty state.
- **Codex compact cards**: added a compact metadata row in the order `tier - email … last used`.
- **Global usage severity**: all remaining-usage surfaces now use the overlay warning orange (`#f97316`) below 20% and critical red below 10%.
- **Tracked tray usage**: native tray hover follows only the explicitly monitored Claude Code, Antigravity, or Codex account; identity is omitted and only recognized quota windows/grouped rows are published.
- **Modal/dialog shell**: shared dialogs are capped to the zoomed viewport, remain below the 38px application title bar, keep the title bar interactive with a separating shadow, and use Escape to cancel/close plus Enter to confirm.
- **Shortcut/action icons**: Keyboard Shortcuts uses action-matching icons while provider Add Account buttons retain their original provider-specific artwork; the Settings header retains its original state-aware sun/moon theme control.
- **Last-used tracking**: current local session reconciliation and successful Apply actions keep Last used meaningful across provider cards and sorting.
- **Antigravity logging**: successful quota refreshes emit one concise masked-account summary instead of routine successful low-level HTTP/diagnostic lines; failures remain diagnostic.
- **Codex diagnostics**: model-catalog and pool-router logs use masked request-boundary summaries without tokens, bodies, query strings, or credentials.
- **Code-quality consolidation**: centralized duplicated storage/release/routing constants, provider tier-summary rendering, Claude guardrail overlay payloads, copy-link/compact-refresh icons, and modal Escape handling; removed unused Settings icon exports without changing behavior.
- **Coverage scope**: production utility coverage now includes both root and nested compiled `src/utils` output; only test/build infrastructure, exact generated compatibility-shim paths, pure barrel modules, and type-only compiled modules are excluded. No business-logic `src/**` path is excluded to hide low coverage.
- Bumped application version to **1.1.1** across frontend, Rust package, Cargo lockfile, Tauri configuration, support material, and engineering specifications.

### Fixed

- **Claude per-account refresh**: loading state now settles after both successful and failed target refreshes; process-suspended profiles remain blocked from target-only manual refresh while visible suspended profiles still receive idle background usage polling.
- **Pool usage refresh consistency**: pool usage refresh reuses the shared account fetcher/cache instead of issuing an independent usage pipeline.
- **High-zoom dialog overflow**: account, pool, confirmation, and other shared dialogs no longer overflow the application window or cover the title bar.
- **Backup import feedback**: wrong passphrases render inline below the passphrase input instead of using a transient error toast.
- **Quit/header regressions**: restored the compact quit icon sizing, state-aware Settings theme icon, provider-specific Add Account icons, and a stable named `QuitButton` export for Vite/HMR.
- **Codex sync-test isolation**: fixed test interference from shared fixed-name temporary directories by process-scoping the affected temp paths.
- **Provider tier consistency**: account cards, overlay badges, and overlay tooltips now share provider-specific canonical plan mapping and the freshest detected plan source. Codex distinguishes Free, Go, Plus, Pro, Business (including legacy Team), Enterprise, Edu, and API accounts; Claude distinguishes Free, Pro, Max, Team, and Enterprise; Antigravity distinguishes Free, Plus, Pro, and Ultra.
- **CI security-policy regression**: restored the root `SECURITY.md` required by the glib mitigation contract so Windows, Linux, and macOS CI no longer fail during the frontend test step.

### Security

- Added a root `SECURITY.md` with private reporting guidance and the exact temporary dependency-exception policy.
- `RUSTSEC-2024-0429` / `GHSA-wrw7-89jp-8q8g` remains source-mitigated by the immutable reviewed `glib 0.18.5` backport required by Tauri's GTK3 dependency graph; Dependabot/audit metadata documents that the version ignore is not the runtime mitigation.
- Sensitive account persistence continues to use the authenticated AES-256-GCM native store with an OS-keyring-held encryption key; router and diagnostic changes preserve the existing secret-redaction and loopback-only boundaries.

### Testing

- Expanded frontend unit/contract coverage for persisted usage, Claude formatters/preferences/overlay sync, Codex tray state, shortcut behavior, pool UI, modal geometry, usage tones, secure-storage helpers, adapter/facade lifecycle paths, and release/spec synchronization.
- The hardened production-utility coverage gate now measures **97.96% line**, **90.07% branch**, and **97.10% function** coverage, up from the pre-cleanup 92.87% / 83.11% / 92.44%; enforced minimums are 95% line, 85% branch, and 95% function.
- Frontend suite passes **748 tests**; Rust suite passes **164 tests across 9 suites**; formatting, LOC, production-build, and TypeScript unused-symbol gates pass.

## [1.1.0] - 2026-09-19

### Added

- **Desktop Window Controls & Custom Shell**:
  - QuotaShift now opens as a normal borderless desktop window (`decorations: false`, `minWidth: 912`, `minHeight: 520`, default `960×700`) with custom titlebar controls: Minimize, Maximize/Restore, Close-to-Tray, and a confirmed Quit dialog.
  - Added native 8-direction edge and corner resize handles (`WindowResizeHandles`) without window decoration flicker or conflicts with titlebar drag regions.
  - Double-clicking the titlebar immediately toggles window maximization / restoration natively.
  - Closing the window hides to system tray; right-clicking the tray icon provides direct access to open the dashboard, toggle the overlay, refresh usage, or quit.
  - Replaced settings gear icon and quit button icon with refined theme-adaptive SVGs.
- **Dedicated Settings Logs Tab & Durable Backend Logger**:
  - `quotashift.log` now persists only `WARN` and `ERROR` records durably across app restarts to minimize disk I/O and maintain clean logs.
  - Added a dedicated "Logs" tab in SettingsModal with persistent log file size readout, "Open Location" folder opener, and a confirmed "Remove Logs" dialog (`CustomDialog`).
  - Live in-memory Session Logs terminal viewer capturing all debug, info, warn, and error records from startup to shutdown (starts fresh on next launch).
  - Terminal log viewer styled at compact `6pt` monospace font with an auto-scroll switch button (`codex-pool-switch`) and an icon-only "Copy all logs" button with visual feedback.
  - Short local timestamp formatting (`[HH:MM:SS]`) across both Rust stderr and frontend console/session logs.
- **Help Tab & AI Support Guide**:
  - Added root-level `llm.txt`, a versioned end-user support reference for AI chatbots covering provider workflows, overlay, settings, Claude guardrails/visibility, security, backup, troubleshooting, and UX tips.
  - Added Settings → Help with a copyable AI-support prompt containing the GitHub `llm.txt` link and a clear user-question placeholder.
  - Made AI support version-safe: the prompt injects the installed app version, prefers the exact tagged `v{version}/llm.txt`, falls back to main/changelog only when needed, and instructs AI assistants to flag unverified cross-version differences.
  - The issue template now injects the packaged app version instead of hard-coding a release number.
  - Added one-row author/source/Issues links plus an icon-only copy action for a simple bug/feature-request issue template.
- **Persistent Account Sorting & Claude Profile Reordering**:
  - Added the same drag-and-drop persistent card ordering to Claude Code profiles that Antigravity and Codex already use.
  - Added a right-most icon-only Sort action to every provider account bar.
  - Sort fields include Alias name, Email, Tier, Usage, and Last used, with explicit Asc and Desc choices for every field.
  - Sort actions persist the resulting card order across launches and share the same order storage as manual dragging.
  - Usage sorting normalizes consumed quota capacity before applying `weekly + (5-hour / 6)`: Antigravity Free/Plus/Pro/Ultra use `0.3×/1×/3×/15×`; Codex Pro and Pro x20 use `5×/20×` Plus capacity, while four Free monthly allowances equal one Plus 5-hour allowance; Claude Max x5 uses `5×` 5-hour and `3×` weekly capacity, while Max x20 uses `20×` and `6.5×`.
  - Claude last-used ordering is persisted from active/processing profile detection so it remains useful after relaunch.
- **Claude Code Low-Usage Resource Saver & Guardrail Defaults**:
  - Added toggle in `Settings → Monitoring`: "Reduce frequency refresh claude code usage" (description: "reduce frequency refresh claude code usage to saving device resource", default OFF).
  - When enabled, automatically throttles CLI probe frequency when usage is under 10% of limit to save device battery and CPU cycles.
  - Default suspend percentage values for Claude Code 5-hour and weekly limits are 95% and 98%.
- **Multi-Monitor Display Topology Re-anchoring**:
  - Desktop overlay monitors display topology changes (e.g. HDMI disconnect / reconnection); automatically re-clamps and resets overlay to the bottom-right corner of the primary screen if disconnected or out-of-bounds.
- **Codex Pool Routing & Backup Integration**:
  - Removed redundant separate import/export pool buttons in favor of integrated full app backup/restore supporting account pool definitions.
  - Aligned Codex pool card "Apply" button visual styling to match Antigravity and Codex active session buttons.
- **Native Main-Window Zoom**:
  - Added persisted WebView zoom ranging from 70% to 190% in 10% steps.
  - Supports keyboard shortcuts (`Ctrl+=`, `Ctrl+-`, `Ctrl+0`) and Ctrl+mouse-wheel zooming.
- **Claude Code Multi-Profile Monitoring**:
  - Added support for monitoring multiple Claude Code profiles keyed by their `CLAUDE_CONFIG_DIR` directories without modifying user credentials.
  - Automatic discovery of local Claude Code profiles, alongside manual profile directory addition via `ClaudeAddAccountModal`.
  - Account card visual and interaction parity with Antigravity and Codex cards: card header, tier badges, usage tone indicators, formatted limit labels, copy config directory path, and reauthenticate action buttons.
  - Added an icon-only per-account refresh action that forces usage refresh for only the selected Claude profile; suspended profiles keep refresh disabled.
  - Added active local session detection: automatically resolves running Claude Code CLI sessions to the active profile.
- **Claude Code Guardrails & Safe Process Suspension**:
  - Independent 5-hour and weekly quota threshold stop switches with adaptive guardrail polling intervals.
  - One-shot suspension mechanism: automatically suspends Claude Code CLI and background processes when usage exceeds configured thresholds, auto-disabling switches upon trigger.
  - Cross-platform native OS notifications (`tauri-plugin-notification`) and in-app alert banners upon guardrail suspension.
  - Safe process resumption: verifies exact PID, process start time, and profile directory before resuming; optional auto-resume at quota reset only triggers when all relevant quota windows reset and telemetry data is fresh and valid.
- **Vertical Settings Navigation**:
  - Reorganized Settings into a clean seven-section vertical sidebar: Monitoring, Appearance, Keyboard Shortcuts, Data, Overlay, Logs, and Help.
  - Replaced legacy HTML checkboxes with accessible segmented `<Switch>` button toggles.
  - Keyboard shortcuts now feature individual enable/disable toggle switches that unregister listeners and dim disabled bindings.
- **Responsive Account Card Columns**:
  - Added dynamic 1 to 4 column responsive grid layout (`useAccountCardGridColumns`) that scales with container width.
  - Added toggleable Compact and Expanded card layout modes persisted to `localStorage`.
- **Desktop Overlay Enhancements**:
  - Floating translucent HUD with selectable Glassmorphism and Mono themes synchronized with the application theme.
  - Dedicated Overlay UI scale controls (80% to 200%) from a fixed 340×80 base geometry with uniform whole-surface scaling.
  - Multi-monitor screen edge clamping on Windows with persistent window coordinates.
  - Overlay right-click context menu: Refresh Tracked Account, Open Full Dashboard, Toggle Theme, and Hide Overlay.
  - Provider-specific branding logos and tier badges for Google Antigravity, OpenAI Codex, and Claude Code.
- **Authentication Resilience & Polling Suspension**:
  - Automatic error detection and polling suspension for unauthenticated or expired accounts (`useAccountPollSuspension`) to eliminate quota request spam on 401/403 errors.
  - Visual error banners on affected account cards with a direct Reauthenticate action.

### Changed

- **Claude Idle Polling Reliability**: visible Claude profiles no longer stop usage refresh merely because they are untracked, inactive/non-processing, or process-suspended. Those profiles use the configured Other idle accounts poll rate, while active/tracked profiles retain their faster applicable cadence. Hiding the Claude platform remains the hard stop; suspended cards still block target-only manual refresh.
- **Last Used Accuracy**: applying Antigravity or Codex now immediately persists and renders the account's Last used timestamp. Startup and every idle-account polling cycle also reconcile the current local Antigravity/Codex session and update the matching saved account when present.
- **Settings Modal Geometry**: Settings now keeps a stable height across tabs, scrolls content internally, and starts below the 38px app title bar so window/titlebar controls remain visible and interactive.
- **Backup Import Validation**: wrong import passphrases now remain in the passphrase dialog as a red inline error below the input, clearing on edit, instead of producing an error toast.
- **Claude Card Alignment**: Claude account tier badges are vertically centered within their card action row.
- Replaced the tray-attached dashboard panel with a standalone desktop window; closing hides to tray and the tray menu reopens QuotaShift without tray-edge positioning.
- Removed legacy CSS panel scaling in favor of native WebView zoom.
- Renamed the overlay `Black & White` theme to `Mono`; legacy persisted `black-white` preferences migrate automatically to the canonical `mono` value.
- Overlay sizing is provider-independent and follows measured content, expanding when necessary to prevent clipping while avoiding redundant native resize calls.
- Updated shared refresh artwork across header and card controls to use the approved dual-arrow SVG design.
- Replaced Data import and export action buttons with approved SVG icons.
- Updated header logo to theme-aware 512px assets (`quota-shift-logo-512.png` and `quota-shift-logo-dark-512.png`) that visually fill the titlebar frame.
- Release download priority is standardized to Windows → macOS → Linux.
- Bumped application version to 1.1.0 across `package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and `src-tauri/tauri.conf.json`.

### Fixed

- Fixed `SyntaxError: The requested module does not provide an export named 'resolveTrackedProviderTab'`.
- Fixed monitored Antigravity account and local session usage polling intervals and refresh button triggering.
- Codex tracked tray quota stays synchronized after startup and subsequent usage refreshes.
- Newly added Codex accounts persist their detected subscription tier, and multi-workspace browser login refreshes every created workspace.
- Claude shows `Resets tomorrow at ...` for next-local-calendar-day resets and reopens directly to the Claude tab when Claude is tracked.
- Track Current Account accepts raw Codex `auth.json` text returned by the backend and publishes the complete monitored-account usage payload.
- Tracked Codex tray usage is preserved when Antigravity polling is unavailable.
- Borderless resize handles no longer compete with titlebar dragging; tracked-account UI state stays synchronized; legacy Codex tracking fallback remains available; failed overlay resizes can retry.
- Prevented unauthenticated Claude profiles from triggering infinite polling loops on quota error responses.
- Claude Code platform visibility now acts as a hard feature gate: hiding Claude stops automatic usage polling, usage-event handling, guardrail evaluation, statusline setup, manual/overlay refresh work, and backend auto-resume until Claude is shown again.
- While Claude is enabled, usage polling skips suspended profiles, probes only active/processing profiles plus the explicitly tracked profile, immediately queues a fresh probe after a complete auto-resume, and uses the Claude guardrail poll rate while guardrails are enabled or the global tracked-account rate otherwise.
- Fixed overlay window coordinate drifts when dragging near multi-monitor boundary edges.

## [1.0.6] - 2026-09-15

### Added

- **Keyboard Shortcut Toggles**: Added enable/disable switch buttons for each global shortcut binding in Settings, unregistering disabled shortcuts from global listeners and dimming inactive bindings.
- **Collapsed Guardrail Summary**: When the Claude guardrails section is collapsed, the summary line dynamically reflects the active poll rate and configured stop thresholds for 5-hour and weekly limits.

### Changed

- **Guardrail Badge Outline & Padding**: Matched Claude overlay guardrail badge border-radius (`4px`) and padding (`0 2px`) to the account tier badge design.
- Claude guardrails are controlled directly by the independent 5-hour and weekly switches; enabling either activates the dedicated guardrail poll rate, while values remain editable when a switch is off.
- Tracked Claude overlays use the Claude logo avatar and percentage-only outline badges for enabled 5-hour/weekly stop thresholds, with hover explanations.
- Release downloads are ordered Windows → macOS → Linux.

## [1.0.5] - 2026-09-15

### Added

- Claude guardrails with independent 5-hour and weekly stop thresholds, per-window switches, and a master enable/disable control.
- Configurable guardrail polling with a 20-second default; while tracked and enabled, Claude uses its dedicated poll rate, otherwise tracking follows the global tracked-account rate.
- Safe auto-stop for Claude Desktop and CLI; IDE integrations recycle only the Claude extension backend without closing the IDE.

## [1.0.4] - 2026-09-14

### Added

- Configurable global shortcuts for toggling the desktop overlay and refreshing usage.
- macOS release builds and packaged release artifacts.
- Backup and restore support for Codex pools alongside Antigravity and Codex accounts.

### Changed

- Improved local Antigravity session synchronization, quota refresh behavior, HTTP fallback handling, pointer-based card reordering, and update/backup UX.
- Bumped application version to 1.0.4 across `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`.

### Fixed

- Prevented refreshed local Antigravity credentials from being overwritten by stale same-session disk state.
- Prevented Linux and macOS portable release artifacts from colliding by using platform-specific file names.
- Guarded model-logo rendering against missing model names to avoid `toLowerCase` crashes.
- Restored Codex pool state immediately after backup import.

## [1.0.3] - 2026-09-12

### Added

- **Settings Version Link**:
  - Shows the current app version in the Settings header using secondary text styling.
  - Clicking the version opens the repository `CHANGELOG.md` on GitHub.

### Changed

- **Automatic Browser Account Names**:
  - Removed the manual account alias field from Codex and Antigravity browser login.
  - Browser-added accounts now prefer the authenticated profile display name, fall back to the email local-part before `@`, and preserve an existing account label when reconnecting.
  - Codex keeps the workspace name as a suffix when one login returns multiple workspaces.
- **GitHub Actions Runtime Migration**:
  - Migrated workflows to Node.js 24-compatible action majors (`actions/checkout@v7`, `actions/setup-node@v7`, `pnpm/action-setup@v6`, `actions/upload-artifact@v7`, `actions/download-artifact@v8`, `softprops/action-gh-release@v3`).
- Bumped application version to 1.0.3 across `package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and `src-tauri/tauri.conf.json`.

### Fixed

- **Codex Plus Overlay Tier**:
  - Preserved the actual Codex plan when publishing overlay data so ChatGPT Plus is no longer collapsed to `FREE`.
  - Added explicit `PLUS` rendering in the overlay tier badge.

## [1.0.2] - 2026-09-11

### Added

- **Account Search Filtering**:
  - Real-time search bar in the header filters account cards across both Antigravity and Codex tabs simultaneously as the user types.
  - Search is wired as a controlled component from `App.tsx` through `Header` down to each tab, with backward-compatible uncontrolled fallback.
- **Export Success Dialog**:
  - After a successful backup export, a dialog confirms the operation and shows the exported file path.
  - "Open in Explorer" button reveals the file in the OS file manager on all platforms (Windows: `explorer /select,<path>`; macOS: `open -R <file>`; Linux: `xdg-open <dir>`).
- **Import Panel Auto-Open**:
  - Selecting an import file via the OS file picker immediately shows the main dashboard panel and opens the passphrase input modal, eliminating the need to manually re-open the panel.
  - Panel is also restored when the user cancels the file picker (no layout disruption).
- **Avatar URL Refresh Detection**:
  - When polling account quotas, if the remote profile picture URL differs from the locally cached value, the UI automatically applies the updated avatar image.
- **Poll Rate Persistence**:
  - Configured tracked and idle poll intervals are saved to `localStorage` and restored on next app launch.
  - Default values: tracked = 30 s, idle = 10 min.
- **Compact Mode Layout**:
  - New `compact-mode.css` providing full compact layout styles for the panel.
  - ChatGPT Codex account section anchored to the right side in compact mode.
- **Settings Modal**:
  - New `SettingsModal` component with dedicated `settings-modal.css` styling.
- **Overlay Tooltip**:
  - New `OverlayTooltipApp` component and `overlay-tooltip.ts` utility for richer hover information in the desktop overlay.
- **Codex Process Killer**:
  - Backend utility (`process.rs`) detects and terminates Codex CLI, ChatGPT desktop app, and Codex IDE extension processes, surfaced as a Tauri command.
- **Cross-Platform File Manager Command**:
  - New `open_path_in_file_manager` Tauri command backed by `system/explorer.rs`; reused internally by `open_logs_folder`.
- **Track Current Account Icon Centering**:
  - Icon-only "Track Current" button now correctly centers its SVG icon at 20 × 20 px when no label text is present.
- **`CustomDialog` Cancel Label Customisation**:
  - Optional `cancelText` prop (default `"Cancel"`) lets callers display `"Close"` for non-destructive dismiss actions.

### Changed

- **Global Thin Scrollbar**:
  - Applied `scrollbar-width: thin` at `:root` level in `base.css` so all scrollable regions share a consistent narrow track (previously each panel styled scrollbars independently).
- **CI Node Version**:
  - Bumped `actions/setup-node` to `@v6` with Node 24 across all workflows.
- Bumped application version to 1.0.2 across `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`.

### Fixed

- **Search Input Interaction**:
  - Fixed the header search box being unclickable and unable to receive keyboard input caused by a global `user-select: none` rule overriding the input element. Added explicit `user-select: text; -webkit-user-select: text; cursor: text` to `.header-search-input`.
- **Security — Credential File Exclusion**:
  - Added `recovered-*.json` and `exported-*.json` glob patterns to `.gitignore` to prevent accidental commits of local account recovery or passphrase-encrypted export files that may contain real OAuth tokens.

## [1.0.1] - 2026-09-10

### Added

- **Confirmation Dialog for Account Deletion**:
  - Modal confirmation prompt before removing Antigravity or Codex accounts to prevent accidental deletions.
  - Displays both target account name/label and email address with clean left-aligned text.
  - Dedicated red accent danger button (`Delete`) using `.dialog-btn--danger`.
- **Codebase Modularization & LOC Verification**:
  - Decomposed monolithic styles and components into modular units (`styles/base.css`, `panel.css`, `antigravity.css`, `codex-cards.css`, `codex-pools.css`, `codex-router.css`, `modals.css`, `overlay.css`, `claude.css`).
  - Added automated LOC limit verification script `scripts/check-loc.mjs` (.tsx <= 350, .ts <= 300, .rs <= 300, .css <= 600) with Prettier format checks.
  - Enforced 85% code coverage verification gate (`scripts/check-coverage.mjs`).

### Changed

- **Settings Menu Toggles**:
  - Replaced dot status indicators for Keep-Alive, Persistent AG Monitor, and Desktop Overlay with `codex-pool-switch` switch buttons.
  - Widened settings gear dropdown menu width by 2rem (`calc(175px + 2rem)`).
- **Quota Refresh UX Alignment**:
  - Standardized Antigravity card quota refresh button to match Codex (`codex-card-refresh-btn` with 11×11 circular refresh SVG, hover accent dim background, and spinning animation).
  - Updated Codex rescan models button icon.
  - Replaced account card separator with clean dash SVG icon.
- Bumped application version to 1.0.1 across `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`.

### Fixed

- Handled undefined or uncaptured local session quotas safely in `AntigravityQuotaRows` and `AntigravityTab` to prevent blank UI states.
- Synced dashboard monitored pulse icon strictly with the active desktop overlay tracked provider and account ID.
- Made desktop overlay logos, avatars, and icons non-draggable to eliminate ghost drag selection artifacts.
- Resolved all Rust compiler warnings and clippy lints across the backend.

## [1.0.0] - 2026-09-10

### Added

- **Desktop Overlay & Liquid Glass HUD**:
  - Floating translucent desktop overlay with acrylic saturation, specular highlight, and no outer box-shadow.
  - Multi-monitor screen clamping hook with edge awareness on Windows.
  - Dynamic overlay sizing adapting automatically to account platform (Codex ~70% width, Antigravity full width).
  - Overlay right-click context menu: refresh tracked account, open full dashboard, and toggle overlay visibility.
  - Double-click detection with dedicated time and distance thresholds for dragging and docking.
  - Persistent tracking: restores monitored account and provider across restarts without blanking.
  - Standalone Claude statusline monitoring bridge and desktop overlay integration with "Track Claude" button.
- **Codex Pool Router & Model Discovery**:
  - Local loopback pool router with dynamic port binding (`127.0.0.1:0`) and per-listener secret generation (32 random bytes from `OsRng`).
  - Model catalog auto-discovery and account capability discovery with conservative shared model coverage.
  - Model pools manager supporting custom routing pools, account assignment, and failover strategies.
  - Automated Codex `config.toml` provider configuration sync with byte-exact restore on exit or tray quit and crash recovery on startup.
- **Account & Quota Experience Improvements**:
  - Independent keep-alive loops maintaining session freshness across all registered Antigravity and Codex accounts.
  - Real-time tier summaries and badge counts on Codex and Antigravity tabs.
  - Precise quota reset formatting with absolute timestamps (`Resets at: HH:MM`, `Tomorrow at HH:MM`, and calendar dates).
  - Exact Antigravity language server quota capture using isolated worker profiles without disrupting the active IDE session.
- **Security Hardening**:
  - OS-backed secure credential storage using `keyring` (Windows Credential Manager, macOS Keychain, Linux Secret Service) with AES-256-GCM encryption.
  - Fail-closed storage adapter facade intercepting sensitive `localStorage` keys into in-memory cache with serialized backend writes.
  - Safe update flow: replaced unsigned installer execution and asset downloading with direct manual download link to the official GitHub releases page.
  - Process argument hardening: removed credentials from `sys.argv` across all Python helper scripts in favor of piped JSON `sys.stdin`.
  - Owner-only Unix permissions (`0600` files, `0700` directories), symlink rejection (`O_NOFOLLOW`), and exclusive file creation (`O_EXCL`).

### Changed

- Bumped application version to 1.0.0 across `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`.
- Upgraded dependencies: `tauri` to 2.11.5, `vite` to 8.2.2, `serde` to 1.0.229, `react` to 19.2.8, `toml_edit` to 0.25.12, `crossbeam-epoch` to 0.9.20, `anyhow` to 1.0.103, `event-listener` to 5.4.2, `plist` to 1.10.1.
- Modernized CI workflows with manual desktop build triggers and matrix tests across Windows and Ubuntu runners.

### Fixed

- Hoisted account loader functions to module scope to eliminate temporal dead zone (TDZ) ReferenceErrors during startup.
- Prevented unauthorized proxy access with constant-time bearer token validation and strict loopback host/origin checks.
- Addressed development dependency advisories (Browserslist >= 4.28.7, baseline-browser-mapping >= 2.11.0).

## [0.0.11] - 2026-07-22

### Added

- Local language server integration for exact Antigravity quota polling using isolated background worker profiles.
- Added "Local Antigravity Session" card pinned above the monitored account list with one-click session capture.
- Pointer-based drag-and-drop account card reordering with midpoint calculation and four-pixel movement threshold.
- Contract test suites covering local session capture, worker lifecycle, and pointer reordering.

### Changed

- Bumped application version to 0.0.11 across `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`.

## [0.0.10] - 2026-07-21

### Added

- Drag-to-reorder account cards on both Antigravity and ChatGPT Codex tabs. Each card has a grab handle; dropping a card on another card inserts it before the target. Tab-specific order is persisted to `localStorage` and restored on startup.

### Changed

- Bumped application version to 0.0.10 across `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`.

## [0.0.9] - 2026-07-20

### Added

- New `ci.yml` GitHub Actions workflow: on every push/PR to `main`, builds the frontend (`pnpm build`), runs Rust tests (Linux only), and runs `cargo check` on both Windows and Linux. Uses pnpm and `actions/setup-node@v4` with Node 24.
- Release (`publish.yml`) now runs `pnpm build` and `cargo test` (Linux) plus `cargo check` (both OS) before building the desktop bundle, so broken builds fail fast before the release artifact stage.

### Fixed

- Upgraded GitHub Actions from Node 20 to Node 24 (`actions/setup-node@v4`). Node 20 is being deprecated on GitHub Actions runners and is incompatible with `pnpm@11.9.0` (which requires Node >= 22.13 due to the `node:sqlite` built-in module used by pnpm's store). Without the bump, every workflow failed at `actions/setup-node` with `ERR_UNKNOWN_BUILTIN_MODULE: node:sqlite` while computing the pnpm cache path.

## [0.0.8] - 2026-06-28

### Added

- Active badge now shows the account that is actually applied/running in the IDE, not just the tracked/monitored card. Separate `appliedId` prop tracks the true active session.
- Plan detection now maps `advanced-tier` / `advanced` / `google_ai_pro` / `google-ai-pro` / `ai-pro` to "Google AI Pro" and `ultra-tier` / `ultra` / `google_ai_ultra` / `google-ai-ultra` / `ai-ultra` to "Google AI Ultra" in both Rust parser and frontend resolver.
- Auto-detect OAuth client credentials from the user's installed Antigravity IDE (`main.js`) at runtime, with fallback to gcloud ADC and compile-time defaults.
- OAuth credentials extracted to `secrets.rs` with compile-time env var overrides (`QUOTASHIFT_*`).
- Loading spinner moved to the left of the Apply button in account card headers.
- Per-account usage cache with 5-minute TTL; "Best" button on Codex and Antigravity tabs switches to the account with the most remaining quota across visible windows.
- Recommend `vadimcn.vscode-lldb` in `.vscode/extensions.json` for in-IDE Rust debugging.

### Fixed

- Apply Antigravity account now refreshes the access token before writing the session, preventing 401 errors from expired tokens.
- Preserved existing `lastPlan` and `lastBalance` on card when quota fetch returns no plan/credits data (e.g. from language server fallback), instead of overwriting with defaults.
- Removed "Live - just now" timestamp and "Fetching live quota..." / "Fetching usage..." text from account cards.
- Fetch ChatGPT (Codex) OAuth `client_id` at runtime from the `openai/codex` GitHub raw source, cache to `~/.quotashift/codex_client_id.txt`; replaces the compile-time env var that previously shipped empty and broke browser login with "Authentication Error / empty_string".
- Fetch Antigravity consumer Google OAuth `client_id` + `client_secret` at runtime from the `skainguyen1412/antigravity-usage` GitHub raw source, cache to `~/.quotashift/ag_client_id.txt` + `ag_client_secret.txt`; replaces compile-time defaults that were not reaching the OAuth flow, causing browser login to fail with "Missing required parameter: client_id" (Error 400: invalid_request).
- Antigravity cloud `retrieveUserQuota` buckets with no `window` field now apply their percentage to both 5h and weekly pools instead of defaulting the missing window to `"5h"` (which left the weekly column stuck at 100%).
- Antigravity browser login no longer overwrites the IDE's current session; the `write_antigravity_session` call is removed from the browser login path. Users must explicitly click "Apply" on an account card to switch the IDE session.
- Codex Plus (and above) accounts now display only the weekly limit column — OpenAI removed the monthly cap for these tiers. Falls back to `weekly_window` field when `secondary_window` is absent.

## [0.0.7] - 2026-06-25

### Added

- Added "Unsaved Active IDE Session" banner at the top of the Antigravity tab when the running IDE session uses an unsaved account, with a one-click Capture button.

### Fixed

- Fixed backend session token decoding to successfully resolve access and refresh tokens from protobuf format regardless of base64 prefixes.
- Automatically aligned and cleared the active account badge if the user switches to an unsaved account in the IDE.

## [0.0.6] - 2026-06-25

### Fixed

- Handled background terminal command execution silently on Windows (no flashing console windows).
- Fixed double quotes being added to the installation directory in the NSIS installer.
- Added auto-recovery of active Codex session from `~/.codex/auth.json` on token expiry/401 errors.
- Synchronized refreshed Codex session tokens back to `~/.codex/auth.json` to keep the active CLI/extension session logged in.

## [0.0.4] - 2026-06-24

### Fixed

- Removed enclosing quotes from `InstallLocation` registry key.
- Configured passive installer flags (`/UPDATE`, `/P`, `/R`) in update process to automate update installation and application restart.

## [0.0.2] - 2026-06-24

### Fixed

- Resolved account switching issue in Codex and Antigravity by introducing direct credentials and session state injection.
- Handled session capture/import by linking quota tracking to account emails instead of raw session IDs, preventing overwrites.
- Added password phrase handling for improved security when importing/ exporting backup data sessions.
- Prevented duplicate account cards in the UI when importing a session for an existing account.

## [0.0.1] - 2026-04-20

### Added

- Manage Antigravity and Codex accounts in a single interface.
- Real-time monitoring of 5-Hour and Weekly limits for both Antigravity and Codex.
- System tray tooltip displaying active model and quota limits.
- Floating overlay dashboard with active model details and remaining credits.
- Custom polling intervals, light/dark themes, and update notifications.
- Auto-centering of monitored model and interdependent limit updates.
- Support for multiple accounts and quick swapping between them.
