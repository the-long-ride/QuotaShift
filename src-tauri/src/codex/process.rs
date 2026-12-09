//! Process termination for Codex CLI, ChatGPT desktop app, and Codex IDE extension.

use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use sysinfo::{Pid, ProcessesToUpdate, System};

use crate::system::cli_restore::snapshot::{build_snapshots, live_rows, ProcRow};
use crate::system::cli_restore::CliKind;

pub(crate) mod ownership;
mod packaged;
use ownership::{desktop_root, owner, Owner};

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CodexProcessKillResult {
    pub cli_killed: bool,
    pub desktop_killed: bool,
    pub ide_extension_killed: bool,
    pub total_killed: usize,
    pub desktop_executable: Option<String>,
}

pub fn is_codex_cli_process(name: &str, cmdline: &str) -> bool {
    let lower_name = name.to_ascii_lowercase();
    let lower_cmd = cmdline.to_ascii_lowercase();
    let norm_cmd = lower_cmd.replace('\\', "/");

    let base = std::path::Path::new(&lower_name)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(&lower_name)
        .trim_end_matches(".exe");

    if base == "chatgpt" || base == "chatgpt-codex" {
        return false;
    }
    if base == "codex" {
        return true;
    }
    if matches!(base, "node" | "npm")
        && (norm_cmd.contains("@openai/codex") || norm_cmd.contains("openai-codex"))
    {
        return true;
    }

    // Scan every slash-separated segment of the fully-normalised cmdline so that
    // paths with spaces (e.g. "C:\Program Files\Codex\codex.exe") are handled
    // correctly even when split_whitespace would fracture the quoted path.
    if matches!(base, "node" | "npm" | "cmd")
        && norm_cmd.split('/').any(|seg| {
            let clean = seg.trim_matches(|c: char| c == '"' || c == '\'' || c == ',' || c == ';');
            clean.trim_end_matches(".exe") == "codex"
        })
    {
        return true;
    }

    // Fallback: token-split for unquoted single-word invocations.
    matches!(base, "node" | "npm" | "cmd")
        && lower_cmd.split_whitespace().any(|token| {
            let clean = token.trim_matches(|c: char| c == '"' || c == '\'' || c == ',' || c == ';');
            let tok_base = std::path::Path::new(clean)
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or(clean)
                .trim_end_matches(".exe");
            tok_base == "codex"
        })
}

pub fn is_chatgpt_desktop_process(name: &str, cmdline: &str) -> bool {
    let lower_name = name.to_ascii_lowercase();
    let lower_cmd = cmdline.to_ascii_lowercase();

    let base = std::path::Path::new(&lower_name)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(&lower_name)
        .trim_end_matches(".exe");

    if base == "chatgpt" {
        return true;
    }

    lower_cmd.contains("chatgpt.app/contents/macos/chatgpt")
        || (base == "chatgpt" && lower_cmd.contains("chatgpt.exe"))
}

pub fn is_codex_ide_extension_process(name: &str, cmdline: &str) -> bool {
    let lower_name = name.to_ascii_lowercase();
    let lower_cmd = cmdline.to_ascii_lowercase();

    let base = std::path::Path::new(&lower_name)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(&lower_name)
        .trim_end_matches(".exe");

    if matches!(
        base,
        "codex-language-server"
            | "codex-agent"
            | "codex-ls"
            | "chatgpt-codex"
            | "codex_language_server"
            | "codex-lsp"
    ) {
        return true;
    }

    let norm_cmd = lower_cmd.replace('\\', "/");

    lower_cmd.contains("codex-language-server")
        || lower_cmd.contains("codex-agent")
        || lower_cmd.contains("codex-ls")
        || lower_cmd.contains("chatgpt-codex")
        || lower_cmd.contains("codex_language_server")
        || lower_cmd.contains("codex-lsp")
        || (norm_cmd.contains("/extensions/") && norm_cmd.contains("openai.chatgpt"))
        || (norm_cmd.contains("/extensions/") && norm_cmd.contains("openai.codex"))
        || norm_cmd.contains("extensions/codex")
}

pub fn is_target_codex_process(pid: u32, current_pid: u32, name: &str, cmdline: &str) -> bool {
    if pid == current_pid || pid == 0 {
        return false;
    }
    let lower_name = name.to_ascii_lowercase();
    let lower_cmd = cmdline.to_ascii_lowercase();

    if lower_name.contains("quotashift") || lower_cmd.contains("quotashift") {
        return false;
    }

    is_codex_cli_process(&lower_name, &lower_cmd)
        || is_chatgpt_desktop_process(&lower_name, &lower_cmd)
        || is_codex_ide_extension_process(&lower_name, &lower_cmd)
}

/// Picks the executable path of the first running ChatGPT/Codex desktop app.
/// Rows are (name, cmdline, exe path).
pub fn pick_desktop_executable(rows: &[(String, String, Option<String>)]) -> Option<String> {
    rows.iter()
        .filter(|(name, cmd, _)| {
            is_chatgpt_desktop_process(name, cmd) && !is_codex_ide_extension_process(name, cmd)
        })
        .find_map(|(_, _, exe)| exe.clone().filter(|path| !path.trim().is_empty()))
}

/// Derive both termination targets and restore ownership from the same process snapshot.
pub fn plan_kill(rows: &[ProcRow], current_pid: u32) -> (CodexProcessKillResult, Vec<u32>) {
    let mut result = CodexProcessKillResult::default();
    let mut pids = Vec::new();
    let by_pid: HashMap<_, _> = rows.iter().map(|row| (row.pid, row)).collect();
    let standalone: HashSet<_> = build_snapshots(CliKind::Codex, rows)
        .into_iter()
        .flat_map(|snapshot| snapshot.pids)
        .collect();
    let mut desktop_paths = Vec::new();

    for row in rows {
        let cmd = row.args.join(" ");
        if row.pid == current_pid
            || row.pid == 0
            || crate::system::cli_restore::snapshot::is_user_shell(&row.name, &cmd)
            || row.name.to_ascii_lowercase().contains("quotashift")
            || cmd.to_ascii_lowercase().contains("quotashift")
        {
            continue;
        }

        match owner(row, &by_pid) {
            Owner::Desktop => {
                if desktop_root(row) {
                    result.desktop_killed = true;
                    if let Some(path) = row.exe.as_ref().filter(|path| !path.trim().is_empty()) {
                        desktop_paths.push(path.clone());
                    }
                }
            }
            Owner::Extension => result.ide_extension_killed = true,
            Owner::Cli | Owner::Unknown if standalone.contains(&row.pid) => {
                result.cli_killed = true;
            }
            _ => continue,
        }
        pids.push(row.pid);
    }
    // Multiple distinct desktop executables are ambiguous: do not choose an arbitrary one.
    desktop_paths.sort();
    desktop_paths.dedup();
    if desktop_paths.len() == 1 {
        result.desktop_executable = desktop_paths.pop();
    }
    result.total_killed = pids.len();
    (result, pids)
}

/// Relaunches the desktop app recorded before the kill. Returns false when nothing was spawned.
pub fn relaunch_codex_desktop(path: &str) -> Result<bool, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Ok(false);
    }
    #[cfg(target_os = "windows")]
    if let Some(id) = packaged::packaged_app_user_model_id(trimmed, |root| {
        std::fs::read_to_string(format!("{root}\\AppxManifest.xml")).ok()
    }) {
        return packaged::activate(&id);
    }
    #[cfg(target_os = "macos")]
    if let Some(index) = trimmed.find(".app/") {
        let bundle = &trimmed[..index + 4];
        std::process::Command::new("open")
            .arg(bundle)
            .spawn()
            .map_err(|e| format!("Failed to reopen the desktop app: {e}"))?;
        return Ok(true);
    }
    if !std::path::Path::new(trimmed).exists() {
        return Ok(false);
    }
    crate::run_cmd(std::process::Command::new(trimmed))
        .spawn()
        .map_err(|e| format!("Failed to reopen the desktop app: {e}"))?;
    Ok(true)
}

pub async fn kill_codex_processes() -> Result<CodexProcessKillResult, String> {
    use crate::system::cli_restore::{capture_from_rows, stash};

    stash(Vec::new());
    let rows = live_rows();
    let (result, pids) = plan_kill(&rows, std::process::id());
    if pids.is_empty() {
        return Ok(result);
    }
    if result.desktop_killed && result.desktop_executable.is_none() {
        return Err(
            "Cannot identify one running desktop executable; close it before applying".into(),
        );
    }
    let selected: HashSet<_> = pids.into_iter().collect();
    let snapshots = capture_from_rows(CliKind::Codex, &rows)
        .into_iter()
        .filter(|snapshot| snapshot.pids.iter().all(|pid| selected.contains(pid)))
        .collect();

    // Recheck PID start times immediately before termination. Never kill a terminal
    // host or a whole process tree; only the selected native/shim/app helper PIDs.
    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::All);
    let targets: Vec<_> = rows
        .iter()
        .filter(|row| selected.contains(&row.pid))
        .map(|row| (Pid::from_u32(row.pid), row.started_at))
        .collect();

    #[cfg(target_os = "macos")]
    if result.desktop_killed {
        let _ = std::process::Command::new("osascript")
            .args(["-e", "tell application \"ChatGPT\" to quit"])
            .output();
    }

    for (pid, started_at) in &targets {
        if let Some(process) = sys.process(*pid).filter(|p| p.start_time() == *started_at) {
            #[cfg(unix)]
            let _ = process.kill_with(sysinfo::Signal::Term);
            #[cfg(not(unix))]
            let _ = process.kill();
        }
    }

    // The caller writes auth only after this succeeds. A failed stop must not
    // silently overwrite auth while the old processes are still running.
    for _ in 0..20 {
        tokio::time::sleep(tokio::time::Duration::from_millis(150)).await;
        let mut current = System::new();
        current.refresh_processes(ProcessesToUpdate::All);
        if targets.iter().all(|(pid, started_at)| {
            current
                .process(*pid)
                .is_none_or(|process| process.start_time() != *started_at)
        }) {
            stash(snapshots);
            return Ok(result);
        }
    }
    Err("A selected Codex process did not exit; account apply aborted. Reopen any stopped sessions manually.".into())
}

#[cfg(test)]
mod plan_tests;
#[cfg(test)]
mod tests;
