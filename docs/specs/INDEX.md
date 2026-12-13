# QuotaShift Specifications Index

Machine-indexed and human-navigable specification suite for **QuotaShift v1.3.10**. The **2026-12-13** scoped update covers Antigravity 2.40+ Unified Login dual-slot keyring switching (`gemini:antigravity-unified` + `~/.gemini/antigravity-unified-session` marker alongside legacy `gemini:antigravity` and `state.vscdb`), `id_token_email` capture fallback, `language_server` binary OAuth credential discovery, `flexible-api` unified refresh handling, and desktop/showcase version alignment. Automated checks do not replace native window and process smoke tests. YAML frontmatter (`schema_version: 1`) retains the source fingerprints from each specification’s recorded verification baseline (recomputed for specs `01`–`03`).

Start with [README](README.md) for a brief introduction, then navigate by domain below.

## Specifications

| # | Spec | ID | Kind | Status | Scope Summary |
| --- | --- | --- | --- | --- | --- |
| 01 | [System Overview](01-system-overview.md) | `architecture.system-overview` | architecture | verified | Dual-plane Tauri/React architecture, entrypoints, local token analytics IPC, scripts, showcase site, and invariants |
| 02 | [Security and Credentials](02-security-and-credentials.md) | `architecture.security-credentials` | architecture | verified | `QSF1` encrypted vaults, OS keyring secrets, OAuth PKCE/scope audit, CLI stdin safety, backup & Auto Backup crypto |
| 03 | [Provider Monitoring and Switching](03-provider-monitoring-and-switching.md) | `feature.provider-monitoring-switching` | feature | verified | Antigravity offered-model quota membership, cache precedence, verified `invalid_grant` handling, retryable polling, `PRO+`, `ENTERPRISE`, and image quota, Claude-only Antigravity pool branding, manual refresh, Codex workspace separation and restart ownership, Claude monitoring, local token collectors, native capture |
| 04 | [Desktop Shell and Overlay](04-desktop-shell-and-overlay.md) | `architecture.desktop-shell-overlay` | architecture | verified | Dashboard shell, tray (`QuotaShift // the-long-ride`), lazy overlays, serialized Win32 taskbar/window transitions, monitored-card hydration, quota refresh feedback, persistent local token usage modal, shared import dialog, tier badges & tooltips |
| 05 | [Claude Guardrails and Process Lifecycle](05-claude-guardrails-and-process-lifecycle.md) | `workflow.claude-guardrails-lifecycle` | workflow | verified | Multi-profile Claude discovery, `claude -p /usage` probes, legacy `statusLine` bridge cleanup, reset-credit 429 backoff/LevelDB fallback, suspend/resume |
| 06 | [Settings and Configuration](06-settings-and-configuration.md) | `interface.settings-configuration` | interface | verified | Six-tab Settings modal, Data import and Auto Backup controls, storage keys/defaults, poll rates, global & in-app shortcuts |
| 07 | [Backup and Recovery](07-backup-and-recovery.md) | `workflow.backup-recovery` | workflow | verified | Encrypted Full Backup v3, Credentials Backup v1, shared import picker/drop zone, scheduled Auto Backup, 54-key allowlist, freshness merge rules, pool parity |
| 08 | [Codex Account Sync, SIWC, and Model Pool Routing](08-codex-routing-and-pools.md) | `feature.codex-routing-pools` | feature | verified | Codex sync/keep-alive, multi-workspace isolation, native SIWC registration, Model Pools V2 gateway, Anthropic `/v1/messages`, 90d telemetry |
| 09 | [AI Agent API and CLI Failover](09-agent-api-and-cli-failover.md) | `feature.agent-api-cli-failover` | feature | verified | Opt-in loopback Agent API, managed agent skills, CLI failover idle probing, disambiguation, resume verification |

## Quick lookup by task

- **Local token usage collectors, accounting, and source limits**: [03 — Provider Monitoring and Switching](03-provider-monitoring-and-switching.md) · [04 — Desktop Shell and Overlay](04-desktop-shell-and-overlay.md)
- **App startup, IPC registration, logs, scripts**: [01 — System Overview](01-system-overview.md)
- **Vault encryption, keyring, OAuth scope audit, Dependency advisories**: [02 — Security and Credentials](02-security-and-credentials.md)
- **Antigravity exact workers, Image Generation quota, Argon pools, restart/apply recovery, native capture**: [03 — Provider Monitoring and Switching](03-provider-monitoring-and-switching.md)
- **Tray, Windows taskbar strip, monitored-card recovery, overlay scaling/clamping, shortcuts HUD**: [04 — Desktop Shell and Overlay](04-desktop-shell-and-overlay.md)
- **Claude profile discovery, profile terminal sign-in, `cedar_ember` / Desktop LevelDB resets, suspension/resume**: [05 — Claude Guardrails and Process Lifecycle](05-claude-guardrails-and-process-lifecycle.md)
- **Preference storage keys, default values, keybindings, usage color tones**: [06 — Settings and Configuration](06-settings-and-configuration.md)
- **Backup export/import, passphrase crypto, merge compatibility**: [07 — Backup and Recovery](07-backup-and-recovery.md)
- **Codex Model Pools V2, SIWC auth, `/v1/responses` & `/v1/messages` router, telemetry**: [08 — Codex Account Sync, SIWC, and Model Pool Routing](08-codex-routing-and-pools.md)
- **Local AI Agent API (`/v1/accounts`, `/v1/pools`, `/v1/rotation`), CLI rotation pools & idle probing**: [09 — AI Agent API and CLI Failover](09-agent-api-and-cli-failover.md)
