use serde_json::Value;
use std::io::Write;
use std::process::{Command, Output, Stdio};

mod capture;
mod paths;
pub(crate) mod source;
pub(crate) mod unified;
#[cfg(test)]
mod unified_tests;
#[cfg(any(target_os = "macos", target_os = "linux"))]
mod unix_keyring;
pub use capture::{read_antigravity_sessions, CapturedAntigravitySession};
pub(crate) use paths::*;

#[cfg(target_os = "windows")]
const READ_CRED_MGR_PY: &str = include_str!("../../python/read_cred_mgr.py");
const READ_VSCDB_PY: &str = include_str!("../../python/read_vscdb.py");
#[cfg(target_os = "windows")]
const WRITE_CRED_MGR_PY: &str = include_str!("../../python/write_cred_mgr.py");
const WRITE_VSCDB_PY: &str = include_str!("../../python/write_vscdb.py");
#[cfg(target_os = "windows")]
const DELETE_CRED_PY: &str = include_str!("../../python/delete_cred.py");
const DELETE_SESSION_PY: &str = include_str!("../../python/delete_session.py");
const READ_ADC_PY: &str = include_str!("../../python/read_adc.py");

pub(crate) fn python_command() -> Command {
    #[cfg(target_os = "windows")]
    let command = Command::new("python");
    #[cfg(not(target_os = "windows"))]
    let command = Command::new("python3");
    crate::run_cmd(command)
}

pub fn run_python_json_command(
    mut command: Command,
    script: &str,
    payload: &Value,
) -> Result<Output, String> {
    let mut child = command
        .args(["-c", script])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|_| "Failed to start Python credential writer".to_string())?;

    let input = serde_json::to_vec(payload)
        .map_err(|_| "Failed to serialize Python credential writer input".to_string())?;
    if let Some(mut stdin) = child.stdin.take() {
        if stdin.write_all(&input).is_err() {
            let _ = child.kill();
            let _ = child.wait();
            return Err("Failed to send Python credential writer input".to_string());
        }
    } else {
        let _ = child.kill();
        let _ = child.wait();
        return Err("Python credential writer did not accept stdin".to_string());
    }

    child
        .wait_with_output()
        .map_err(|_| "Failed to collect Python credential writer result".to_string())
}

pub(crate) fn run_python_json(script: &str, payload: &Value) -> Result<Output, String> {
    run_python_json_command(python_command(), script, payload)
}

pub async fn read_antigravity_session() -> Result<Value, String> {
    #[cfg(target_os = "windows")]
    let credential_manager_map = {
        let output = python_command()
            .args(["-c", READ_CRED_MGR_PY])
            .output()
            .map_err(|e| format!("Failed to run python: {}", e))?;
        if output.status.success() {
            let stdout_str = String::from_utf8_lossy(&output.stdout);
            serde_json::from_str::<Value>(stdout_str.trim())
                .ok()
                .and_then(|value| value.as_object().cloned())
        } else {
            None
        }
    };
    #[cfg(any(target_os = "macos", target_os = "linux"))]
    let credential_manager_map = unix_keyring::read_active_unix_keyring_session();
    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    let credential_manager_map = None;

    let db_paths = get_antigravity_db_paths();
    let paths_str = db_paths
        .iter()
        .map(|p| p.to_string_lossy().to_string())
        .collect::<Vec<String>>()
        .join("|");

    let output = python_command()
        .args(["-c", READ_VSCDB_PY, &paths_str])
        .output()
        .map_err(|e| format!("Failed to run python: {}", e))?;

    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }

    let stdout_str = String::from_utf8_lossy(&output.stdout);
    let vscdb_map = serde_json::from_str::<Value>(stdout_str.trim())
        .ok()
        .and_then(|value| value.as_object().cloned());

    let adc_paths = get_adc_paths();
    let adc_paths_str = adc_paths
        .iter()
        .map(|p| p.to_string_lossy().to_string())
        .collect::<Vec<String>>()
        .join("|");

    let adc_map = python_command()
        .args(["-c", READ_ADC_PY, &adc_paths_str])
        .output()
        .ok()
        .filter(|output| output.status.success())
        .and_then(|output| {
            serde_json::from_slice::<Value>(&output.stdout)
                .ok()
                .and_then(|value| value.as_object().cloned())
        });

    let runtime = super::detect_antigravity_runtime();
    let result_map = source::select_antigravity_session_map(
        &runtime,
        credential_manager_map,
        vscdb_map,
        adc_map,
    );
    Ok(Value::Object(result_map))
}

#[allow(unused_variables)]
pub async fn write_antigravity_session(
    token: String,
    refresh_token: Option<String>,
    profile_url: Option<String>,
    email: Option<String>,
    id_token: Option<String>,
    auth_method: Option<String>,
    unified: Option<bool>,
) -> Result<(), String> {
    let is_unified = unified.unwrap_or(false);
    #[cfg(target_os = "windows")]
    {
        let payload = serde_json::json!({
            "token": token.clone(),
            "refresh_token": refresh_token.clone(),
            "id_token": id_token.clone(),
            "email": email.clone(),
            "auth_method": auth_method.clone(),
            "unified": is_unified,
        });
        let output = run_python_json(WRITE_CRED_MGR_PY, &payload)?;
        let out_str = String::from_utf8_lossy(&output.stdout);
        if !output.status.success() || !out_str.contains("SUCCESS_V2") {
            return Err("Failed to write Credential Manager".to_string());
        }
    }
    #[cfg(any(target_os = "macos", target_os = "linux"))]
    {
        unix_keyring::write_unix_keyring_session(
            &token,
            refresh_token.as_deref(),
            email.as_deref(),
            id_token.as_deref(),
            auth_method.as_deref(),
            is_unified,
        )?;
    }
    unified::set_unified_session_flag(is_unified)?;

    let db_paths = get_antigravity_db_paths();
    let payload = serde_json::json!({
        "db_paths": db_paths,
        "token": token,
        "profile_url": profile_url,
        "refresh_token": refresh_token,
        "email": email,
    });
    let output = run_python_json(WRITE_VSCDB_PY, &payload)?;

    if !output.status.success() {
        return Err("Failed to write Antigravity SQLite session".to_string());
    }

    let out_str = String::from_utf8_lossy(&output.stdout);
    if out_str.contains("ERROR:") {
        return Err("Failed to write Antigravity SQLite session".to_string());
    }

    Ok(())
}

pub async fn delete_antigravity_session() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let _ = python_command().args(["-c", DELETE_CRED_PY]).output();
    }
    #[cfg(any(target_os = "macos", target_os = "linux"))]
    {
        unix_keyring::delete_unix_keyring_sessions();
    }
    unified::set_unified_session_flag(false)?;

    let db_paths = get_antigravity_db_paths();
    let paths_str = db_paths
        .iter()
        .map(|p| p.to_string_lossy().to_string())
        .collect::<Vec<String>>()
        .join("|");

    let output = python_command()
        .args(["-c", DELETE_SESSION_PY, &paths_str])
        .output()
        .map_err(|e| format!("Failed to run python: {}", e))?;

    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }

    let out_str = String::from_utf8_lossy(&output.stdout);
    if out_str.contains("ERROR:") {
        return Err(out_str.trim().to_string());
    }

    Ok(())
}
