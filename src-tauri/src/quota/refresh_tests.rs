use super::{
    build_refresh_attempts, is_invalid_grant, normalize_refresh_response, refresh_failure_kind,
    RefreshFailureKind,
};
use serde_json::json;

const CONSUMER: &str = "1071006060-consumer.apps.googleusercontent.com";
const ENTERPRISE: &str = "8843549190-enterprise.apps.googleusercontent.com";

#[test]
fn only_google_invalid_grant_can_confirm_a_rejected_refresh_token() {
    let invalid_grant = r#"{"error":"invalid_grant"}"#;
    assert!(is_invalid_grant(
        reqwest::StatusCode::BAD_REQUEST,
        invalid_grant
    ));
    assert!(!is_invalid_grant(
        reqwest::StatusCode::SERVICE_UNAVAILABLE,
        invalid_grant
    ));
    assert!(!is_invalid_grant(
        reqwest::StatusCode::BAD_REQUEST,
        "invalid_grant"
    ));
    assert!(!is_invalid_grant(
        reqwest::StatusCode::BAD_REQUEST,
        r#"{"error":"invalid_client"}"#
    ));
    assert_eq!(
        refresh_failure_kind(true, false),
        RefreshFailureKind::Rejected
    );
    assert_eq!(
        refresh_failure_kind(false, false),
        RefreshFailureKind::Unavailable
    );
    assert_eq!(
        refresh_failure_kind(false, true),
        RefreshFailureKind::Rejected
    );
}

#[test]
fn skips_empty_enterprise_client_id_and_uses_valid_consumer_fallback() {
    let attempts = build_refresh_attempts(
        Some("enterprise"),
        String::new(),
        CONSUMER.to_string(),
        "consumer-secret".to_string(),
        String::new(),
        String::new(),
    );

    assert_eq!(attempts.len(), 1);
    assert_eq!(attempts[0].name, "consumer");
    assert_eq!(attempts[0].client_id, CONSUMER);
}

#[test]
fn enterprise_auth_prefers_enterprise_credentials_when_available() {
    let attempts = build_refresh_attempts(
        Some("enterprise"),
        String::new(),
        CONSUMER.to_string(),
        "consumer-secret".to_string(),
        ENTERPRISE.to_string(),
        "enterprise-secret".to_string(),
    );

    assert_eq!(attempts[0].name, "enterprise");
    assert_eq!(attempts[0].client_id, ENTERPRISE);
    assert_eq!(
        attempts[0].client_secret.as_deref(),
        Some("enterprise-secret")
    );
}

#[test]
fn unified_auth_prefers_enterprise_credentials_without_relabeling_consumer() {
    let attempts = build_refresh_attempts(
        Some("unified"),
        String::new(),
        CONSUMER.to_string(),
        "consumer-secret".to_string(),
        ENTERPRISE.to_string(),
        "enterprise-secret".to_string(),
    );

    assert_eq!(attempts[0].name, "enterprise");

    let mut payload = json!({
        "access_token": "tok",
        "scope": "https://www.googleapis.com/auth/flexible-api"
    });
    normalize_refresh_response(&mut payload, "enterprise", Some("consumer"), None);
    assert_eq!(payload["authMethod"], "consumer");
    assert_eq!(payload["unified"], true);
}

#[test]
fn invalid_client_ids_are_never_emitted() {
    let attempts = build_refresh_attempts(
        None,
        "not-a-google-client".to_string(),
        " ".to_string(),
        "secret".to_string(),
        String::new(),
        String::new(),
    );

    assert!(attempts.is_empty());
}
