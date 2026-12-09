//! After the kill: wait for the old processes, then resume each CLI in place or respawn it.

use std::collections::HashSet;
use std::time::Duration;

use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

use super::command::{kept_flags, quote_style, render_line, resume_argv};
use super::snapshot::basename;
use super::{
    respawn, CliKind, CliSnapshot, ConversationMatch, HostProcess, RestoreMethod, RestoreOutcome,
};

async fn wait_gone(pids: &[u32]) {
    let targets: Vec<Pid> = pids.iter().map(|pid| Pid::from_u32(*pid)).collect();
    for _ in 0..20 {
        let mut sys = System::new();
        sys.refresh_processes_specifics(
            ProcessesToUpdate::Some(&targets),
            ProcessRefreshKind::new(),
        );
        if targets.iter().all(|pid| sys.process(*pid).is_none()) {
            return;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
}

/// Same pid, same exe, same start time: guards against pid reuse.
fn host_alive(host: &HostProcess) -> bool {
    let pid = Pid::from_u32(host.pid);
    let mut sys = System::new();
    sys.refresh_processes_specifics(
        ProcessesToUpdate::Some(&[pid]),
        ProcessRefreshKind::new().with_exe(UpdateKind::Always),
    );
    sys.process(pid).is_some_and(|p| {
        let exe = p
            .exe()
            .map(|e| e.to_string_lossy().to_string())
            .unwrap_or_else(|| p.name().to_string_lossy().to_string());
        p.start_time() == host.started_at && basename(&exe) == basename(&host.exe)
    })
}

#[cfg(target_os = "windows")]
fn type_into(_snap: &CliSnapshot, shell: &HostProcess, line: &str) -> Result<(), String> {
    super::inject_windows::type_line(shell.pid, line)
}

#[cfg(unix)]
fn type_into(snap: &CliSnapshot, _shell: &HostProcess, line: &str) -> Result<(), String> {
    let pane = snap
        .tmux_pane
        .as_deref()
        .filter(|pane| super::command::valid_tmux_pane(pane))
        .ok_or_else(|| "no tmux pane to type into".to_string())?;
    for args in [
        vec!["send-keys", "-t", pane, "-l", line],
        vec!["send-keys", "-t", pane, "Enter"],
    ] {
        let ok = std::process::Command::new("tmux")
            .args(&args)
            .status()
            .is_ok_and(|s| s.success());
        if !ok {
            return Err("tmux send-keys failed".to_string());
        }
    }
    Ok(())
}

#[cfg(not(any(target_os = "windows", unix)))]
fn type_into(_: &CliSnapshot, _: &HostProcess, _: &str) -> Result<(), String> {
    Err("not supported on this platform".to_string())
}

fn running_cli_pids(kind: CliKind) -> HashSet<u32> {
    let rows = super::snapshot::live_rows();
    super::snapshot::build_snapshots(kind, &rows)
        .into_iter()
        .map(|snap| snap.pid)
        .collect()
}

async fn verify_cli_running(kind: CliKind, existing_pids: &HashSet<u32>) -> bool {
    for _ in 0..5 {
        tokio::time::sleep(Duration::from_millis(500)).await;
        let current = running_cli_pids(kind);
        if current.iter().any(|pid| !existing_pids.contains(pid)) {
            return true;
        }
    }
    false
}

async fn restore_one(snap: &CliSnapshot) -> RestoreOutcome {
    let prompt = super::continuation::take_for(snap);
    let mut prompt_valid = prompt.is_some();
    let flags = kept_flags(snap.kind, &snap.args);
    // --last can select a desktop/IDE rollout from the shared Codex home.
    // If we could not match a conversation, leave the choice with the user.
    if snap.kind == CliKind::Codex && snap.conversation.is_none() && prompt.is_none() {
        let mut argv = vec!["codex".to_owned(), "resume".to_owned()];
        argv.extend(flags);
        return RestoreOutcome {
            kind: snap.kind,
            folder: snap.cwd.clone(),
            method: RestoreMethod::NotRestored,
            conversation: ConversationMatch::Latest,
            command: render_line(quote_style(snap.shell.as_ref()), &argv),
            error: Some("The original CLI conversation could not be identified safely".into()),
        };
    }
    let argv = if let Some(ref prompt) = prompt {
        let provider = match snap.kind {
            super::CliKind::Codex => crate::cli_pools::types::CliProvider::Codex,
            super::CliKind::Agy => crate::cli_pools::types::CliProvider::Agy,
        };
        crate::cli_pools::command::build_resume_command(
            provider,
            match snap.kind {
                super::CliKind::Codex => "codex",
                super::CliKind::Agy => "agy",
            },
            snap.cwd.as_deref().unwrap_or(""),
            snap.conversation.as_deref(),
            prompt,
            &snap.args,
            false,
        )
        .map(|spec| {
            let mut tokens = vec![spec.executable];
            tokens.extend(spec.argv);
            tokens
        })
        .unwrap_or_else(|_| {
            prompt_valid = false;
            resume_argv(snap.kind, snap.conversation.as_deref(), &flags)
        })
    } else {
        resume_argv(snap.kind, snap.conversation.as_deref(), &flags)
    };
    let line = render_line(quote_style(snap.shell.as_ref()), &argv);
    let mut outcome = RestoreOutcome {
        kind: snap.kind,
        folder: snap.cwd.clone(),
        method: RestoreMethod::NotRestored,
        conversation: if snap.conversation.is_some() {
            ConversationMatch::Exact
        } else {
            ConversationMatch::Latest
        },
        command: line.clone(),
        error: None,
    };
    let existing_pids = running_cli_pids(snap.kind);
    if let Some(shell) = snap.shell.as_ref().filter(|shell| host_alive(shell)) {
        match type_into(snap, shell, &line) {
            Ok(()) => {
                if verify_cli_running(snap.kind, &existing_pids).await {
                    outcome.method = RestoreMethod::InPlace;
                    if prompt.is_some() {
                        super::continuation::mark_result(snap.kind, snap.pid, prompt_valid);
                    }
                } else {
                    outcome.error =
                        Some("CLI process did not start within 2.5s after in-place restore".into());
                    if prompt.is_some() {
                        super::continuation::mark_result(snap.kind, snap.pid, false);
                    }
                }
                return outcome;
            }
            Err(error) => outcome.error = Some(error),
        }
    }
    match respawn::respawn(snap, &line) {
        Ok(method) => {
            if verify_cli_running(snap.kind, &existing_pids).await {
                outcome.method = method;
                outcome.error = None;
                if prompt.is_some() {
                    super::continuation::mark_result(snap.kind, snap.pid, prompt_valid);
                }
            } else {
                outcome.method = RestoreMethod::NotRestored;
                outcome.error = Some("CLI process did not start within 2.5s after respawn".into());
                if prompt.is_some() {
                    super::continuation::mark_result(snap.kind, snap.pid, false);
                }
            }
        }
        Err(error) => {
            outcome.error.get_or_insert(error);
            if prompt.is_some() {
                super::continuation::mark_result(snap.kind, snap.pid, false);
            }
        }
    }
    outcome
}

pub async fn restore(snapshots: Vec<CliSnapshot>) -> Vec<RestoreOutcome> {
    let mut outcomes = Vec::with_capacity(snapshots.len());
    for snap in &snapshots {
        wait_gone(&snap.pids).await;
        outcomes.push(restore_one(snap).await);
    }
    outcomes
}
