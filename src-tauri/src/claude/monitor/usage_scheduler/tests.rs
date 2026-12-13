use super::stale_guard::ExternalSource;
use super::*;
use std::path::Path;

fn window(used: f64, resets_at: i64) -> ClaudeRateLimitWindow {
    ClaudeRateLimitWindow {
        used_percentage: Some(used),
        resets_at: Some(resets_at),
    }
}

#[test]
fn duplicate_profile_requests_are_coalesced() {
    let mut state = SchedulerState::default();
    let path = PathBuf::from("C:/profiles/a");

    state.request_profile(path.clone(), Duration::from_secs(20), false, Instant::now());
    state.request_profile(path, Duration::from_secs(20), false, Instant::now());

    assert_eq!(state.queue.len(), 1);
}

#[test]
fn force_during_running_probe_queues_exactly_one_follow_up() {
    let mut state = SchedulerState::default();
    let path = PathBuf::from("C:/profiles/a");
    let key = state.request_profile(path.clone(), Duration::from_secs(20), false, Instant::now());
    state.mark_running(&key);

    state.request_profile(path.clone(), Duration::from_secs(20), true, Instant::now());
    state.request_profile(path, Duration::from_secs(20), true, Instant::now());
    state.complete_error(&key, "probe failed".into(), Instant::now());

    assert_eq!(
        state.queue.iter().filter(|queued| *queued == &key).count(),
        1
    );
}

#[test]
fn failed_probe_preserves_last_good_usage_and_records_error() {
    let mut state = SchedulerState::default();
    let key = "c:/profiles/a".to_string();
    state.complete_success(
        &key,
        CliUsageSnapshot {
            five_hour: Some(window(91.0, 1000)),
            seven_day: Some(window(70.0, 2000)),
            extra_usage: None,
        },
        900,
        Instant::now(),
    );

    state.complete_error(&key, "probe failed".into(), Instant::now());

    let snapshot = state.snapshot(&key).unwrap();
    assert_eq!(
        snapshot.five_hour.as_ref().unwrap().used_percentage,
        Some(91.0)
    );
    assert_eq!(snapshot.fetched_at, Some(900));
    assert_eq!(snapshot.error.as_deref(), Some("probe failed"));
}

#[test]
fn slow_completion_schedules_from_completion_time() {
    let mut state = SchedulerState::default();
    let key = "c:/profiles/a".to_string();
    let completed = Instant::now();

    state.complete_success_with_interval(
        &key,
        CliUsageSnapshot::default(),
        900,
        completed,
        Duration::from_secs(20),
    );

    assert!(state.profile(&key).unwrap().next_due_at >= completed + Duration::from_secs(20));
}

#[test]
fn scheduler_feature_gate_defaults_off_and_clears_pending_requests_when_disabled() {
    let scheduler = ClaudeUsageScheduler::default();
    let profile = PathBuf::from("C:/profiles/a");

    assert!(!scheduler.is_enabled());
    scheduler.request_profiles(std::slice::from_ref(&profile), 20, true);
    assert!(scheduler
        .state
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .queue
        .is_empty());

    scheduler.set_enabled(true);
    scheduler.request_profiles(std::slice::from_ref(&profile), 20, true);
    assert_eq!(
        scheduler
            .state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .queue
            .len(),
        1
    );

    scheduler.set_enabled(false);
    let state = scheduler
        .state
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    assert!(state.queue.is_empty());
    assert!(!scheduler.is_enabled());
}

#[test]
fn a_slow_probe_does_not_push_the_next_poll_to_every_other_tick() {
    let mut state = SchedulerState::default();
    let path = PathBuf::from("C:/profiles/a");
    let interval = Duration::from_secs(20);
    let t0 = Instant::now();

    let key = state.request_profile(path.clone(), interval, false, t0);
    state.take_next();
    // The probe takes 6s; the frontend polls again exactly one interval after it asked.
    state.complete_success(
        &key,
        CliUsageSnapshot::default(),
        900,
        t0 + Duration::from_secs(6),
    );
    state.request_profile(path, interval, false, t0 + interval);

    assert_eq!(state.queue.len(), 1);
}

#[test]
fn a_poll_inside_the_interval_does_not_start_another_probe() {
    let mut state = SchedulerState::default();
    let path = PathBuf::from("C:/profiles/a");
    let interval = Duration::from_secs(20);
    let t0 = Instant::now();

    let key = state.request_profile(path.clone(), interval, false, t0);
    state.take_next();
    state.complete_success(
        &key,
        CliUsageSnapshot::default(),
        900,
        t0 + Duration::from_secs(6),
    );
    state.request_profile(path, interval, false, t0 + Duration::from_secs(19));

    assert!(state.queue.is_empty());
}

#[test]
fn complete_success_stores_extra_usage_on_snapshot() {
    let mut state = SchedulerState::default();
    let key = "c:/profiles/a".to_string();
    let extra = ClaudeExtraUsage {
        is_enabled: true,
        monthly_limit: Some(2500.0),
        used_credits: Some(1275.0),
        utilization: Some(51.0),
    };
    state.complete_success(
        &key,
        CliUsageSnapshot {
            five_hour: Some(window(57.0, 1000)),
            seven_day: Some(window(48.0, 2000)),
            extra_usage: Some(extra.clone()),
        },
        900,
        Instant::now(),
    );
    assert_eq!(state.snapshot(&key).unwrap().extra_usage, Some(extra));
}

#[test]
fn a_failed_probe_is_retried_one_interval_after_it_was_requested() {
    let mut state = SchedulerState::default();
    let path = PathBuf::from("C:/profiles/a");
    let interval = Duration::from_secs(20);
    let t0 = Instant::now();

    let key = state.request_profile(path.clone(), interval, false, t0);
    state.take_next();
    state.complete_error(&key, "probe failed".into(), t0 + Duration::from_secs(8));
    state.request_profile(path, interval, false, t0 + interval);

    assert_eq!(state.queue.len(), 1);
}

const NOW: i64 = 1_000_000;

fn ingest_from(
    scheduler: &ClaudeUsageScheduler,
    five: Option<ClaudeRateLimitWindow>,
    seven: Option<ClaudeRateLimitWindow>,
    fetched_at: i64,
    source: ExternalSource,
) -> bool {
    scheduler.ingest_external_snapshot_at(
        Path::new("C:/profiles/a"),
        five,
        seven,
        fetched_at,
        NOW,
        source,
    )
}

fn ingest(
    scheduler: &ClaudeUsageScheduler,
    five: Option<ClaudeRateLimitWindow>,
    seven: Option<ClaudeRateLimitWindow>,
    fetched_at: i64,
) -> bool {
    ingest_from(
        scheduler,
        five,
        seven,
        fetched_at,
        ExternalSource::StatusLine,
    )
}

fn stored_five(scheduler: &ClaudeUsageScheduler) -> Option<f64> {
    scheduler
        .snapshot_for(&PathBuf::from("C:/profiles/a"), u64::MAX / 2)
        .0
        .five_hour
        .and_then(|w| w.used_percentage)
}

#[test]
fn external_windows_do_not_renew_the_cli_credit_observation() {
    let scheduler = ClaudeUsageScheduler::default();
    let path = PathBuf::from("C:/profiles/a");
    let key = normalize_config_dir_key(&path);
    let extra = ClaudeExtraUsage {
        is_enabled: true,
        monthly_limit: Some(5000.0),
        used_credits: Some(1750.0),
        utilization: Some(35.0),
    };
    scheduler.state.lock().unwrap().complete_success(
        &key,
        CliUsageSnapshot {
            five_hour: Some(window(10.0, NOW + 9000)),
            seven_day: None,
            extra_usage: Some(extra.clone()),
        },
        NOW - 900,
        Instant::now(),
    );
    for (age, source) in [
        (600, ExternalSource::Api),
        (300, ExternalSource::StatusLine),
    ] {
        assert!(ingest_from(
            &scheduler,
            Some(window(if age == 600 { 20.0 } else { 30.0 }, NOW + 9000)),
            None,
            NOW - age,
            source,
        ));
        let (snapshot, _) = scheduler.snapshot_for(&path, 60);
        assert_eq!(snapshot.fetched_at, Some(NOW - age));
        assert_eq!(snapshot.extra_usage, Some(extra.clone()));
        assert_eq!(snapshot.extra_usage_fetched_at, Some(NOW - 900));
    }
}

#[test]
fn statusline_window_past_its_reset_time_is_stale_and_ignored() {
    let scheduler = ClaudeUsageScheduler::default();
    assert!(ingest(&scheduler, Some(window(2.0, NOW + 9_000)), None, 10));

    // An older session still reports the previous window: higher usage, reset time already passed.
    assert!(!ingest(&scheduler, Some(window(8.0, NOW - 60)), None, 20));
    assert_eq!(stored_five(&scheduler), Some(2.0));
}

#[test]
fn statusline_window_older_than_stored_window_is_ignored() {
    let scheduler = ClaudeUsageScheduler::default();
    assert!(ingest(
        &scheduler,
        Some(window(2.0, NOW + 18_000)),
        None,
        10
    ));

    assert!(!ingest(&scheduler, Some(window(40.0, NOW + 600)), None, 20));
    assert_eq!(stored_five(&scheduler), Some(2.0));
}

#[test]
fn usage_that_falls_inside_the_same_window_is_ignored_but_growth_is_kept() {
    let scheduler = ClaudeUsageScheduler::default();
    assert!(ingest(&scheduler, Some(window(8.0, NOW + 9_000)), None, 10));

    assert!(!ingest(
        &scheduler,
        Some(window(2.0, NOW + 9_000)),
        None,
        20
    ));
    assert_eq!(stored_five(&scheduler), Some(8.0));

    assert!(ingest(
        &scheduler,
        Some(window(11.0, NOW + 9_000)),
        None,
        30
    ));
    assert_eq!(stored_five(&scheduler), Some(11.0));
}

#[test]
fn a_new_window_after_reset_replaces_the_old_one_even_with_lower_usage() {
    let scheduler = ClaudeUsageScheduler::default();
    assert!(ingest(&scheduler, Some(window(90.0, NOW + 100)), None, 10));

    assert!(ingest(
        &scheduler,
        Some(window(2.0, NOW + 18_100)),
        None,
        20
    ));
    assert_eq!(stored_five(&scheduler), Some(2.0));
}

#[test]
fn one_stale_window_does_not_block_the_other_fresh_window() {
    let scheduler = ClaudeUsageScheduler::default();
    assert!(ingest(
        &scheduler,
        Some(window(8.0, NOW - 5)),
        Some(window(30.0, NOW + 400_000)),
        10,
    ));

    let (snapshot, _) = scheduler.snapshot_for(&PathBuf::from("C:/profiles/a"), u64::MAX / 2);
    assert!(snapshot.five_hour.is_none());
    assert_eq!(snapshot.seven_day.unwrap().used_percentage, Some(30.0));
}

#[test]
fn api_usage_may_fall_inside_a_window_after_a_reset_credit() {
    let scheduler = ClaudeUsageScheduler::default();
    assert!(ingest(
        &scheduler,
        Some(window(80.0, NOW + 9_000)),
        None,
        10
    ));

    // A statusLine report with lower usage in the same window is out of order...
    assert!(!ingest(
        &scheduler,
        Some(window(5.0, NOW + 9_000)),
        None,
        20
    ));
    // ...but a live API response is trusted: a reset credit really lowered usage.
    assert!(ingest_from(
        &scheduler,
        Some(window(5.0, NOW + 9_000)),
        None,
        30,
        ExternalSource::Api,
    ));
    assert_eq!(stored_five(&scheduler), Some(5.0));

    // An expired window is stale whatever the source.
    assert!(!ingest_from(
        &scheduler,
        Some(window(60.0, NOW - 1)),
        None,
        40,
        ExternalSource::Api,
    ));
}
