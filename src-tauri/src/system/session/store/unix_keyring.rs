use chrono::{Duration, Utc};
use serde_json::{Map, Value};

use super::unified::{
    build_keyring_payload, is_unified_session_active, parse_keyring_secret, KEYRING_SERVICE,
    LEGACY_KEYRING_USER, UNIFIED_KEYRING_USER,
};

fn is_unavailable_keyring_error(error: &keyring::Error) -> bool {
    matches!(
        error,
        keyring::Error::NoStorageAccess(_) | keyring::Error::PlatformFailure(_)
    )
}

pub(crate) fn read_unix_keyring_slot(
    account: &str,
    is_unified_slot: bool,
) -> Result<Option<Map<String, Value>>, String> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, account)
        .map_err(|_| "Could not open Antigravity keyring".to_string())?;
    let secret = match entry.get_password() {
        Ok(secret) => secret,
        Err(keyring::Error::NoEntry) => return Ok(None),
        Err(_) => return Err("Could not read Antigravity keyring".to_string()),
    };
    parse_keyring_secret(&secret, is_unified_slot)
}

pub(crate) fn read_active_unix_keyring_session() -> Option<Map<String, Value>> {
    let account = if is_unified_session_active() {
        UNIFIED_KEYRING_USER
    } else {
        LEGACY_KEYRING_USER
    };
    read_unix_keyring_slot(account, account == UNIFIED_KEYRING_USER)
        .ok()
        .flatten()
}

pub(crate) fn write_unix_keyring_session(
    token: &str,
    refresh_token: Option<&str>,
    email: Option<&str>,
    id_token: Option<&str>,
    auth_method: Option<&str>,
    unified: bool,
) -> Result<(), String> {
    let (active_user, stale_user) = if unified {
        (UNIFIED_KEYRING_USER, LEGACY_KEYRING_USER)
    } else {
        (LEGACY_KEYRING_USER, UNIFIED_KEYRING_USER)
    };
    let active_entry = match keyring::Entry::new(KEYRING_SERVICE, active_user) {
        Ok(entry) => entry,
        Err(err) if is_unavailable_keyring_error(&err) => return Ok(()),
        Err(_) => return Err("Could not open Antigravity keyring".to_string()),
    };
    let existing_raw = match active_entry.get_password() {
        Ok(secret) => Some(secret),
        Err(keyring::Error::NoEntry) => None,
        Err(err) if is_unavailable_keyring_error(&err) => return Ok(()),
        Err(_) => None,
    };
    let expiry = (Utc::now() + Duration::hours(1)).to_rfc3339();
    let payload = build_keyring_payload(
        existing_raw.as_deref(),
        token,
        refresh_token,
        id_token,
        email,
        auth_method,
        unified,
        &expiry,
    );
    match active_entry.set_password(&payload) {
        Ok(()) => {}
        Err(err) if is_unavailable_keyring_error(&err) => return Ok(()),
        Err(_) => return Err("Failed to write Antigravity keyring session".to_string()),
    }
    if let Ok(stale_entry) = keyring::Entry::new(KEYRING_SERVICE, stale_user) {
        let _ = stale_entry.delete_credential();
    }
    Ok(())
}

pub(crate) fn delete_unix_keyring_sessions() {
    for user in [LEGACY_KEYRING_USER, UNIFIED_KEYRING_USER] {
        if let Ok(entry) = keyring::Entry::new(KEYRING_SERVICE, user) {
            let _ = entry.delete_credential();
        }
    }
}
