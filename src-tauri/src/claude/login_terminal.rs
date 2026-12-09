//! Opens an interactive Claude Code session for one local profile.
use std::path::{Path, PathBuf};
use std::process::Command;

#[tauri::command]
pub async fn open_claude_profile_terminal(config_dir: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let profile = validated_profile(&config_dir)?;
        launch_terminal(&profile)
    })
    .await
    .map_err(|_| "Could not start the Claude Code terminal task.".to_string())?
}

fn validated_profile(config_dir: &str) -> Result<PathBuf, String> {
    let profile = PathBuf::from(config_dir);
    if !profile.is_absolute() || !profile.is_dir() {
        return Err("This Claude Code profile folder is unavailable.".to_string());
    }
    Ok(profile)
}

#[cfg(target_os = "windows")]
fn launch_terminal(profile: &Path) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;
    let system_root = std::env::var_os("SystemRoot")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
    let powershell = system_root.join(r"System32\WindowsPowerShell\v1.0\powershell.exe");
    let mut cmd = windows_claude_command(&powershell, profile);
    cmd.creation_flags(CREATE_NEW_CONSOLE);
    if let Some(home) = crate::session::get_home_dir() {
        cmd.current_dir(home);
    }
    cmd.spawn()
        .map(|_| ())
        .map_err(|_| "Could not open PowerShell for this Claude Code profile.".to_string())
}

#[cfg(any(target_os = "windows", test))]
fn windows_claude_command(powershell: &Path, profile: &Path) -> Command {
    let mut cmd = Command::new(powershell);
    cmd.env("CLAUDE_CONFIG_DIR", profile)
        .env_remove("ANTHROPIC_API_KEY")
        .env_remove("ANTHROPIC_AUTH_TOKEN")
        .args(["-NoLogo", "-NoProfile", "-NoExit", "-Command", "& claude"]);
    cmd
}

#[cfg(target_os = "macos")]
fn launch_terminal(profile: &Path) -> Result<(), String> {
    // AppleScript receives the path as data and performs native shell quoting.
    const SCRIPT: &str = r#"on run argv
set profilePath to item 1 of argv
set commandText to "export CLAUDE_CONFIG_DIR=" & quoted form of profilePath & "; unset ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN; claude"
tell application "Terminal"
activate
do script commandText
end tell
end run"#;
    let result = Command::new("/usr/bin/osascript")
        .args(["-e", SCRIPT, "--"])
        .arg(profile)
        .output()
        .map_err(|_| "Could not open Terminal for this Claude Code profile.".to_string())?;
    if result.status.success() {
        return Ok(());
    }
    let message = "Could not open Terminal. Check macOS Automation permissions.";
    Err(message.into())
}

#[cfg(target_os = "linux")]
fn launch_terminal(profile: &Path) -> Result<(), String> {
    // Pass the config directory as a positional argument, not shell source.
    const SCRIPT: &str = r#"export CLAUDE_CONFIG_DIR="$1"
unset ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN
cd "$HOME" 2>/dev/null || :
claude
exec /bin/sh -i"#;
    let terminals: [(&str, &[&str]); 7] = [
        ("x-terminal-emulator", &["-e"]),
        ("gnome-terminal", &["--"]),
        ("konsole", &["-e"]),
        ("xfce4-terminal", &["-x"]),
        ("alacritty", &["-e"]),
        ("kitty", &[]),
        ("xterm", &["-e"]),
    ];
    for (terminal, flags) in terminals {
        if Command::new(terminal)
            .args(flags)
            .args(["/bin/sh", "-c", SCRIPT, "quotashift-claude"])
            .arg(profile)
            .spawn()
            .is_ok()
        {
            return Ok(());
        }
    }
    Err("No supported terminal emulator could be opened for this Claude Code profile.".to_string())
}

#[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
fn launch_terminal(_profile: &Path) -> Result<(), String> {
    Err("Opening a Claude Code terminal is unsupported on this platform.".to_string())
}

#[cfg(test)]
mod tests {
    use super::{validated_profile, windows_claude_command};
    use std::ffi::OsStr;
    use std::path::Path;

    #[test]
    fn accepts_a_real_absolute_profile_but_not_relative_or_missing_paths() {
        let existing = std::env::temp_dir();
        let valid = existing.to_str().expect("Unicode temp path");
        assert_eq!(validated_profile(valid).unwrap(), existing);
        assert!(validated_profile("relative/profile").is_err());
        assert!(validated_profile("").is_err());
    }

    #[test]
    fn windows_powershell_takes_the_selected_profile_only_as_environment_data() {
        let profile = Path::new(r"C:\Claude Profiles\QA & review!");
        let command = windows_claude_command(Path::new("powershell.exe"), profile);
        let args: Vec<_> = command.get_args().collect();
        assert_eq!(args.last(), Some(&OsStr::new("& claude")));
        assert!(args.iter().all(|value| *value != profile.as_os_str()));
        let value_for = |name: &str| {
            command
                .get_envs()
                .find(|(key, _)| *key == OsStr::new(name))
                .map(|(_, value)| value)
        };
        assert_eq!(
            value_for("CLAUDE_CONFIG_DIR"),
            Some(Some(profile.as_os_str()))
        );
        assert_eq!(value_for("ANTHROPIC_API_KEY"), Some(None));
        assert_eq!(value_for("ANTHROPIC_AUTH_TOKEN"), Some(None));
    }
}
