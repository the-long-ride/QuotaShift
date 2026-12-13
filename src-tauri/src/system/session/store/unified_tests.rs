use serde_json::Value;
use std::fs;

use super::unified::{
    build_keyring_payload, parse_keyring_secret, set_unified_session_flag_at,
    UNIFIED_SESSION_FLAG_FILENAME,
};

#[test]
fn unified_flag_helper_creates_and_removes_marker_file() {
    let dir = std::env::temp_dir().join(format!("qs-unified-flag-{}", std::process::id()));
    let flag = dir.join(".gemini").join(UNIFIED_SESSION_FLAG_FILENAME);
    let _ = fs::remove_dir_all(&dir);

    assert!(!flag.exists());
    set_unified_session_flag_at(&flag, true).unwrap();
    assert!(flag.exists());
    set_unified_session_flag_at(&flag, false).unwrap();
    assert!(!flag.exists());
    set_unified_session_flag_at(&flag, false).unwrap();

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn parse_keyring_secret_reads_unified_flag_and_id_token_email_fallback() {
    let secret = r#"{"token":{"access_token":"acc","refresh_token":"ref"},"auth_method":"consumer","unified":true,"id_token_email":"unified@example.test"}"#;
    let parsed = parse_keyring_secret(secret, true).unwrap().unwrap();
    assert_eq!(parsed["antigravityUnifiedStateSync.oauthToken"], "acc");
    assert_eq!(parsed["antigravity.refreshToken"], "ref");
    assert_eq!(parsed["antigravity.unified"], true);
    assert_eq!(
        parsed["antigravityUnifiedStateSync.userStatus"],
        r#"{"userInfo":{"email":"unified@example.test"}}"#
    );
}

#[test]
fn build_keyring_payload_sets_and_clears_unified_fields() {
    let unified_json = build_keyring_payload(
        Some(r#"{"writer_id":"w1","id_token":"old.jwt.tok"}"#),
        "acc-1",
        Some("ref-1"),
        None,
        Some("user@example.test"),
        Some("consumer"),
        true,
        "2026-12-13T16:00:00Z",
    );
    let parsed: Value = serde_json::from_str(&unified_json).unwrap();
    assert_eq!(parsed["unified"], true);
    assert_eq!(parsed["auth_method"], "consumer");
    assert_eq!(parsed["id_token_email"], "user@example.test");
    assert_eq!(parsed["writer_id"], "w1");
    assert!(parsed.get("id_token").is_none());

    let legacy_json = build_keyring_payload(
        Some(&unified_json),
        "acc-2",
        None,
        None,
        Some("other@example.test"),
        None,
        false,
        "2026-12-13T17:00:00Z",
    );
    let legacy: Value = serde_json::from_str(&legacy_json).unwrap();
    assert!(legacy.get("unified").is_none());
    assert_eq!(legacy["id_token_email"], "other@example.test");
    assert!(legacy["token"].get("refresh_token").is_none());
}
