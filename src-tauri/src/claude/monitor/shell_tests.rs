use super::shell::{run_previous_statusline_command, run_previous_statusline_command_with_timeout};
use std::path::PathBuf;
use std::process::Command;
#[cfg(target_os = "windows")]
use std::sync::Mutex;
use std::time::{Duration, Instant};

// PowerShell startup can dominate short test deadlines on shared Windows runners.
// Serialize these fixtures and give startup time only where the command must
// execute its script before the test can check the result.
#[cfg(target_os = "windows")]
static POWERSHELL_FIXTURE: Mutex<()> = Mutex::new(());
#[cfg(target_os = "windows")]
const POWERSHELL_FIXTURE_TIMEOUT: Duration = Duration::from_secs(15);

fn pid_file(name: &str) -> PathBuf {
    let path = std::env::temp_dir().join(format!(
        "quotashift-bridge-{}-{name}.pid",
        std::process::id()
    ));
    let _ = std::fs::remove_file(&path);
    path
}

fn read_pid(path: &PathBuf) -> u32 {
    let raw = std::fs::read_to_string(path).expect("chained command wrote its pid");
    let _ = std::fs::remove_file(path);
    raw.trim_start_matches('\u{feff}')
        .trim()
        .parse()
        .expect("pid")
}

fn process_is_alive(pid: u32) -> bool {
    #[cfg(target_os = "windows")]
    {
        let output = Command::new("tasklist")
            .args(["/FI", &format!("PID eq {pid}"), "/NH", "/FO", "CSV"])
            .output()
            .expect("tasklist");
        String::from_utf8_lossy(&output.stdout).contains(&format!("\"{pid}\""))
    }
    #[cfg(not(target_os = "windows"))]
    {
        Command::new("kill")
            .args(["-0", &pid.to_string()])
            .status()
            .is_ok_and(|status| status.success())
    }
}

fn wait_until_gone(pid: u32) -> bool {
    let until = Instant::now() + Duration::from_secs(3);
    while Instant::now() < until {
        if !process_is_alive(pid) {
            return true;
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    !process_is_alive(pid)
}

/// A previous statusLine saved as `powershell -Command "..."` must run, not be
/// echoed back: cmd.exe does not understand `\"`, so the command line has to
/// reach it unescaped.
#[cfg(target_os = "windows")]
#[test]
fn keeps_inner_quotes_of_powershell_command() {
    let _fixture = POWERSHELL_FIXTURE.lock().unwrap_or_else(|e| e.into_inner());
    let command = "powershell -NoProfile -NonInteractive -Command \"& { 'quotashift' + '-ok' } | Write-Output\"";
    let output =
        run_previous_statusline_command_with_timeout(command, "{}", POWERSHELL_FIXTURE_TIMEOUT)
            .unwrap();
    assert_eq!(output.trim(), "quotashift-ok");
}

// Reuse the native test executable as an EOF-sensitive echo process. This keeps
// the stdin/quoting assertion independent of PowerShell startup and its $input
// adapter on shared runners; the separate PowerShell quoting test stays intact.
#[cfg(target_os = "windows")]
#[test]
fn forwards_stdin_to_quoted_command() {
    let executable = std::env::current_exe().expect("test executable path");
    let command = format!(
        "\"{}\" --exact claude::monitor::shell_tests::statusline_stdin_child --ignored --nocapture --test-threads=1",
        executable.display()
    );
    let payload = r#"{"session_id":"s1"}"#;
    let output =
        run_previous_statusline_command_with_timeout(&command, payload, POWERSHELL_FIXTURE_TIMEOUT)
            .unwrap();
    let expected = format!("STATUSLINE_STDIN:{payload}");
    assert!(output.lines().any(|line| line == expected));
}

#[cfg(target_os = "windows")]
#[test]
#[ignore = "subprocess fixture for forwards_stdin_to_quoted_command"]
fn statusline_stdin_child() {
    use std::io::{IsTerminal, Read};

    let mut stdin = std::io::stdin();
    assert!(!stdin.is_terminal(), "fixture requires piped stdin");
    let mut received = String::new();
    stdin.read_to_string(&mut received).expect("read until EOF");
    // Serial libtest prints the test name before executing this fixture.
    println!("\nSTATUSLINE_STDIN:{received}");
}

#[test]
fn prints_stdout_of_a_successful_command() {
    let output = run_previous_statusline_command("echo quotashift-ok", "{}").unwrap();
    assert_eq!(output.trim(), "quotashift-ok");
}

#[test]
fn non_zero_exit_yields_no_output() {
    let result = run_previous_statusline_command("echo partial && exit 3", "{}");
    assert!(result.unwrap_err().contains("exited unsuccessfully"));
}

/// A chained statusLine command that never exits must not keep the bridge alive, and
/// what it started must be killed: Claude Code starts a new bridge on every refresh.
#[test]
fn kills_the_process_tree_of_a_command_that_hangs() {
    #[cfg(target_os = "windows")]
    let _fixture = POWERSHELL_FIXTURE.lock().unwrap_or_else(|e| e.into_inner());
    #[cfg(target_os = "windows")]
    let timeout = POWERSHELL_FIXTURE_TIMEOUT;
    #[cfg(not(target_os = "windows"))]
    let timeout = Duration::from_secs(3);
    let file = pid_file("hang");
    #[cfg(target_os = "windows")]
    let command = format!(
        "powershell -NoProfile -NonInteractive -Command \"[IO.File]::WriteAllText('{}', [string]$PID); Start-Sleep -Seconds 60\"",
        file.to_string_lossy().replace('\'', "''")
    );
    #[cfg(not(target_os = "windows"))]
    let command = format!("sleep 30 & echo $! > '{}'; wait", file.display());

    let started = Instant::now();
    let result = run_previous_statusline_command_with_timeout(&command, "{}", timeout);
    assert!(result
        .unwrap_err()
        .contains(&format!("did not finish within {}s", timeout.as_secs())));
    assert!(started.elapsed() < timeout + Duration::from_secs(5));
    assert!(
        wait_until_gone(read_pid(&file)),
        "chained process was left running"
    );
}

/// The shell can exit while a background process it started still holds stdout open;
/// reading stdout must stay inside the deadline.
#[test]
fn stdout_held_by_a_background_process_stays_within_the_deadline() {
    #[cfg(target_os = "windows")]
    let _fixture = POWERSHELL_FIXTURE.lock().unwrap_or_else(|e| e.into_inner());
    #[cfg(target_os = "windows")]
    let command = "start /b powershell -NoProfile -NonInteractive -Command Start-Sleep -Seconds 8";
    #[cfg(not(target_os = "windows"))]
    let command = "sleep 30 &";

    let started = Instant::now();
    let result =
        run_previous_statusline_command_with_timeout(command, "{}", Duration::from_secs(2));
    assert!(result.unwrap_err().contains("did not finish within 2s"));
    assert!(started.elapsed() < Duration::from_secs(6));
}

/// A command that never reads stdin must not block the bridge on a large payload.
#[test]
fn large_payload_to_a_command_that_ignores_stdin_stays_within_the_deadline() {
    #[cfg(target_os = "windows")]
    let _fixture = POWERSHELL_FIXTURE.lock().unwrap_or_else(|e| e.into_inner());
    let payload = format!("{{\"pad\":\"{}\"}}", "x".repeat(1 << 20));
    #[cfg(target_os = "windows")]
    let command = "powershell -NoProfile -NonInteractive -Command \"Start-Sleep -Seconds 30\"";
    #[cfg(not(target_os = "windows"))]
    let command = "sleep 30";

    let started = Instant::now();
    let result =
        run_previous_statusline_command_with_timeout(command, &payload, Duration::from_secs(2));
    assert!(result.is_err());
    assert!(started.elapsed() < Duration::from_secs(6));
}
