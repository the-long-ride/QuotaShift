use serde_json::Value;

const CLOUDCODE_USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct OAuthRefreshAttempt {
    pub name: &'static str,
    pub client_id: String,
    pub client_secret: Option<String>,
}

fn normalize_client_id(value: String) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() || !trimmed.ends_with(".apps.googleusercontent.com") {
        return None;
    }
    Some(trimmed.to_string())
}

fn normalize_secret(value: String) -> Option<String> {
    let trimmed = value.trim();
    (!trimmed.is_empty()).then(|| trimmed.to_string())
}

fn push_attempt(
    attempts: &mut Vec<OAuthRefreshAttempt>,
    name: &'static str,
    client_id: String,
    client_secret: Option<String>,
) {
    let Some(client_id) = normalize_client_id(client_id) else {
        return;
    };
    if attempts
        .iter()
        .any(|attempt| attempt.client_id == client_id)
    {
        return;
    }
    attempts.push(OAuthRefreshAttempt {
        name,
        client_id,
        client_secret: client_secret.and_then(normalize_secret),
    });
}

pub(crate) fn build_refresh_attempts(
    auth_method: Option<&str>,
    original_client_id: String,
    consumer_client_id: String,
    consumer_client_secret: String,
    enterprise_client_id: String,
    enterprise_client_secret: String,
) -> Vec<OAuthRefreshAttempt> {
    let mut attempts = Vec::new();
    let original = ("original", original_client_id, None);
    let consumer = ("consumer", consumer_client_id, Some(consumer_client_secret));
    let enterprise = (
        "enterprise",
        enterprise_client_id,
        Some(enterprise_client_secret),
    );

    let ordered = match auth_method {
        Some("enterprise") => [enterprise, original, consumer],
        Some("original") => [original, consumer, enterprise],
        _ => [consumer, original, enterprise],
    };

    for (name, client_id, client_secret) in ordered {
        push_attempt(&mut attempts, name, client_id, client_secret);
    }
    attempts
}

pub(crate) async fn do_refresh_antigravity_token(
    refresh_token: &str,
    auth_method: Option<&str>,
) -> Result<Value, RefreshFailureKind> {
    crate::log_eprintln!(
        "[quota] do_refresh_antigravity_token called, auth_method={:?}, refresh_token.len={}",
        auth_method,
        refresh_token.len()
    );
    const GOOGLE_TOKEN_URL: &str = "https://oauth2.googleapis.com/token";

    let client = crate::http_client::shared_client();

    let attempts = build_refresh_attempts(
        auth_method,
        crate::secrets::AG_ORIGINAL_CLIENT_ID.to_string(),
        crate::credential_store::consumer_client_id(),
        crate::credential_store::consumer_client_secret(),
        crate::credential_store::enterprise_client_id(),
        crate::credential_store::enterprise_client_secret(),
    );
    let mut known_client_rejected = false;
    let mut all_clients_rejected = !attempts.is_empty();
    for attempt in attempts {
        crate::log_eprintln!(
            "[quota] refresh attempt: name={}, has_secret={}",
            attempt.name,
            attempt.client_secret.is_some()
        );
        let mut params = vec![
            ("grant_type", "refresh_token".to_string()),
            ("refresh_token", refresh_token.to_string()),
            ("client_id", attempt.client_id.clone()),
        ];
        if let Some(secret) = attempt.client_secret.as_ref() {
            params.push(("client_secret", secret.clone()));
        }

        // Do not send a narrower `scope` on refresh. Google refresh tokens
        // retain the scopes granted during the original Antigravity OAuth
        // consent flow; requesting only cloud-platform here can discard the
        // extra Antigravity scopes needed by Cloud Code endpoints.
        let res = client
            .post(GOOGLE_TOKEN_URL)
            .header(reqwest::header::USER_AGENT, CLOUDCODE_USER_AGENT)
            .timeout(std::time::Duration::from_secs(15))
            .form(&params)
            .send()
            .await;

        match res {
            Ok(resp) => {
                let status = resp.status();
                let text = resp.text().await.unwrap_or_default();
                if status.is_success() {
                    if let Ok(mut json) = serde_json::from_str::<Value>(&text) {
                        if json["access_token"]
                            .as_str()
                            .is_some_and(|token| !token.trim().is_empty())
                        {
                            json["authMethod"] = serde_json::json!(attempt.name);
                            return Ok(json);
                        }
                    }
                }
                let rejected = is_invalid_grant(status, &text);
                known_client_rejected |= rejected && auth_method == Some(attempt.name);
                all_clients_rejected &= rejected;
                crate::log_eprintln!(
                    "[quota] refresh {} failed ({}), invalid_grant={}",
                    attempt.name,
                    status,
                    rejected
                );
            }
            Err(error) => {
                all_clients_rejected = false;
                crate::log_eprintln!(
                    "[quota] refresh {} request failed, timeout={}",
                    attempt.name,
                    error.is_timeout()
                );
            }
        }
    }
    Err(refresh_failure_kind(
        known_client_rejected,
        all_clients_rejected,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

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

    const CONSUMER: &str = "1071006060-consumer.apps.googleusercontent.com";
    const ENTERPRISE: &str = "8843549190-enterprise.apps.googleusercontent.com";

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
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum RefreshFailureKind {
    Rejected,
    Unavailable,
}

impl std::fmt::Display for RefreshFailureKind {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(match self {
            Self::Rejected => "Antigravity sign-in expired. Sign in again to refresh quotas.",
            Self::Unavailable => "Antigravity sign-in verification is temporarily unavailable.",
        })
    }
}

pub(super) fn is_invalid_grant(status: reqwest::StatusCode, body: &str) -> bool {
    status == reqwest::StatusCode::BAD_REQUEST
        && serde_json::from_str::<serde_json::Value>(body)
            .ok()
            .and_then(|value| {
                value["error"]
                    .as_str()
                    .map(|error| error == "invalid_grant")
            })
            .unwrap_or(false)
}

pub(super) fn refresh_failure_kind(
    known_client_rejected: bool,
    all_clients_rejected: bool,
) -> RefreshFailureKind {
    if known_client_rejected || all_clients_rejected {
        RefreshFailureKind::Rejected
    } else {
        RefreshFailureKind::Unavailable
    }
}
