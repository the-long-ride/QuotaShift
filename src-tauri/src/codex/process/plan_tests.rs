use super::*;

fn row(pid: u32, parent: Option<u32>, name: &str, args: &[&str], exe: Option<&str>) -> ProcRow {
    ProcRow {
        pid,
        parent,
        name: name.into(),
        args: args.iter().map(|arg| arg.to_string()).collect(),
        exe: exe.map(str::to_owned),
        started_at: pid as u64,
        ..ProcRow::default()
    }
}

#[test]
fn nothing_running_plans_no_kill_and_no_relaunch() {
    let rows = vec![row(10, None, "chrome.exe", &["chrome.exe"], None)];
    let (result, pids) = plan_kill(&rows, 1);
    assert!(pids.is_empty());
    assert_eq!(result, CodexProcessKillResult::default());
}

#[test]
fn desktop_owned_app_server_is_not_a_terminal_cli() {
    let rows = vec![
        row(
            20,
            None,
            "ChatGPT.exe",
            &["ChatGPT.exe"],
            Some("C:/Apps/ChatGPT.exe"),
        ),
        row(
            21,
            Some(20),
            "codex.exe",
            &["codex.exe", "app-server"],
            None,
        ),
        row(22, None, "quotashift.exe", &["quotashift.exe"], None),
    ];
    let (result, pids) = plan_kill(&rows, 1);
    assert_eq!(pids, vec![20, 21]);
    assert!(result.desktop_killed);
    assert!(!result.cli_killed);
    assert_eq!(
        result.desktop_executable.as_deref(),
        Some("C:/Apps/ChatGPT.exe")
    );
    assert!(build_snapshots(CliKind::Codex, &rows).is_empty());
}

#[test]
fn only_cli_running_preserves_the_shell_and_leaves_desktop_unflagged() {
    let rows = vec![
        row(
            10,
            None,
            "pwsh.exe",
            &["pwsh", "-NoExit", "-Command", "codex resume"],
            None,
        ),
        row(11, Some(10), "codex.exe", &["codex.exe", "resume"], None),
    ];
    let (result, pids) = plan_kill(&rows, 1);
    assert_eq!(pids, vec![11]);
    assert!(result.cli_killed);
    assert!(!result.desktop_killed);
    assert_eq!(result.desktop_executable, None);
}

#[test]
fn both_running_restore_only_the_independent_cli() {
    let rows = vec![
        row(
            20,
            None,
            "ChatGPT.exe",
            &["ChatGPT.exe"],
            Some("C:/Apps/ChatGPT.exe"),
        ),
        row(
            21,
            Some(20),
            "codex.exe",
            &["codex.exe", "app-server"],
            None,
        ),
        row(30, None, "pwsh.exe", &["pwsh"], None),
        row(31, Some(30), "codex.exe", &["codex.exe", "resume"], None),
    ];
    let (result, pids) = plan_kill(&rows, 1);
    assert_eq!(pids, vec![20, 21, 31]);
    assert!(result.desktop_killed && result.cli_killed);
    let snapshots = build_snapshots(CliKind::Codex, &rows);
    assert_eq!(snapshots.len(), 1);
    assert_eq!(snapshots[0].pid, 31);
}

#[test]
fn orphaned_app_server_and_ide_owned_cli_are_not_resumed() {
    let rows = vec![
        row(10, None, "codex.exe", &["codex.exe", "app-server"], None),
        row(
            20,
            None,
            "node.exe",
            &["node", "C:/user/.vscode/extensions/openai.codex/server.js"],
            None,
        ),
        row(
            21,
            Some(20),
            "codex.exe",
            &["codex.exe", "app-server"],
            None,
        ),
    ];
    let (result, pids) = plan_kill(&rows, 1);
    assert_eq!(pids, vec![20, 21]);
    assert!(result.ide_extension_killed);
    assert!(!result.desktop_killed && !result.cli_killed);
    assert!(build_snapshots(CliKind::Codex, &rows).is_empty());
}

#[test]
fn ambiguous_desktop_executables_do_not_choose_an_arbitrary_path() {
    let rows = vec![
        row(
            10,
            None,
            "ChatGPT.exe",
            &["ChatGPT.exe"],
            Some("C:/first/ChatGPT.exe"),
        ),
        row(
            20,
            None,
            "ChatGPT.exe",
            &["ChatGPT.exe"],
            Some("C:/second/ChatGPT.exe"),
        ),
    ];
    let (result, _) = plan_kill(&rows, 1);
    assert!(result.desktop_killed);
    assert_eq!(result.desktop_executable, None);
}
