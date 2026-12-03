use std::path::PathBuf;

use super::accounts::{
    account_home_dir, candidate_dirs_with_extra, normalize_config_dir_key, scan_claude_accounts_at,
};
use super::monitor::ClaudeUsageScheduler;
use super::process::process_profile_states_for_configs;

/// Wait for the specific explicitly requested CLI probe, not an earlier quota snapshot.
#[tauri::command]
pub async fn refresh_claude_account_usage(
    scheduler: tauri::State<'_, ClaudeUsageScheduler>,
    account_id: String,
    extra_config_dirs: Option<Vec<String>>,
    max_age_secs: u64,
) -> Result<(), String> {
    let home = account_home_dir()?;
    let dirs = candidate_dirs_with_extra(extra_config_dirs)?;
    let config_dir = tauri::async_runtime::spawn_blocking(move || {
        let account = scan_claude_accounts_at(&home, dirs)
            .into_iter()
            .find(|account| account.id == account_id && account.authenticated)
            .ok_or_else(|| "Claude account is unavailable".to_string())?;
        let dir = PathBuf::from(account.config_dir);
        let (suspended, _) = process_profile_states_for_configs(std::slice::from_ref(&dir));
        if suspended.contains_key(&normalize_config_dir_key(&dir)) {
            return Err("Claude account is suspended".to_string());
        }
        Ok(dir)
    })
    .await
    .map_err(|error| error.to_string())??;
    scheduler
        .request_manual_profile(config_dir, max_age_secs.clamp(1, 1200))
        .await
}
