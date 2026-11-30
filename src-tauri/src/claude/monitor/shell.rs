//! Runs the user's previous Claude Code `statusLine` command for the QuotaShift bridge.
//!
//! Claude Code starts a new bridge process for every statusLine refresh. A chained command
//! that never exits would keep each bridge alive, so every blocking step (writing stdin,
//! waiting for the shell, reading stdout) shares one deadline, and the whole process tree
//! is killed when it passes.

use std::io::{Read, Write};
#[cfg(not(target_os = "windows"))]
use std::os::unix::process::CommandExt;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::thread;
use std::time::{Duration, Instant};

/// How long a chained statusLine command may run before it is killed.
pub const PREVIOUS_COMMAND_TIMEOUT: Duration = Duration::from_secs(5);
/// Hard limit for one bridge process, including reading stdin.
pub const BRIDGE_MAX_RUNTIME: Duration = Duration::from_secs(10);
/// Win32 `CREATE_NO_WINDOW`: start console children without flashing a window.
#[cfg(target_os = "windows")]
pub(crate) const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const POLL_INTERVAL: Duration = Duration::from_millis(25);
/// Extra time to drain stdout once the shell has exited right at the deadline.
const STDOUT_DRAIN_GRACE: Duration = Duration::from_millis(250);

/// PID of the chained shell still running, so the bridge watchdog can kill its tree.
static ACTIVE_CHILD_PID: AtomicU32 = AtomicU32::new(0);

fn spawn_shell(command: &str) -> Result<Child, String> {
    // Hand the command line to cmd.exe verbatim. `.arg()` would escape inner
    // quotes as `\"`, which cmd.exe passes through, so a saved
    // `powershell -Command "..."` would print its script instead of running
    // it. With `/S`, cmd.exe strips only the outer quote pair added here.
    #[cfg(target_os = "windows")]
    let child = Command::new("cmd")
        .args(["/D", "/S", "/C"])
        .raw_arg(format!("\"{command}\""))
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn();

    // Its own process group, so a timeout can kill pipelines and background jobs too.
    #[cfg(not(target_os = "windows"))]
    let child = Command::new("sh")
        .args(["-lc", command])
        .process_group(0)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn();

    child.map_err(|error| {
        format!("Failed to start previous Claude Code statusLine command: {error}")
    })
}

/// Kills the shell started by [`spawn_shell`] and everything it started.
///
/// Windows walks the live tree (`cmd` -> `powershell` -> the tool); a grandchild whose
/// parent already exited is not reachable this way. Unix signals the whole process group.
fn kill_process_tree(pid: u32) {
    #[cfg(target_os = "windows")]
    let mut killer = Command::new("taskkill");
    #[cfg(target_os = "windows")]
    killer
        .args(["/F", "/T", "/PID", &pid.to_string()])
        .creation_flags(CREATE_NO_WINDOW);

    #[cfg(not(target_os = "windows"))]
    let mut killer = Command::new("kill");
    #[cfg(not(target_os = "windows"))]
    killer.args(["-KILL", "--", &format!("-{pid}")]);

    let _ = killer
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}

fn stop_child(child: &mut Child) {
    ACTIVE_CHILD_PID.store(0, Ordering::SeqCst);
    kill_process_tree(child.id());
    let _ = child.kill();
    let _ = child.wait();
}

fn timed_out(child: &mut Child, timeout: Duration) -> String {
    stop_child(child);
    format!(
        "Previous Claude Code statusLine command did not finish within {}s",
        timeout.as_secs()
    )
}

pub(crate) fn run_previous_statusline_command_with_timeout(
    command: &str,
    input: &str,
    timeout: Duration,
) -> Result<String, String> {
    let deadline = Instant::now() + timeout;
    let mut child = spawn_shell(command)?;
    ACTIVE_CHILD_PID.store(child.id(), Ordering::SeqCst);

    // Read stdout on its own thread so a full pipe cannot block the deadline loop.
    let (stdout_tx, stdout_rx) = mpsc::channel();
    if let Some(mut stdout) = child.stdout.take() {
        thread::spawn(move || {
            let mut buffer = Vec::new();
            let _ = stdout.read_to_end(&mut buffer);
            let _ = stdout_tx.send(buffer);
        });
    }

    // Write stdin on its own thread too: a command that never reads it would otherwise
    // block `write_all` once the payload outgrows the pipe buffer. Dropping the handle
    // when the thread ends sends EOF.
    if let Some(mut stdin) = child.stdin.take() {
        let payload = input.to_owned();
        thread::spawn(move || {
            let _ = stdin.write_all(payload.as_bytes());
        });
    }

    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) if Instant::now() >= deadline => return Err(timed_out(&mut child, timeout)),
            Ok(None) => thread::sleep(POLL_INTERVAL),
            Err(error) => {
                stop_child(&mut child);
                return Err(format!(
                    "Failed to wait for previous Claude Code statusLine command: {error}"
                ));
            }
        }
    };

    // A background process the shell left behind may still hold stdout open.
    let drain = deadline
        .saturating_duration_since(Instant::now())
        .max(STDOUT_DRAIN_GRACE);
    let stdout = match stdout_rx.recv_timeout(drain) {
        Ok(buffer) => buffer,
        Err(RecvTimeoutError::Disconnected) => Vec::new(),
        Err(RecvTimeoutError::Timeout) => return Err(timed_out(&mut child, timeout)),
    };
    ACTIVE_CHILD_PID.store(0, Ordering::SeqCst);

    if !status.success() {
        return Err("Previous Claude Code statusLine command exited unsuccessfully".to_string());
    }
    Ok(String::from_utf8_lossy(&stdout).to_string())
}

pub(crate) fn run_previous_statusline_command(
    command: &str,
    input: &str,
) -> Result<String, String> {
    run_previous_statusline_command_with_timeout(command, input, PREVIOUS_COMMAND_TIMEOUT)
}

/// Ends this bridge process after [`BRIDGE_MAX_RUNTIME`], whatever it is waiting on,
/// killing a chained command that is still running first.
pub(crate) fn start_bridge_watchdog() {
    thread::spawn(|| {
        thread::sleep(BRIDGE_MAX_RUNTIME);
        let pid = ACTIVE_CHILD_PID.swap(0, Ordering::SeqCst);
        if pid != 0 {
            kill_process_tree(pid);
        }
        eprintln!(
            "QuotaShift statusLine bridge stopped after {}s",
            BRIDGE_MAX_RUNTIME.as_secs()
        );
        std::process::exit(0);
    });
}
