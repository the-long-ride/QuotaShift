use serde::Serialize;
use serde_json::{Map, Value};

use super::unified::valid_session;
use super::{get_antigravity_db_paths, python_command, READ_VSCDB_PY};

#[cfg(any(target_os = "macos", target_os = "linux", test))]
use super::unified::parse_keyring_secret;
#[cfg(any(target_os = "macos", target_os = "linux"))]
use super::unified::{is_unified_session_active, LEGACY_KEYRING_USER, UNIFIED_KEYRING_USER};
#[cfg(any(target_os = "macos", target_os = "linux"))]
use super::unix_keyring::read_unix_keyring_slot;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CapturedAntigravitySession {
    source: &'static str,
    session: Map<String, Value>,
}

#[cfg(target_os = "windows")]
fn read_shared_keyring_sessions() -> Result<Vec<Map<String, Value>>, String> {
    let output = python_command()
        .args(["-c", super::READ_CRED_MGR_PY, "--all"])
        .output()
        .map_err(|_| "Could not read Antigravity keyring".to_string())?;
    if !output.status.success() {
        return Err("Could not read Antigravity keyring".to_string());
    }
    Ok(serde_json::from_slice::<Vec<Value>>(&output.stdout)
        .unwrap_or_default()
        .into_iter()
        .filter_map(|value| value.as_object().cloned())
        .filter(valid_session)
        .collect())
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
fn read_shared_keyring_sessions() -> Result<Vec<Map<String, Value>>, String> {
    let accounts = if is_unified_session_active() {
        [UNIFIED_KEYRING_USER, LEGACY_KEYRING_USER]
    } else {
        [LEGACY_KEYRING_USER, UNIFIED_KEYRING_USER]
    };
    let mut sessions = Vec::new();
    let mut first_err = None;
    for account in accounts {
        match read_unix_keyring_slot(account, account == UNIFIED_KEYRING_USER) {
            Ok(Some(session)) => sessions.push(session),
            Ok(None) => {}
            Err(err) if first_err.is_none() => first_err = Some(err),
            Err(_) => {}
        }
    }
    if sessions.is_empty() {
        if let Some(err) = first_err {
            return Err(err);
        }
    }
    Ok(sessions)
}

#[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
fn read_shared_keyring_sessions() -> Result<Vec<Map<String, Value>>, String> {
    Ok(Vec::new())
}

fn read_ide_profiles() -> Result<Vec<Map<String, Value>>, String> {
    let paths = get_antigravity_db_paths()
        .iter()
        .map(|path| path.to_string_lossy().to_string())
        .collect::<Vec<_>>()
        .join("|");
    let output = python_command()
        .args(["-c", READ_VSCDB_PY, &paths, "--all"])
        .output()
        .map_err(|_| "Could not read Antigravity IDE profiles".to_string())?;
    if !output.status.success() {
        return Err("Could not read Antigravity IDE profiles".to_string());
    }
    Ok(serde_json::from_slice::<Vec<Value>>(&output.stdout)
        .map_err(|_| "Antigravity IDE profiles returned invalid data".to_string())?
        .into_iter()
        .filter_map(|value| value.as_object().cloned())
        .filter(valid_session)
        .collect())
}

pub async fn read_antigravity_sessions() -> Result<Vec<CapturedAntigravitySession>, String> {
    let keyring = read_shared_keyring_sessions();
    let ide_profiles = read_ide_profiles();
    let runtime = super::super::detect_antigravity_runtime();
    let mut sessions = Vec::new();

    let push_keyring = |sessions: &mut Vec<CapturedAntigravitySession>| {
        if let Ok(keyring_sessions) = &keyring {
            sessions.extend(keyring_sessions.iter().cloned().map(|session| {
                CapturedAntigravitySession {
                    source: "Antigravity 2.0 / agy",
                    session,
                }
            }));
        }
    };

    if runtime.cli_detected || !runtime.ide_detected {
        push_keyring(&mut sessions);
    }
    if let Ok(profiles) = &ide_profiles {
        sessions.extend(
            profiles
                .iter()
                .cloned()
                .map(|session| CapturedAntigravitySession {
                    source: "Antigravity IDE",
                    session,
                }),
        );
    }
    if runtime.ide_detected && !runtime.cli_detected {
        push_keyring(&mut sessions);
    }
    if sessions.is_empty() {
        ide_profiles?;
        keyring?;
    }
    Ok(sessions)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keyring_capture_accepts_shared_antigravity_credentials() {
        let secret = r#"{"token":{"access_token":"access","refresh_token":"refresh"},"id_token":"identity","auth_method":"enterprise"}"#;
        let session = parse_keyring_secret(secret, false).unwrap().unwrap();
        assert_eq!(session["antigravityUnifiedStateSync.oauthToken"], "access");
        assert_eq!(session["antigravity.refreshToken"], "refresh");
        assert_eq!(session["antigravity.idToken"], "identity");
        assert_eq!(session["antigravity.authMethod"], "enterprise");
        assert_eq!(session["antigravity.unified"], false);
    }

    #[test]
    fn keyring_capture_rejects_missing_access_token() {
        assert!(
            parse_keyring_secret(r#"{"token":{"refresh_token":"refresh"}}"#, false)
                .unwrap()
                .is_none()
        );
    }
}
