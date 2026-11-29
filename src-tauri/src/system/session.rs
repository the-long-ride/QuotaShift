use serde::Serialize;
#[cfg(target_os = "windows")]
use serde_json::Value;
#[cfg(target_os = "windows")]
use std::process::Command;

pub mod store;
pub use store::*;

pub mod executable;
pub(crate) use executable::*;

mod restart;
mod switch_message;
use switch_message::{compose_switch_message, SwitchOutcome};

use crate::system::cli_restore::{self, CliKind, RestoreOutcome};

#[cfg(any(target_os = "macos", target_os = "linux"))]
mod unix;
#[cfg(any(target_os = "macos", target_os = "linux"))]
use unix::*;

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AntigravityRuntimeState {
    pub ide_detected: bool,
    pub cli_detected: bool,
    pub ide_executable: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AntigravitySwitchResult {
    pub ide_detected: bool,
    pub cli_detected: bool,
    pub ide_restarted: bool,
    pub cli_stopped: bool,
    pub ide_restart_error: Option<String>,
    pub cli_stop_error: Option<String>,
    pub cli_outcomes: Vec<RestoreOutcome>,
    pub message: String,
}

pub fn detect_antigravity_runtime() -> AntigravityRuntimeState {
    #[cfg(target_os = "windows")]
    {
        let powershell = r#"$processes = Get-CimInstance Win32_Process; $ide = $processes | Where-Object { $_.Name -eq 'Antigravity.exe' -and $_.CommandLine -notlike '*antigravity-workers*' } | Select-Object -First 1; if (-not $ide) { $ide = $processes | Where-Object { $_.Name -eq 'Antigravity IDE.exe' -and $_.CommandLine -notlike '*antigravity-workers*' } | Select-Object -First 1 }; $cli = $processes | Where-Object { $_.ProcessId -ne $PID -and $_.Name -notmatch '^(pwsh|powershell|cmd|bash|wt|WindowsTerminal)\.exe$' -and $_.CommandLine -notlike '*antigravity-workers*' -and ($_.Name -match '^(agy|antigravity-cli)(\.exe)?$' -or ($_.CommandLine -and ($_.CommandLine -match '(^|\s)agy(\.exe)?(\s|$)' -or $_.CommandLine -match 'antigravity-cli'))) } | Select-Object -First 1; [PSCustomObject]@{ ideDetected = [bool]$ide; cliDetected = [bool]$cli; ideExecutable = if ($ide) { $ide.ExecutablePath } else { $null } } | ConvertTo-Json -Compress"#;
        if let Ok(output) = crate::run_cmd(Command::new("powershell"))
            .args(["-NoProfile", "-NonInteractive", "-Command", powershell])
            .output()
        {
            if output.status.success() {
                if let Ok(value) = serde_json::from_slice::<Value>(&output.stdout) {
                    return AntigravityRuntimeState {
                        ide_detected: value
                            .get("ideDetected")
                            .and_then(Value::as_bool)
                            .unwrap_or(false),
                        cli_detected: value
                            .get("cliDetected")
                            .and_then(Value::as_bool)
                            .unwrap_or(false),
                        ide_executable: value
                            .get("ideExecutable")
                            .and_then(Value::as_str)
                            .filter(|v| !v.trim().is_empty())
                            .map(ToOwned::to_owned),
                    };
                }
            }
        }
        AntigravityRuntimeState::default()
    }

    #[cfg(any(target_os = "macos", target_os = "linux"))]
    {
        let rows = unix_process_rows();
        let cli_detected = rows
            .iter()
            .any(|(_, cmd, args)| is_antigravity_cli_process(cmd, args));
        let ide = rows
            .iter()
            .filter(|(_, cmd, args)| is_antigravity_ide_process(cmd, args))
            .min_by_key(|(_, cmd, _)| {
                if process_basename(cmd) == "antigravity" {
                    0
                } else {
                    1
                }
            });
        let ide_executable = ide.and_then(|(pid, cmd, _)| unix_running_ide_executable(*pid, cmd));
        return AntigravityRuntimeState {
            ide_detected: ide.is_some(),
            cli_detected,
            ide_executable,
        };
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    AntigravityRuntimeState::default()
}

#[cfg(target_os = "windows")]
async fn stop_antigravity_cli() -> Result<bool, String> {
    let powershell = r#"$targets = @(Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.Name -notmatch '^(pwsh|powershell|cmd|bash|wt|WindowsTerminal)\.exe$' -and $_.CommandLine -notlike '*antigravity-workers*' -and ($_.Name -match '^(agy|antigravity-cli)(\.exe)?$' -or ($_.CommandLine -and ($_.CommandLine -match '(^|\s)agy(\.exe)?(\s|$)' -or $_.CommandLine -match 'antigravity-cli'))  ) }); $count = $targets.Count; foreach ($target in $targets) { Stop-Process -Id $target.ProcessId -Force -ErrorAction Stop }; Start-Sleep -Milliseconds 150; $remaining = @(Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.Name -match '^(agy|antigravity-cli)(\.exe)?$' }); if ($remaining.Count -gt 0) { throw 'CLI is still running' }; Write-Output $count"#;
    let output = crate::run_cmd(Command::new("powershell"))
        .args(["-NoProfile", "-NonInteractive", "-Command", powershell])
        .output()
        .map_err(|error| format!("Failed to stop Antigravity CLI: {error}"))?;
    if !output.status.success() {
        return Err(format!(
            "Failed to stop Antigravity CLI: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    let count = String::from_utf8_lossy(&output.stdout)
        .lines()
        .last()
        .and_then(|l| l.trim().parse::<usize>().ok())
        .unwrap_or(0);
    Ok(count > 0)
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
async fn stop_antigravity_cli() -> Result<bool, String> {
    unix_stop_antigravity_cli().await
}

#[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
async fn stop_antigravity_cli() -> Result<bool, String> {
    Ok(false)
}

pub use restart::{open_antigravity_ide_at, quit_antigravity_ide};

pub async fn open_antigravity_ide() -> Result<(), String> {
    let executable = find_antigravity_executable()?;
    open_antigravity_ide_at(&executable.to_string_lossy()).await
}

pub async fn switch_antigravity_account(
    token: String,
    refresh_token: Option<String>,
    profile_url: Option<String>,
    email: Option<String>,
    restart: bool,
) -> Result<AntigravitySwitchResult, String> {
    let runtime = detect_antigravity_runtime();
    let restart_ide = restart && runtime.ide_detected;
    // Read where each CLI runs before anything is stopped, so it can be resumed there.
    let cli_snapshots = if restart && runtime.cli_detected {
        cli_restore::capture(CliKind::Agy)
    } else {
        Vec::new()
    };
    let (active_token, active_id_token) = if let Some(rt) = &refresh_token {
        match crate::quota::do_refresh_antigravity_token(rt, None).await {
            Ok(refreshed) => (
                refreshed
                    .get("access_token")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string())
                    .unwrap_or_else(|| token.clone()),
                refreshed
                    .get("id_token")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
            ),
            Err(_) => (token.clone(), None),
        }
    } else {
        (token.clone(), None)
    };

    if restart_ide {
        let executable = runtime
            .ide_executable
            .as_deref()
            .ok_or("Running Antigravity executable not identified")?;
        restart::quit_antigravity_ide_at(executable).await?;
    }

    let (cli_stopped, cli_stop_error) = if restart && runtime.cli_detected {
        match stop_antigravity_cli().await {
            Ok(s) => (s, None),
            Err(e) => (false, Some(e)),
        }
    } else {
        (false, None)
    };

    if let Some(error) = cli_stop_error.as_deref() {
        if restart_ide {
            if let Some(executable) = runtime.ide_executable.as_deref() {
                let _ = open_antigravity_ide_at(executable).await;
            }
        }
        return Err(format!("Antigravity account not applied: {error}"));
    }

    if let Err(write_error) = write_antigravity_session(
        active_token,
        refresh_token,
        profile_url,
        email,
        active_id_token,
    )
    .await
    {
        // Recover the previous IDE/CLI when updating credentials fails.
        if cli_stopped {
            let _ = cli_restore::restore(cli_snapshots).await;
        }
        if restart_ide {
            if let Some(executable) = runtime.ide_executable.as_deref() {
                if let Err(reopen_error) = open_antigravity_ide_at(executable).await {
                    return Err(format!(
                        "{write_error}; IDE recovery failed: {reopen_error}"
                    ));
                }
            }
        }
        return Err(write_error);
    }

    let (ide_restarted, ide_restart_error) = if restart_ide {
        match runtime.ide_executable.as_deref() {
            Some(executable) => match open_antigravity_ide_at(executable).await {
                Ok(()) => match restart::verify_antigravity_restarted(executable).await {
                    Ok(()) => (true, None),
                    Err(e) => (false, Some(e)),
                },
                Err(e) => (false, Some(e)),
            },
            None => (false, Some("The running Antigravity IDE executable path could not be resolved before switching.".to_string())),
        }
    } else {
        (false, None)
    };

    let cli_outcomes = if cli_stopped {
        cli_restore::restore(cli_snapshots).await
    } else {
        Vec::new()
    };
    let cli_summary = cli_restore::summarize(&cli_outcomes);
    // The toast is the only other record of a switch, so keep why agy was or was not restarted.
    crate::logger::write_log(
        "INFO",
        "antigravity_switch",
        &format!(
            "restart={restart} ide_detected={} cli_detected={} ide_restarted={ide_restarted} cli_stopped={cli_stopped} cli_stop_error={} cli_restored={}",
            runtime.ide_detected,
            runtime.cli_detected,
            cli_stop_error.is_some(),
            cli_outcomes.len()
        ),
    );
    let message = compose_switch_message(&SwitchOutcome {
        restart,
        ide_detected: runtime.ide_detected,
        cli_detected: runtime.cli_detected,
        ide_restarted,
        cli_stopped,
        cli_stop_error: cli_stop_error.as_deref(),
        cli_summary: Some(cli_summary.as_str()).filter(|s| !s.is_empty()),
        ide_restart_error: ide_restart_error.as_deref(),
    });

    Ok(AntigravitySwitchResult {
        ide_detected: runtime.ide_detected,
        cli_detected: runtime.cli_detected,
        ide_restarted,
        cli_stopped,
        ide_restart_error,
        cli_stop_error,
        cli_outcomes,
        message,
    })
}

pub async fn read_codex_auth() -> Result<Option<String>, String> {
    let home = get_home_dir().ok_or_else(|| "Could not locate home directory".to_string())?;
    let path = home.join(".codex").join("auth.json");
    if !path.exists() {
        return Ok(None);
    }
    std::fs::read_to_string(path)
        .map(Some)
        .map_err(|e| e.to_string())
}

pub async fn write_codex_auth(content: String) -> Result<(), String> {
    crate::codex_sync::write_codex_auth_content(&content)
}

#[cfg(test)]
mod tests;
