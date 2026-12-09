//! Retain the latest UI-only monitored-card payload for lazily created windows.
use std::sync::Mutex;

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Listener};

#[derive(Clone, Serialize)]
pub struct MonitoredSnapshot {
    payload: Value,
}

static LATEST: Mutex<Option<MonitoredSnapshot>> = Mutex::new(None);

pub fn register_monitored_snapshot(app: &AppHandle) {
    app.listen("overlay-data-update", |event| {
        if let Ok(payload) = serde_json::from_str::<Value>(event.payload()) {
            if let Ok(mut latest) = LATEST.lock() {
                // Some(null) is an explicit clear, not an uninitialized cache.
                *latest = Some(MonitoredSnapshot { payload });
            }
        }
    });
}

#[tauri::command]
pub fn get_monitored_overlay_snapshot() -> Option<MonitoredSnapshot> {
    LATEST.lock().ok().and_then(|latest| latest.clone())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn uninitialized_and_cleared_snapshots_are_distinct() {
        assert_eq!(
            serde_json::to_value(None::<MonitoredSnapshot>).unwrap(),
            Value::Null
        );
        assert_eq!(
            serde_json::to_value(Some(MonitoredSnapshot {
                payload: Value::Null,
            }))
            .unwrap(),
            serde_json::json!({"payload": null})
        );
    }
}
