# Local token usage and Codex restart isolation

## Goals
Add a Token Usage button between Settings and Background Services. Present retained, recorded local usage across detected Antigravity, ChatGPT Codex, Claude Code and OpenCode sources. Provide agent/model/effort/cache-hit filters, date ranges, calendar aggregation, peak usage, and a bounded, navigable chart.

## Approach
Use read-only native adapters and hourly aggregation rather than remote quota APIs or exporting conversations to a third-party process. No new network services or credential access. A dependency-free chart avoids a larger web bundle; a dedicated chart library is an alternative if richer visualization is needed later.

Use the existing Codex process inventory and CLI restoration logic with explicit ownership checks. An app-server owned by the desktop or IDE is not an independent terminal CLI. Keep the existing apply ordering: stop selected processes, write through the existing auth command, relaunch the desktop only if it was open, and restore only independent captured CLI sessions. If both are independently open, restart both; if neither is open, start neither.

## Loading and interaction

First-load collection renders a theme-aware, reduced-motion skeleton. All filters reuse CommonDropdown with modal-aware portal placement. The v1.3.12 header uses a labeled UTC/Local segmented control instead of the original globe/clock toggle; Info, confirmed Full rescan, Refresh, and Close remain SVG actions. The chart shows one compact visible-window range; full timestamps with the active zone are available in its tooltip. First import prioritizes recently modified files and sends a provisional report before reading older history. Later launches and Refresh load the prior usage-only JSON snapshot and compare per-source file size/modification metadata (including SQLite WAL); unchanged files are not parsed, changed files replace their contribution. Hash source identities and deduplicate Codex session/Claude message IDs. No raw transcript data is stored. A confirmed full rebuild ignores checkpoints, keeps previous results until successful replacement, and warns that deleted source history can be lost. In-flight requests are shared; modal reopen does not rescan. The chart uses a stable scale across zoom and horizontal scrolling, only renders viewport columns, and anchors historical scroll by timestamp. The four SVG-only chart controls with accessible labels and tooltips zoom in/out or jump to the oldest/latest bucket. Peak week shows the start and end of its interval. Column selection opens an independent filtered breakdown. Calendar day/week/month/year grouping and peak ranges use the selected UTC or local zone; source-hour intervals remain indivisible. Source limitations and accounting notes live in the Info dialog. No periodic watcher or agent hooks are introduced.

## Accounting and privacy
Hourly UTC buckets carry agent, model, effort, cache status, inclusive input/output, cached read and cache-write counts. Cached input is a subset of inclusive input; reasoning is a subset of inclusive output. Never add either twice. Unknown fields remain unknown rather than guessed. Only aggregates and source status cross the Tauri bridge. No prompts, responses, credentials, paths or account identifiers are returned. All time means imported local history, not lifetime account-wide usage.

## Source scope and known limitations
- Codex: session and archived rollout JSONL, cumulative counter deltas; copied history in forked rollouts can still cause overcounting. Unknown models/effort are not inferred.
- Claude Code: JSONL project transcripts, including subagents; repeated assistant message IDs are deduplicated. Default and CLAUDE_CONFIG_DIR roots are considered.
- Antigravity: CLI and IDE brain transcript.jsonl files with native counters only; no estimates for absent counters or database-only history.
- OpenCode: legacy JSON message storage, or existing SQLite message table via the optional local sqlite3 executable in read-only mode. No SQLite installation or DB migration is performed. A missing reader or unsupported schema produces a source warning.
- History formats and available fields vary by installed version. No claim of complete account-wide usage or accurate attribution of unknown metadata.
- Full application verification and real OS process/agent fixtures are required before marking the PR ready for review.

## Encrypted import and monitored display follow-ups

Both Settings > Data import actions use one native-dialog file drop zone. A hidden HTML file input opens the OS picker; both paths use the same single-file, extension, nonempty-file and encrypted envelope checks. Continue hands off unchanged ciphertext to the existing passphrase flow. Cancel and Escape return to Settings. The main webview permits HTML drops and prevents outside file drops from navigating it. Backup schemas and filesystem permissions are unchanged.

Monitored display is independent of token history. The native host retains the latest display payload in memory, including explicit clears, and the two secondary displays register their live listener before hydrating from that snapshot. In-flight snapshots cannot overwrite newer live data. The ordered tracked list determines card identity, with exact-match cached data/loading placeholders while accounts hydrate. Native display transitions share an async lock; the legacy visibility command delegates to it and duplicate startup overlay creation is removed. Window-creation failures are logged. These changes do not alter credentials or polling policies.

## Verification
Unit tests for parser accounting, deduplication, UTC aggregation and restart ownership. Run repository formatting, LOC, frontend tests, UI/site builds, Rust check/tests and Windows/macOS/Linux process scenarios before merge. Confirm desktop-only, CLI-only, both, neither, IDE-owned and unattached app-server cases. Confirm no account or session files change from viewing usage. Also test cache persistence across app restarts, confirmed/cancelled full rescans, both import paths and cancellation, and rapid Card/Circle/Taskbar changes, cold startup hydration, and untracking the last account. Regression tests cover late subscription, live-vs-snapshot ordering, explicit clear, cleanup, and tracked identity isolation. Full CI and native desktop validation remain incomplete.
