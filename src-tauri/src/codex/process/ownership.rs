//! Classify app-owned Codex helpers before treating a process as a standalone CLI.

use std::collections::HashMap;

use crate::system::cli_restore::snapshot::{basename, ProcRow};

use super::{is_codex_cli_process, is_codex_ide_extension_process};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Owner {
    Desktop,
    Extension,
    Cli,
    Unknown,
}

pub(crate) fn desktop_root(row: &ProcRow) -> bool {
    basename(&row.name) == "chatgpt"
        || row
            .exe
            .as_deref()
            .is_some_and(|path| basename(path) == "chatgpt")
}

fn extension_root(row: &ProcRow) -> bool {
    is_codex_ide_extension_process(&row.name, &row.args.join(" "))
}

fn app_server(row: &ProcRow) -> bool {
    row.args
        .iter()
        .skip(1)
        .any(|arg| matches!(arg.as_str(), "app-server" | "mcp-server" | "--app-server"))
}

fn bundled_helper(row: &ProcRow) -> bool {
    let path = row
        .exe
        .as_deref()
        .unwrap_or_default()
        .replace('\\', "/")
        .to_ascii_lowercase();
    path.contains("/chatgpt.app/contents/")
        || (path.contains("/windowsapps/openai.codex_") && path.contains("/app/resources/"))
}

pub(crate) fn owner(row: &ProcRow, by_pid: &HashMap<u32, &ProcRow>) -> Owner {
    if desktop_root(row) {
        return Owner::Desktop;
    }
    let cli = is_codex_cli_process(&row.name, &row.args.join(" "));
    let extension = extension_root(row);
    let helper = basename(&row.name).starts_with("chatgpt helper")
        || basename(&row.name).starts_with("codex-");
    if !cli && !extension && !helper {
        return Owner::Unknown;
    }

    // Follow intermediary shells/helpers, not just the direct parent. A PID whose
    // parent is newer than itself has a stale/reused parent identity.
    let mut child = row;
    for _ in 0..32 {
        let Some(parent) = child.parent.and_then(|pid| by_pid.get(&pid)).copied() else {
            break;
        };
        if parent.pid == child.pid || parent.started_at > child.started_at {
            break;
        }
        if desktop_root(parent) {
            return Owner::Desktop;
        }
        if extension_root(parent) {
            return Owner::Extension;
        }
        child = parent;
    }
    if extension {
        return Owner::Extension;
    }
    if cli && !app_server(row) && !bundled_helper(row) {
        return Owner::Cli;
    }
    // An orphaned app-server or bundled helper must not be resumed as a new CLI.
    Owner::Unknown
}
