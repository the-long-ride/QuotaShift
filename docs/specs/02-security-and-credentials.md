---
schema_version: 1
id: architecture.security-credentials
title: "Security and Credentials"
kind: architecture
status: verified
summary: "QSF1 AES-256-GCM encrypted vaults, OS keyring secrets, OAuth PKCE & scope auditing, CLI/SQLite stdin hygiene, backup cryptography, and Cargo security mitigations."
tags: ["security", "credentials", "keyring", "oauth", "crypto"]
source_paths: ["src-tauri/src/auth/credential_store.rs", "src-tauri/src/auth/credential_store/consumer.rs", "src-tauri/src/auth/credential_store/install.rs", "src-tauri/src/auth/mod.rs", "src-tauri/src/auth/oauth.rs", "src-tauri/src/auth/oauth/codex.rs", "src-tauri/src/auth/oauth/codex_client_id.rs", "src-tauri/src/auth/oauth/codex_profile.rs", "src-tauri/src/auth/oauth/codex_resets.rs", "src-tauri/src/auth/oauth/codex_resets_policy.rs", "src-tauri/src/auth/oauth/codex_resets_test.rs", "src-tauri/src/auth/oauth/utils.rs", "src-tauri/src/auth/secrets.rs", "src-tauri/src/local_usage/mod.rs", "src-tauri/src/local_usage/parsers.rs", "src-tauri/src/local_usage/sources.rs", "src-tauri/src/local_usage/store.rs", "src-tauri/src/storage/mod.rs", "src-tauri/src/storage/secure_storage.rs", "src-tauri/src/storage/secure_storage/claude_gateway.rs", "src-tauri/src/storage/secure_storage/ops.rs", "src-tauri/src/storage/secure_storage/siwc_native.rs", "src-tauri/src/storage/secure_storage/tests.rs", "src-tauri/src/system/cli_restore/command.rs", "src-tauri/src/system/cli_restore/continuation.rs", "src-tauri/src/system/cli_restore/conversation.rs", "src-tauri/src/system/cli_restore/inject_windows.rs", "src-tauri/src/system/cli_restore/mod.rs", "src-tauri/src/system/cli_restore/outcome.rs", "src-tauri/src/system/cli_restore/respawn.rs", "src-tauri/src/system/cli_restore/restore.rs", "src-tauri/src/system/cli_restore/snapshot.rs", "src-tauri/src/system/cli_restore/tests/command_tests.rs", "src-tauri/src/system/cli_restore/tests/conversation_tests.rs", "src-tauri/src/system/cli_restore/tests/outcome_tests.rs", "src-tauri/src/system/cli_restore/tests/snapshot_tests.rs", "src-tauri/src/system/http_client.rs", "src-tauri/src/system/keep_alive.rs", "src-tauri/src/system/keep_alive/codex.rs", "src-tauri/src/system/keep_alive/tests.rs", "src-tauri/src/system/retry_after.rs", "src-tauri/src/system/session.rs", "src-tauri/src/system/session/executable.rs", "src-tauri/src/system/session/restart.rs", "src-tauri/src/system/session/store.rs", "src-tauri/src/system/session/store/capture.rs", "src-tauri/src/system/session/store/paths.rs", "src-tauri/src/system/session/store/source.rs", "src-tauri/src/system/session/store/unified.rs", "src-tauri/src/system/session/store/unified_tests.rs", "src-tauri/src/system/session/store/unix_keyring.rs", "src-tauri/src/system/session/switch_message.rs", "src-tauri/src/system/session/tests.rs", "src-tauri/src/system/session/unix.rs", "src/hooks/accounts/useAccountCardGridColumns.ts", "src/hooks/accounts/useAccountRename.ts", "src/hooks/accounts/usePointerCardReorder.ts", "src/utils/account/account-avatar.ts", "src/utils/account/account-last-used.ts", "src/utils/account/account-order.ts", "src/utils/account/account-search.ts", "src/utils/account/account-selection.ts", "src/utils/account/capture/account-auth-error.ts", "src/utils/account/capture/account-card-columns.ts", "src/utils/account/capture/account-poll-suspension.ts", "src/utils/account/capture/account-sort.ts", "src/utils/account/capture/account-usage-score.ts", "src/utils/account/capture/capture-completion.ts", "src/utils/account/capture/capture-label.ts", "src/utils/account/current-account.ts", "src/utils/account/current-session-last-used.ts", "src/utils/account/index.ts", "src/utils/account/pointer-reorder.ts", "src/utils/auth/auth.ts", "src/utils/auth/crypto.ts", "src/utils/auth/index.ts", "src/utils/auth/secure-storage-migration.ts", "src/utils/auth/secure-storage-types.ts", "src/utils/auth/secure-storage.ts", "src/utils/common/backup/import-file.ts"]
related_specs: ["architecture.system-overview", "feature.provider-monitoring-switching", "workflow.claude-guardrails-lifecycle", "workflow.backup-recovery", "feature.codex-routing-pools", "feature.agent-api-cli-failover"]
last_doc_update_at: "2026-12-13T15:10:00Z"
last_verified_at: "2026-12-13T15:10:00Z"
last_verified_code_commit: 645609e988b2c1dbc1d9e85ebbad44cbc58ea5a9
last_source_change_commit: 29e7d6bd1d0b33febb471f73f98886527fd08af3
last_source_change_at: "2026-12-13T02:34:46+07:00"
source_fingerprint: "sha256:1ba7106a5c2f25ffbec1748222b0ae3c7b6589681d979d0aeb405d83c3a9d925"
---

# 02 — Security and Credentials

**Audience:** engineers & AI agents · **Updated for:** `1.3.10` · **Date:** 2026-12-13

## 1. QuotaShift secure account storage

Sensitive QuotaShift account state is not persisted as plaintext browser storage.

### Native encrypted store

- Rust implementation: `src-tauri/src/storage/secure_storage.rs` and `src-tauri/src/storage/secure_storage/ops.rs`.
- Encrypted file: `secure-storage-v1.bin` under the application data directory (`app.path().app_data_dir()`).
- Cipher: AES-256-GCM with a random 12-byte nonce (`OsRng`) per write and authenticated associated data (`QSF1` + format version `1`).
- Key: random 32-byte key stored only through the OS keyring service `com.the-long-ride.quotashift` (`secure-storage-key-v1`).
- File format begins with `QSF1` (`MAGIC`) and format version `1`.
- Existing ciphertext without its keyring key fails closed with an error; QuotaShift does not silently generate a replacement key and orphan the data.
- Writes are serialized by a process-wide mutex (`SECURE_STORAGE_LOCK`), use a uniquely named `create_new` temporary file (`.{file}.tmp-{pid}-{rand}`) with `0o700` directory and `0o600` file permissions on Unix, `sync_all`, and atomic rename.
- Native-only encrypted stores share the same `QSF1` AEAD format and OS keyring vault while remaining inaccessible to generic renderer IPC commands (`validate_requested_key` rejects `siwc-registration-*` and `claude-gateway-binding-*`):
  - `claude-gateway-v1.bin` (`src-tauri/src/storage/secure_storage/claude_gateway.rs`) stores `ClientBinding` secrets for Claude Code gateway `apiKeyHelper` invocations (`--claude-gateway-token <profile_id>`).
  - `siwc-credentials-v1.bin` (`src-tauri/src/storage/secure_storage/siwc_native.rs`) stores Sign-In-With-Codex (SIWC) registration sessions and index metadata.

### Renderer facade and migration

`SecureStorageAdapter` (`src/utils/auth/secure-storage.ts`, `secure-storage-types.ts`, `secure-storage-migration.ts`) maintains a synchronous in-memory view (`Object.defineProperty(window, "localStorage", ...)`) for application code while serializing native secure writes asynchronously:

- Sensitive writes/deletes are queued in order via `writeChain`.
- Failed writes roll the in-memory value back to the last successfully persisted value when the failed mutation's revision is still current.
- `flush()` surfaces queued persistence failures.
- Legacy plaintext values in native `localStorage` and `tauri-plugin-store` are deleted only after all secure writes succeed; migration failure leaves recoverable legacy copies intact and the adapter unhydrated.
- Sensitive keys include `antigravity-accounts-list`, `antigravity-codex-accounts`, `quotashift_local_antigravity_session_v1`, `quotashift_auto_backup_passphrase_v1` (allowlisted for `secure_storage_load`/`set`/`delete` and verified by `auto_backup_passphrase_round_trips_in_vault`), and compatible dynamic `antigravity-*-accounts` keys.
- `obfuscate`/`deobfuscate` in `src/utils/auth/auth.ts` is UTF-8-safe Base64 field encoding only; at-rest confidentiality depends on `secure-storage-v1.bin` and passphrase-encrypted backup envelopes.

## Router telemetry privacy

- Router telemetry persists numeric aggregates only: request counts, input/output/cached/reasoning token totals, cache-hit request counts, hourly buckets, and per-model breakdowns.
- Request and response bodies, prompts, tool arguments, and credentials are not stored in telemetry. The local telemetry file is application usage history, not a request log.

## Local token analytics privacy (v1.3.7)

The local usage scanner reads supported history roots without writing agent credentials, configuration, or session files. The OpenCode SQLite query is read-only and selects usage fields. QuotaShift's separate versioned local-data JSON cache stores token counters, models, effort, timestamps, hashed file/session/message identifiers and file metadata checkpoints; it does not save raw paths, prompts, responses, account identifiers or secrets. On Unix the replacement file is created with mode 0600. Only aggregated counts, labels, last scan time and source warnings cross the Tauri boundary. No agent hooks or remote telemetry are introduced.

Manual credential and full-backup imports now validate a single nonempty `.json`/`.enc` file and its outer encrypted envelope before passing unchanged ciphertext to the existing authenticated-decryption flow. Selection and Cancel do not restore accounts. No new filesystem permission, vault format, or cryptographic schema is introduced. See [07](07-backup-and-recovery.md).

## 2. Provider credential boundaries

### Antigravity

- OAuth/session credentials can be refreshed and applied because account switching is a supported QuotaShift feature. A structured Google HTTP 400 `invalid_grant`, or a required refresh after 401 with no usable refresh token, requires sign-in again. Temporary refresh failures keep polling eligible; legacy Antigravity pauses are reevaluated, and an older failed request cannot overwrite a newer successful refresh.
- **Browser Google OAuth (`src-tauri/src/auth/oauth.rs`, `oauth/utils.rs`)**:
  - Uses PKCE S256 and a random `state` token on a local loopback listener (`127.0.0.1:1456`, redirect URI `http://localhost:1456/auth/callback`), rejecting callbacks with missing/mismatched state.
  - Resolves Google OAuth client credentials (`src-tauri/src/auth/credential_store.rs`, `credential_store/consumer.rs`, `credential_store/install.rs`) in order: installed Antigravity IDE `main.js` (or streaming scan of the Antigravity 2.40+ `language_server` binary when `app/out/main.js` is absent), gcloud Application Default Credentials (`authorized_user`), runtime prefetch/disk cache (`~/.quotashift/ag_client_id.txt` and `ag_client_secret.txt`), or compile-time `QUOTASHIFT_AG_*` overrides (`src-tauri/src/auth/secrets.rs`).
  - **Live OAuth scope audit**: `exchange_antigravity_google_token` inspects the token response's `scope` string (falling back best-effort to `https://oauth2.googleapis.com/tokeninfo?access_token=...`), checks granted space- or comma-delimited scopes against `AG_GOOGLE_SCOPES` via `audit_granted_scopes`, and populates `missingScopes` and `scopeAuditPassed` via `apply_scope_audit`. When `scopeAuditPassed === false`, `AddAntigravityAccountModal` warns the user and recommends **Capture Local Session** for full Antigravity 2.0 permissions.
- **Local session capture & matching (`src-tauri/src/system/session/store.rs`, `store/capture.rs`, `store/source.rs`, `store/unified.rs`, `store/unix_keyring.rs`, `src/utils/account/current-account.ts`)**:
  - Capture reads Antigravity's dual-slot OS keyring (`gemini`/`antigravity-unified` when `~/.gemini/antigravity-unified-session` is active, and `gemini`/`antigravity`; Windows Credential Manager via `read_cred_mgr.py` using `id_token_email` fallback when `id_token` is absent) and each older IDE SQLite `state.vscdb` profile without modifying either source, selecting the authoritative session according to active CLI/IDE runtime detection.
  - Matching email, refresh token, or access token prevents saving a duplicate copy (`findAntigravityAccountMatch`); native capture tags accounts with `authSource: "native_capture"` and upgrades matching emails in-place while preserving `id`, label, saved account order, and `unified` session metadata.
- **Session switching & CLI restoration (`src-tauri/src/system/session.rs`, `restart.rs`, `unix.rs`, `store/{unified,unix_keyring}.rs`, `src-tauri/src/system/cli_restore/`)**:
  - SQLite (`write_vscdb.py`, `write_worker_vscdb.py`) and Windows Credential Manager (`write_cred_mgr.py`) helpers receive credential payloads solely through JSON stdin (`run_python_json_command`); credential values are never placed on subprocess command lines (`sys.argv`).
  - Account switching resolves usable OAuth tokens and unified vs. legacy target slot (`resolve_switch_credentials`), writes the active OS keyring slot (`gemini:antigravity-unified` or `gemini:antigravity`), removes the opposite slot's stale keyring entry, and creates or removes `~/.gemini/antigravity-unified-session` before restarting IDE/CLI processes. `delete_antigravity_session` clears both keyring slots, removes the unified session marker, and clears SQLite session keys.
  - Account switching refreshes the OAuth token (`do_refresh_antigravity_token`) before closing the IDE, excludes `*antigravity-workers*` from IDE/CLI targets, stops detected CLI sessions (`stop_antigravity_cli` with `-ErrorAction Stop` + re-check) before writing session credentials, verifies the target executable via `selected_ide_is_running` (`QS_RESTART_TARGET` on Windows; `unix_running_ide_executable` on Unix), and restores previously running IDE/CLI sessions (`cli_restore::restore`) if session writing fails.
  - Stopped `agy` and `codex` CLI sessions are restored using host-PID + start-time verification (`host_alive`), validated conversation IDs (`valid_id`: 8–64 ASCII alphanumeric/hyphen chars), shell-appropriate quoting, Windows ConPTY input (`inject_windows.rs`) or Unix `tmux` pane validation (`valid_tmux_pane`), or new tab/window respawn. Continuation handoff prompts (`cli_restore/continuation.rs`) are single-slot, one-shot, validated against control/NUL injection, expire after 90s, and are bound to `(CliKind, pid, started_at)`.
- **Multi-account keep-alive (`src-tauri/src/system/keep_alive.rs`, `src-tauri/src/antigravity/keep_alive/`)**: maintains registered Antigravity accounts via read-only quota/OAuth maintenance without generating model activity.
- **Shared HTTP pooling & rate-limit backoff (`src-tauri/src/system/http_client.rs`, `retry_after.rs`, `auth/oauth/codex_resets*.rs`)**: OAuth and keep-alive modules reuse `http_client::shared_client()` (30s total, 10s connect, 90s idle pool, max 8 idle/host, 60s TCP keepalive, with 10s–15s per-call overrides where appropriate) and `shared_streaming_client()` instead of per-call clients. Codex reset-credit probes cache token-free metadata in `~/.quotashift/codex-reset-cache.json` keyed by 8-byte SHA-256 `hash_account_key` (`jwt_account_key` / `distinct_codex_account_id`), mask error logs to that hash, and enforce `retry_after.rs` backoff (`300s` floor, `21_600s` cap, `15m→4h` ladder, `600s` `provider_circuit_until` breaker).
- Re-authentication flows display the target account header, highlight the account row, and retain the account's saved ID, order, label, and prior `refreshToken` if the new exchange omits one; `isAccountReauthenticationError` also surfaces `workspace mismatch` responses as re-auth / account mismatches (`src/utils/account/capture/account-auth-error.ts`).

### OpenAI Codex

- OAuth or API-key account material is stored through the secure account store; SIWC registrations are isolated in `siwc-credentials-v1.bin`.
- **Browser OAuth (`src-tauri/src/auth/oauth/codex.rs`, `codex_client_id.rs`, `codex_profile.rs`)**: uses PKCE S256 and `state` validation on loopback `127.0.0.1:1455` (`http://localhost:1455/auth/callback`) with dynamically resolved/cached `CLIENT_ID` (`~/.quotashift/codex_client_id.txt`), parsing OpenAI JWT claims (`parseOpenAiAuthClaims`) and separating `distinct_codex_account_id` from `"shared-local-session"` (`SHARED_LOCAL_SESSION_ID`).
- **Multi-account keep-alive (`src-tauri/src/system/keep_alive/codex.rs`, `src-tauri/src/codex/keep_alive/`)**: maintains all saved Codex accounts, refreshing JWT tokens within the 5-minute safety window (`CODEX_REFRESH_SAFETY_SECONDS`), persisting rotated refresh tokens, self-healing `401 Unauthorized` responses, and verifying API keys against `/models`.
- **Sibling refresh-token propagation (`src/utils/codex/account/codex-oauth-refresh.ts`, `src/utils/codex/codex-usage-merge.ts`)**: when a Codex OAuth refresh rotates the `refreshToken`, QuotaShift updates only the refreshed card and any sibling Codex cards holding the exact pre-rotation `refreshToken` (preserving each card's distinct `accountId`), preventing shared browser-login workspace/personal profiles from being invalidated by single-use refresh rotation.
- Active CLI configuration (`~/.codex/auth.json`) is synchronized automatically whenever the active account refreshes (`read_codex_auth` / `write_codex_auth` / `codex_sync`).
- Pool routing refreshes expiring OAuth credentials before building router snapshots and persists refreshed account material through secure storage.
- Pool definitions, usage/model caches, selected pool IDs, routing flags, and aggregate router telemetry are non-secret state and are stored separately from secure account credentials.
- Re-authentication modal displays target account header and preserves existing account configuration.

### Claude Code

- QuotaShift does not write or replace Claude credentials.
- Profiles are identified by local `CLAUDE_CONFIG_DIR` roots and monitored through local status/usage mechanisms.
- Process guardrails act on verified local process identity, not authentication files.
- Claude Code Connect Wizard uses launch-once or persistent profile bindings. Persistent mode configures an `apiKeyHelper` command (`--claude-gateway-token <profile_id>`) referencing an encrypted gateway binding in `claude-gateway-v1.bin` (`src-tauri/src/storage/secure_storage/claude_gateway.rs`), avoiding plaintext tokens on disk.
- Profile launchers in `.quotashift/bin/{profile_executable}` isolate environment and config variables securely per profile.

## 3. Codex router & Agent API security

- Codex Router listener binds only `127.0.0.1` with an OS-assigned ephemeral port and a fresh random secret.
- Host/origin checks reject unexpected non-loopback surfaces.
- Router logs contain request boundaries and normalized status metadata, not authorization tokens, request bodies, query strings, or credentials.
- Provider configuration is restored when routing stops or stale routing state is recovered.
- Routing key regeneration supports an interactive confirmation dialog with an automated update switch to propagate new keys to `settings.json` across all QuotaShift-created Claude profiles.
- **AI Agent API (`src-tauri/src/agent_api/`)**:
  - Disabled by default (`quotashift_agent_api_enabled_v1`); binds strictly to `127.0.0.1:<port>` (default `45692`, valid `1024–65535`).
  - Rejects browser `Origin` headers (no CORS) and non-loopback `Host` headers (`localhost` / `127.0.0.1` only).
  - Stores the Bearer token in the OS keyring (`com.the-long-ride.quotashift.agent-api` / `agent-api-key-v1`), supporting generated 32-byte keys or user-entered keys (`16–512` chars, no whitespace/control chars) updated only while stopped. Validates `Authorization: Bearer <token>` in constant time via SHA-256 digests (`matches_bearer`).
  - Read endpoints (`/v1/accounts`, `/v1/pools`, `/v1/operations/{id}`) never expose account emails or aliases.
  - User-scope Terminal/PowerShell setup passes the keyring secret in process environment (`QUOTASHIFT_SETUP_KEY`) rather than writing the key into temporary setup script files; managed `SKILL.md` files never embed secrets.
- **Windows uninstaller cleanup (`src-tauri/installer.nsi`)**: When the user explicitly checks `Clean all app data (includes temp files and all data written to this device)`, uninstall removes QuotaShift Credential Manager entries (`secure-storage-key-v1.com.the-long-ride.quotashift` and `agent-api-key-v1.com.the-long-ride.quotashift.agent-api`), app data directories, temp files, `HKCU\Environment` Agent API variables, and unmodified managed `quotashift-rotation` skills.

## 4. Backup cryptography

User-exported backups (`src/utils/auth/crypto.ts`) use a separate passphrase-based Web Crypto envelope:

- PBKDF2-HMAC-SHA-256, 100,000 iterations.
- 16-byte random salt.
- AES-256-GCM with 12-byte random IV.
- Wrong passphrase or tampered ciphertext fails decryption.
- Manual backup files never store their export passphrase (`hashPassphrase` produces a SHA-256 digest only for optional local verification); scheduled Auto Backup stores its chosen password exclusively in `secure-storage-v1.bin` under `quotashift_auto_backup_passphrase_v1`.
- Backups explicitly preserve `refreshToken` for Antigravity and Codex OAuth credentials so restored accounts remain authenticated.

## 5. Dependency security and exceptions

- **Linux `glib` patch (`RUSTSEC-2024-0429` / `GHSA-wrw7-89jp-8q8g`)**: Linux GTK3 currently constrains stable Tauri 2 to the affected published `glib 0.18.x` range. QuotaShift applies the reviewed source-compatible 0.18.5 backport through an immutable git revision (`9e2bb20e2daba5b4dc5e2c9f4dee0797a1503b9f`) in `src-tauri/Cargo.toml` `[patch.crates-io]`. `SECURITY.md`, `.github/dependabot.yml`, `src-tauri/.cargo/audit.toml`, and `tests/security/glib-security-patch.test.mjs` document and enforce the narrow exception. The version-based scanner ignore is metadata handling; the pinned source patch is the runtime mitigation.
- **Cargo lockfile updates (`1.3.0`)**: `src-tauri/Cargo.lock` updates `rustix` (`1.1.4 → 1.1.6`), `tokio` (`1.52.3 → 1.54.1`), and `async-executor` (`1.14.0 → 1.14.1`).
- **Unsigned self-updater removal**: Tauri backend no longer exposes `execute_update` or unsigned `update_setup.exe` / `update.deb` installer downloads (`tests/security/update-backend-security.test.mjs`).

## 6. Logging rules

- Antigravity successful quota refreshes emit concise masked summaries; low-level successful HTTP traffic is not logged.
- Codex model-catalog and pool-router diagnostics use request-boundary logs without secrets or payload bodies.
- Persistent `quotashift.log` is limited to WARN/ERROR; verbose session logs remain in memory for the running session.

**Next →** [03 — Provider Monitoring and Switching](03-provider-monitoring-and-switching.md)

## Code map

| Layer | Paths | Responsibility |
| --- | --- | --- |
| Encrypted Storage & Keys | `src-tauri/src/storage/secure_storage.rs`, `secure_storage/*.rs` | `QSF1` AES-256-GCM vault, OS keyring keys, isolated SIWC & Claude gateway binary stores |
| Renderer Storage Facade | `src/utils/auth/{secure-storage*,crypto,auth}.ts` | Synchronous `localStorage` facade, ordered write queue, rollback, backup PBKDF2/AES-GCM crypto |
| OAuth & Scope Audit | `src-tauri/src/auth/{oauth,oauth/utils,oauth/codex*,credential_store*}.rs` | PKCE S256 loopback OAuth flows, `tokeninfo` / `audit_granted_scopes`, masked Codex reset cache |
| Session, Keep-Alive & HTTP | `src-tauri/src/system/{session*,keep_alive*,cli_restore*,http_client,retry_after}.rs` | Safe JSON-stdin SQLite/keyring updates, shared HTTP pooling, 429 backoff, ConPTY/tmux CLI continuation |
| Account Utilities & Hooks | `src/utils/account/**`, `src/hooks/accounts/**` | Account matching, weighted usage scoring (`account-usage-score.ts`), avatar/last-used metadata, card sorting, poll suspension |
