use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

use chrono::Utc;

use super::stale_guard::{accept_incoming_window, ExternalSource};
use super::{ClaudeRateLimitWindow, ClaudeUsageScheduler, ClaudeUsageSnapshot, ProfileState};
use crate::claude::accounts::normalize_config_dir_key;

impl ClaudeUsageScheduler {
    pub fn snapshot_for(
        &self,
        config_dir: &PathBuf,
        max_age_secs: u64,
    ) -> (ClaudeUsageSnapshot, bool) {
        let key = normalize_config_dir_key(config_dir);
        let state = self
            .state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let snapshot = state.snapshot(&key).cloned().unwrap_or_default();
        let now = Utc::now().timestamp();
        let fresh = snapshot.error.is_none()
            && snapshot
                .fetched_at
                .is_some_and(|fetched| fetched <= now && now - fetched <= max_age_secs as i64);
        (snapshot, fresh)
    }

    pub fn set_enabled(&self, enabled: bool) {
        self.enabled.store(enabled, Ordering::SeqCst);
        if enabled {
            self.wake.notify_one();
            return;
        }

        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        state.queue.clear();
        state.manual_receipts.cancel_pending();
        for profile in state.profiles.values_mut() {
            profile.queued = false;
            profile.rerun_after_current = false;
        }
    }

    pub fn is_enabled(&self) -> bool {
        self.enabled.load(Ordering::SeqCst)
    }

    pub fn request_profiles(&self, config_dirs: &[PathBuf], max_age_secs: u64, force: bool) {
        if !self.is_enabled() {
            return;
        }

        let interval = Duration::from_secs(max_age_secs.max(1));
        let now = Instant::now();
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let queue_len = state.queue.len();
        for config_dir in config_dirs {
            state.request_profile(config_dir.clone(), interval, force, now);
        }
        let should_wake = state.queue.len() != queue_len || !state.queue.is_empty();
        drop(state);
        if should_wake {
            self.wake.notify_one();
        }
    }

    /// Ingests a usage snapshot captured by a per-profile Claude Code `statusLine` bridge.
    /// Returns `true` when the stored snapshot was updated.
    pub fn ingest_external_snapshot(
        &self,
        config_dir: &Path,
        five_hour: Option<ClaudeRateLimitWindow>,
        seven_day: Option<ClaudeRateLimitWindow>,
        fetched_at_secs: i64,
    ) -> bool {
        self.ingest_external_snapshot_at(
            config_dir,
            five_hour,
            seven_day,
            fetched_at_secs,
            Utc::now().timestamp(),
            ExternalSource::StatusLine,
        )
    }

    /// Ingests usage piggybacked on a live API response (the reset-credits request).
    pub fn ingest_api_snapshot(
        &self,
        config_dir: &Path,
        five_hour: Option<ClaudeRateLimitWindow>,
        seven_day: Option<ClaudeRateLimitWindow>,
        fetched_at_secs: i64,
    ) -> bool {
        self.ingest_external_snapshot_at(
            config_dir,
            five_hour,
            seven_day,
            fetched_at_secs,
            Utc::now().timestamp(),
            ExternalSource::Api,
        )
    }

    /// Same as [`Self::ingest_external_snapshot`] with an explicit clock. Windows that are stale
    /// relative to `now_secs` or to the stored snapshot are dropped (see `stale_guard`).
    pub(super) fn ingest_external_snapshot_at(
        &self,
        config_dir: &Path,
        five_hour: Option<ClaudeRateLimitWindow>,
        seven_day: Option<ClaudeRateLimitWindow>,
        fetched_at_secs: i64,
        now_secs: i64,
        source: ExternalSource,
    ) -> bool {
        if five_hour.is_none() && seven_day.is_none() {
            return false;
        }

        let key = normalize_config_dir_key(config_dir);
        let now = Instant::now();
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let profile = state.profiles.entry(key).or_insert_with(|| {
            ProfileState::new(config_dir.to_path_buf(), Duration::from_secs(60), now)
        });

        if profile.snapshot.error.is_none()
            && profile
                .snapshot
                .fetched_at
                .is_some_and(|existing| existing >= fetched_at_secs)
        {
            return false;
        }

        let five_hour = accept_incoming_window(
            five_hour,
            profile.snapshot.five_hour.as_ref(),
            now_secs,
            source,
        );
        let seven_day = accept_incoming_window(
            seven_day,
            profile.snapshot.seven_day.as_ref(),
            now_secs,
            source,
        );
        if five_hour.is_none() && seven_day.is_none() {
            return false;
        }

        profile.config_dir = config_dir.to_path_buf();
        if five_hour.is_some() {
            profile.snapshot.five_hour = five_hour;
        }
        if seven_day.is_some() {
            profile.snapshot.seven_day = seven_day;
        }
        profile.snapshot.fetched_at = Some(fetched_at_secs);
        profile.snapshot.error = None;
        profile.requested_at = now;
        profile.next_due_at = now + profile.requested_interval;
        true
    }

    /// Returns `false` when a fresh, error-free snapshot arrived within `idle_interval_secs`
    /// and its cached 5-hour `resets_at` timestamp has not yet passed.
    pub fn is_cli_probe_needed(
        &self,
        config_dir: &Path,
        idle_interval_secs: u64,
        now_secs: i64,
    ) -> bool {
        let key = normalize_config_dir_key(config_dir);
        let state = self
            .state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let Some(profile) = state.profiles.get(&key) else {
            return true;
        };
        let snapshot = &profile.snapshot;
        if snapshot.error.is_some() {
            return true;
        }
        if snapshot.five_hour.is_none() && snapshot.seven_day.is_none() {
            return true;
        }
        let Some(fetched_at) = snapshot.fetched_at else {
            return true;
        };
        if fetched_at > now_secs {
            return true;
        }
        let max_age = i64::try_from(idle_interval_secs).unwrap_or(i64::MAX);
        if now_secs - fetched_at >= max_age {
            return true;
        }
        if snapshot
            .five_hour
            .as_ref()
            .and_then(|window| window.resets_at)
            .is_some_and(|resets_at| resets_at <= now_secs)
        {
            return true;
        }
        false
    }
}
