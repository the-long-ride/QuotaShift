use crate::quota::refresh::RefreshFailureKind;
use crate::quota::{do_refresh_antigravity_token, is_token_near_expiry};
use crate::types::{AntigravityRefreshedTokens, AntigravityUsageCommandError};

fn sign_in_required() -> AntigravityUsageCommandError {
    AntigravityUsageCommandError {
        code: "ANTIGRAVITY_REAUTH_REQUIRED".to_string(),
        message: "Sign in again to refresh this Antigravity account.".to_string(),
        retryable: false,
    }
}

pub(super) fn quota_auth_unavailable() -> AntigravityUsageCommandError {
    AntigravityUsageCommandError {
        code: "ANTIGRAVITY_USAGE_AUTH_UNAVAILABLE".to_string(),
        message: "Antigravity quota refresh is temporarily unavailable.".to_string(),
        retryable: true,
    }
}

#[derive(Debug, Clone)]
pub(crate) struct AccessTokenInput {
    pub access_token: String,
    pub refresh_token: Option<String>,
    pub auth_method: Option<String>,
}

pub(crate) async fn ensure_access_token(
    input: &AccessTokenInput,
    force: bool,
) -> Result<(String, Option<AntigravityRefreshedTokens>), AntigravityUsageCommandError> {
    let near_expiry = is_token_near_expiry(&input.access_token);
    let is_empty = input.access_token.trim().is_empty();

    let refresh_token = input
        .refresh_token
        .as_deref()
        .map(str::trim)
        .filter(|token| !token.is_empty());
    if !force && !is_empty && (!near_expiry || refresh_token.is_none()) {
        return Ok((input.access_token.clone(), None));
    }

    let rt = refresh_token.ok_or_else(sign_in_required)?;
    let refreshed = do_refresh_antigravity_token(rt, input.auth_method.as_deref())
        .await
        .map_err(|error| match error {
            RefreshFailureKind::Rejected => sign_in_required(),
            RefreshFailureKind::Unavailable => quota_auth_unavailable(),
        })?;

    let new_access_token = refreshed
        .get("access_token")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .ok_or_else(quota_auth_unavailable)?;

    let new_refresh_token = refreshed
        .get("refresh_token")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let expires_in = refreshed.get("expires_in").and_then(|v| v.as_u64());
    let now_unix = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    let ttl_secs = expires_in.unwrap_or(3600).min(86_400) as i64;
    crate::quota::record_opaque_token_expiry(&new_access_token, now_unix + ttl_secs);
    let auth_method = refreshed
        .get("authMethod")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .or_else(|| input.auth_method.clone());

    let tokens = AntigravityRefreshedTokens {
        access_token: new_access_token.clone(),
        refresh_token: new_refresh_token,
        expires_in,
        auth_method,
    };

    Ok((new_access_token, Some(tokens)))
}
