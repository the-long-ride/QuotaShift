#[cfg(any(target_os = "macos", target_os = "linux", test))]
use base64::Engine;
#[cfg(any(target_os = "macos", target_os = "linux", test))]
use serde_json::json;
use serde_json::{Map, Value};
use std::fs;
use std::path::{Path, PathBuf};

pub(crate) const ACCESS_TOKEN_KEY: &str = "antigravityUnifiedStateSync.oauthToken";
#[cfg(any(target_os = "macos", target_os = "linux"))]
pub(crate) const KEYRING_SERVICE: &str = "gemini";
#[cfg(any(target_os = "macos", target_os = "linux"))]
pub(crate) const LEGACY_KEYRING_USER: &str = "antigravity";
#[cfg(any(target_os = "macos", target_os = "linux"))]
pub(crate) const UNIFIED_KEYRING_USER: &str = "antigravity-unified";
pub(crate) const UNIFIED_SESSION_FLAG_FILENAME: &str = "antigravity-unified-session";

pub(crate) struct ResolvedSwitchCredentials {
    pub token: String,
    pub id_token: Option<String>,
    pub auth_method: Option<String>,
    pub unified: bool,
}

pub(crate) fn unified_session_flag_path() -> Option<PathBuf> {
    super::get_home_dir().map(|home| home.join(".gemini").join(UNIFIED_SESSION_FLAG_FILENAME))
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
pub(crate) fn is_unified_session_active() -> bool {
    unified_session_flag_path().is_some_and(|path| path.exists())
}

pub(crate) fn set_unified_session_flag_at(path: &Path, enabled: bool) -> Result<(), String> {
    if enabled {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)
                .map_err(|error| format!("Failed to prepare .gemini directory: {error}"))?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = fs::set_permissions(parent, fs::Permissions::from_mode(0o700));
            }
        }
        if !path.exists() {
            fs::OpenOptions::new()
                .write(true)
                .create(true)
                .truncate(false)
                .open(path)
                .map_err(|error| format!("Failed to create unified session marker: {error}"))?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = fs::set_permissions(path, fs::Permissions::from_mode(0o600));
            }
        }
    } else if let Err(error) = fs::remove_file(path) {
        if error.kind() != std::io::ErrorKind::NotFound {
            return Err(format!("Failed to remove unified session marker: {error}"));
        }
    }
    Ok(())
}

pub(crate) fn set_unified_session_flag(enabled: bool) -> Result<(), String> {
    let Some(path) = unified_session_flag_path() else {
        return Ok(());
    };
    set_unified_session_flag_at(&path, enabled)
}

#[cfg(any(target_os = "macos", target_os = "linux", test))]
pub(crate) fn id_token_claim_email(id_token: &str) -> Option<String> {
    let payload = id_token.split('.').nth(1)?;
    let decoded = base64::engine::general_purpose::URL_SAFE_NO_PAD
        .decode(payload.as_bytes())
        .ok()?;
    let claims: Value = serde_json::from_slice(&decoded).ok()?;
    claims
        .get("email")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

pub(crate) fn valid_session(map: &Map<String, Value>) -> bool {
    map.get(ACCESS_TOKEN_KEY)
        .and_then(Value::as_str)
        .is_some_and(|token| !token.trim().is_empty())
}

#[cfg(any(target_os = "macos", target_os = "linux", test))]
pub(crate) fn parse_keyring_secret(
    secret: &str,
    is_unified_slot: bool,
) -> Result<Option<Map<String, Value>>, String> {
    let data: Value = serde_json::from_str(secret)
        .map_err(|_| "Antigravity keyring has an unsupported format".to_string())?;
    let token = &data["token"];
    let unified = data
        .get("unified")
        .and_then(Value::as_bool)
        .unwrap_or(is_unified_slot);
    let mut session = json!({
        "antigravityUnifiedStateSync.oauthToken": token["access_token"],
        "antigravity.refreshToken": token["refresh_token"],
        "antigravity.idToken": data["id_token"],
        "antigravity.authMethod": data.get("auth_method").and_then(Value::as_str).unwrap_or("consumer"),
        "antigravity.unified": unified,
    });
    let email = data
        .get("id_token")
        .and_then(Value::as_str)
        .and_then(id_token_claim_email)
        .or_else(|| {
            data.get("id_token_email")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(ToOwned::to_owned)
        });
    if let (Some(email), Some(obj)) = (email, session.as_object_mut()) {
        obj.insert(
            "antigravityUnifiedStateSync.userStatus".to_string(),
            Value::String(json!({ "userInfo": { "email": email } }).to_string()),
        );
    }
    Ok(session
        .as_object_mut()
        .map(std::mem::take)
        .filter(valid_session))
}

#[cfg(any(target_os = "macos", target_os = "linux", test))]
pub(crate) fn build_keyring_payload(
    existing_raw: Option<&str>,
    token: &str,
    refresh_token: Option<&str>,
    id_token: Option<&str>,
    email: Option<&str>,
    auth_method: Option<&str>,
    unified: bool,
    expiry_rfc3339: &str,
) -> String {
    let mut root = existing_raw
        .and_then(|raw| serde_json::from_str::<Value>(raw).ok())
        .and_then(|value| value.as_object().cloned())
        .unwrap_or_default();

    let resolved_auth = auth_method
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
        .or_else(|| {
            root.get("auth_method")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(ToOwned::to_owned)
        })
        .unwrap_or_else(|| "consumer".to_string());
    root.insert("auth_method".to_string(), Value::String(resolved_auth));

    if unified {
        root.insert("unified".to_string(), Value::Bool(true));
    } else {
        root.remove("unified");
    }

    let mut token_obj = root
        .get("token")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    token_obj.insert("access_token".to_string(), Value::String(token.to_string()));
    token_obj.insert(
        "token_type".to_string(),
        Value::String("Bearer".to_string()),
    );
    if let Some(rt) = refresh_token
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        token_obj.insert("refresh_token".to_string(), Value::String(rt.to_string()));
    } else {
        token_obj.remove("refresh_token");
    }
    token_obj.insert(
        "expiry".to_string(),
        Value::String(expiry_rfc3339.to_string()),
    );
    root.insert("token".to_string(), Value::Object(token_obj));

    let clean_email = email.map(str::trim).filter(|value| !value.is_empty());
    if let Some(id_tok) = id_token.map(str::trim).filter(|value| !value.is_empty()) {
        root.insert("id_token".to_string(), Value::String(id_tok.to_string()));
    } else if let Some(target_email) = clean_email {
        let same_owner = root
            .get("id_token")
            .and_then(Value::as_str)
            .and_then(id_token_claim_email)
            .is_some_and(|existing_email| existing_email.eq_ignore_ascii_case(target_email));
        if !same_owner {
            root.remove("id_token");
        }
    } else {
        root.remove("id_token");
    }

    let label = root
        .get("id_token")
        .and_then(Value::as_str)
        .and_then(id_token_claim_email)
        .or_else(|| clean_email.map(ToOwned::to_owned));
    if let Some(value) = label {
        root.insert("id_token_email".to_string(), Value::String(value));
    } else {
        root.remove("id_token_email");
    }

    Value::Object(root).to_string()
}

pub(crate) async fn resolve_switch_credentials(
    token: &str,
    refresh_token: Option<&str>,
    auth_method: Option<&str>,
    unified: Option<bool>,
) -> ResolvedSwitchCredentials {
    let mut is_unified = unified.unwrap_or(false);
    let mut resolved_auth = auth_method.map(ToOwned::to_owned);
    if let Some(rt) = refresh_token.filter(|rt| !rt.trim().is_empty()) {
        if let Ok(refreshed) =
            crate::quota::refresh::do_refresh_antigravity_token_ex(rt, auth_method, unified).await
        {
            let active_token = refreshed
                .get("access_token")
                .and_then(Value::as_str)
                .map(ToOwned::to_owned)
                .unwrap_or_else(|| token.to_string());
            let id_token = refreshed
                .get("id_token")
                .and_then(Value::as_str)
                .map(ToOwned::to_owned);
            if refreshed.get("unified").and_then(Value::as_bool) == Some(true)
                || refreshed
                    .get("scope")
                    .and_then(Value::as_str)
                    .is_some_and(|scope| scope.contains("flexible-api"))
            {
                is_unified = true;
            }
            if let Some(method) = refreshed.get("authMethod").and_then(Value::as_str) {
                resolved_auth = Some(method.to_string());
            }
            return ResolvedSwitchCredentials {
                token: active_token,
                id_token,
                auth_method: resolved_auth,
                unified: is_unified,
            };
        }
    }
    ResolvedSwitchCredentials {
        token: token.to_string(),
        id_token: None,
        auth_method: resolved_auth,
        unified: is_unified,
    }
}
