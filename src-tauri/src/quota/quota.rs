use crate::parser::parse_full_status;
use crate::quota::refresh::do_refresh_antigravity_token;
use crate::types::FullStatus;
use serde_json::Value;

const PROACTIVE_REFRESH_BEFORE_EXPIRY_SECS: i64 = 300; // 5 minutes before expiry

fn b64_decode_url_safe(input: &str) -> Option<Vec<u8>> {
    let b64 = input.replace('-', "+").replace('_', "/");
    let pad_len = (4 - (b64.len() % 4)) % 4;
    let padded = b64 + &"=".repeat(pad_len);
    use base64::Engine;
    base64::engine::general_purpose::STANDARD
        .decode(padded.as_bytes())
        .ok()
}

fn extract_jwt_exp(access_token: &str) -> Option<i64> {
    let parts: Vec<&str> = access_token.splitn(3, '.').collect();
    if parts.len() < 2 {
        return None;
    }
    let decoded = b64_decode_url_safe(parts[1])?;
    let json: Value = serde_json::from_slice(&decoded).ok()?;
    json.get("exp").and_then(|v| v.as_i64())
}

static OPAQUE_TOKEN_EXPIRY: std::sync::OnceLock<
    std::sync::Mutex<std::collections::HashMap<String, i64>>,
> = std::sync::OnceLock::new();

fn opaque_expiry_map() -> &'static std::sync::Mutex<std::collections::HashMap<String, i64>> {
    OPAQUE_TOKEN_EXPIRY.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()))
}

pub(crate) fn record_opaque_token_expiry(access_token: &str, expires_at_unix: i64) {
    let trimmed = access_token.trim();
    if trimmed.is_empty() {
        return;
    }
    if let Ok(mut map) = opaque_expiry_map().lock() {
        if map.len() >= 256 {
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_secs() as i64;
            map.retain(|_, exp| *exp > now);
            if map.len() >= 256 {
                map.clear();
            }
        }
        map.insert(trimmed.to_string(), expires_at_unix);
    }
}

fn opaque_token_exp(access_token: &str) -> Option<i64> {
    let trimmed = access_token.trim();
    if trimmed.is_empty() {
        return None;
    }
    opaque_expiry_map()
        .lock()
        .ok()
        .and_then(|map| map.get(trimmed).copied())
}

pub(crate) fn is_token_near_expiry(access_token: &str) -> bool {
    if let Some(exp) = extract_jwt_exp(access_token).or_else(|| opaque_token_exp(access_token)) {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs() as i64;
        exp - now < PROACTIVE_REFRESH_BEFORE_EXPIRY_SECS
    } else {
        false
    }
}

pub async fn refresh_antigravity_token(
    refresh_token: String,
    auth_method: Option<String>,
) -> Result<serde_json::Value, String> {
    do_refresh_antigravity_token(&refresh_token, auth_method.as_deref())
        .await
        .map_err(|error| error.to_string())
}

pub(crate) async fn fetch_full_status_internal() -> Result<FullStatus, String> {
    use crate::process::{
        query_server, query_server_https, scan_ports, scan_processes, ProcessKind,
    };
    use crate::types::{AntigravityQuotaAccuracy, AntigravityQuotaSource};

    let procs = scan_processes();
    let mut best_status: Option<FullStatus> = None;

    for proc in procs {
        let ports = scan_ports(proc.pid);
        for port in ports {
            let https_res = query_server_https(
                port,
                &proc.token,
                "/exa.language_server_pb.LanguageServerService/GetUserStatus",
                serde_json::json!({
                    "ideName": "antigravity",
                    "extensionName": "antigravity",
                    "locale": "en",
                    "ideVersion": "unknown"
                }),
            )
            .await;

            let (raw_data_opt, is_http) = match https_res {
                Ok(data) => (Some(data), false),
                Err(e) if e.starts_with("APP_ERR:") => (None, false),
                Err(_) => {
                    let http_data = query_server(
                        port,
                        &proc.token,
                        "/exa.language_server_pb.LanguageServerService/GetUserStatus",
                    )
                    .await
                    .ok();
                    let is_h = http_data.is_some();
                    (http_data, is_h)
                }
            };

            if let Some(raw_data) = raw_data_opt {
                let raw_quota_summary = if is_http {
                    query_server(
                        port,
                        &proc.token,
                        "/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary",
                    )
                    .await
                    .ok()
                } else {
                    query_server_https(
                        port,
                        &proc.token,
                        "/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary",
                        serde_json::json!({
                            "ideName": "antigravity",
                            "extensionName": "antigravity",
                            "locale": "en",
                            "ideVersion": "unknown"
                        }),
                    )
                    .await
                    .ok()
                };

                if let Ok(mut status) = parse_full_status(
                    raw_data,
                    raw_quota_summary.unwrap_or(serde_json::Value::Null),
                ) {
                    status.source = Some(match proc.kind {
                        ProcessKind::App => AntigravityQuotaSource::AppLocal,
                        ProcessKind::Cli => AntigravityQuotaSource::AgyLocal,
                        ProcessKind::Ide => AntigravityQuotaSource::IdeLocal,
                    });

                    let has_weekly = status.quotas.iter().any(|q| q.weekly_percent.is_some());
                    if has_weekly {
                        status.accuracy = Some(AntigravityQuotaAccuracy::ExactGrouped);
                    } else {
                        status.accuracy = Some(AntigravityQuotaAccuracy::SessionOnly);
                    }

                    if status.accuracy == Some(AntigravityQuotaAccuracy::ExactGrouped) {
                        return Ok(status);
                    }
                    if best_status.is_none() {
                        best_status = Some(status);
                    }
                }
            }
        }
    }

    if let Some(status) = best_status {
        Ok(status)
    } else {
        Err("Could not fetch data from any local server".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opaque_token_expiry_cache_controls_proactive_refresh_window() {
        let token = "ya29.opaque-test-token-unit";
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs() as i64;

        record_opaque_token_expiry(token, now + 3600);
        assert_eq!(is_token_near_expiry(token), false);

        record_opaque_token_expiry(token, now + 60);
        assert_eq!(is_token_near_expiry(token), true);
    }
}
