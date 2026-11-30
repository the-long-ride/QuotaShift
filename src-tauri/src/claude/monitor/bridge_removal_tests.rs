use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use super::bridge::{
    previous_command_for_dir_at, previous_status_line_path_for_dir_at,
    remove_claude_statusline_bridge_for_dir_with, PREVIOUS_STATUS_LINE_FILE,
};

fn temp_root(label: &str) -> PathBuf {
    let suffix = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let root = std::env::temp_dir().join(format!(
        "quotashift-claude-bridge-remove-{label}-{}-{suffix}",
        std::process::id()
    ));
    let _ = fs::remove_dir_all(&root);
    fs::create_dir_all(&root).unwrap();
    root
}

const BRIDGE_COMMAND: &str = "powershell -NoProfile -Command \"& 'C:/QuotaShift/quotashift.exe' --claude-statusline-bridge\"";

fn read_settings_json(dir: &Path) -> serde_json::Value {
    serde_json::from_str(&fs::read_to_string(dir.join("settings.json")).unwrap()).unwrap()
}

#[test]
fn removing_the_bridge_restores_the_previous_status_line_per_profile() {
    let root = temp_root("per-profile-remove");
    let home = root.join("home");
    let qs_dir = home.join(".quotashift");
    let profile = qs_dir.join("claude-profiles").join("work");
    fs::create_dir_all(&profile).unwrap();
    let settings = serde_json::json!({
        "theme": "dark",
        "statusLine": { "type": "command", "command": BRIDGE_COMMAND, "padding": 1 }
    });
    fs::write(profile.join("settings.json"), settings.to_string()).unwrap();
    let previous_path = previous_status_line_path_for_dir_at(&qs_dir, &profile);
    fs::create_dir_all(previous_path.parent().unwrap()).unwrap();
    fs::write(
        &previous_path,
        r#"{"type":"command","command":"work-status.sh","padding":1}"#,
    )
    .unwrap();

    assert!(remove_claude_statusline_bridge_for_dir_with(&profile, &home, &qs_dir).unwrap());

    let saved = read_settings_json(&profile);
    assert_eq!(
        saved
            .pointer("/statusLine/command")
            .and_then(|v| v.as_str()),
        Some("work-status.sh")
    );
    assert_eq!(saved.get("theme").and_then(|v| v.as_str()), Some("dark"));
    assert!(!previous_path.exists());
    assert_eq!(previous_command_for_dir_at(&qs_dir, &profile, &home), None);
    // Nothing left to remove, so a second pass leaves the file alone.
    assert!(!remove_claude_statusline_bridge_for_dir_with(&profile, &home, &qs_dir).unwrap());

    let _ = fs::remove_dir_all(&root);
}

#[test]
fn removing_the_bridge_drops_the_status_line_when_nothing_was_replaced() {
    let root = temp_root("remove-without-previous");
    let home = root.join("home");
    let qs_dir = home.join(".quotashift");
    let profile = qs_dir.join("claude-profiles").join("fresh");
    fs::create_dir_all(&profile).unwrap();
    let settings = serde_json::json!({
        "theme": "dark",
        "statusLine": { "type": "command", "command": BRIDGE_COMMAND }
    });
    fs::write(profile.join("settings.json"), settings.to_string()).unwrap();

    assert!(remove_claude_statusline_bridge_for_dir_with(&profile, &home, &qs_dir).unwrap());

    let saved = read_settings_json(&profile);
    assert!(saved.get("statusLine").is_none());
    assert_eq!(saved.get("theme").and_then(|v| v.as_str()), Some("dark"));

    let _ = fs::remove_dir_all(&root);
}

#[test]
fn removing_the_bridge_never_touches_a_users_own_status_line() {
    let root = temp_root("remove-user-owned");
    let home = root.join("home");
    let qs_dir = home.join(".quotashift");
    let profile = home.join(".claude");
    fs::create_dir_all(&profile).unwrap();
    let original = r#"{"statusLine":{"type":"command","command":"my-status.sh"}}"#;
    fs::write(profile.join("settings.json"), original).unwrap();

    assert!(!remove_claude_statusline_bridge_for_dir_with(&profile, &home, &qs_dir).unwrap());
    assert_eq!(
        fs::read_to_string(profile.join("settings.json")).unwrap(),
        original
    );

    let _ = fs::remove_dir_all(&root);
}

#[test]
fn default_profile_removal_falls_back_to_the_legacy_previous_file() {
    let root = temp_root("default-compat-remove");
    let home = root.join("home");
    let qs_dir = home.join(".quotashift");
    let default_dir = home.join(".claude");
    fs::create_dir_all(&default_dir).unwrap();
    fs::create_dir_all(&qs_dir).unwrap();
    let settings = serde_json::json!({
        "statusLine": { "type": "command", "command": BRIDGE_COMMAND }
    });
    fs::write(default_dir.join("settings.json"), settings.to_string()).unwrap();
    let legacy = qs_dir.join(PREVIOUS_STATUS_LINE_FILE);
    fs::write(
        &legacy,
        r#"{"type":"command","command":"legacy-status.sh"}"#,
    )
    .unwrap();

    assert!(remove_claude_statusline_bridge_for_dir_with(&default_dir, &home, &qs_dir).unwrap());

    assert_eq!(
        read_settings_json(&default_dir)
            .pointer("/statusLine/command")
            .and_then(|v| v.as_str()),
        Some("legacy-status.sh")
    );
    assert!(!legacy.exists());

    let _ = fs::remove_dir_all(&root);
}
