use chrono::{DateTime, Local, TimeZone, Utc};

use super::cli::{extract_cli_usage_snapshot, parse_cli_reset_timestamp, parse_cli_usage_snapshot};
use crate::claude::accounts::{ClaudeAccount, ClaudeAccountUsageStatus, ClaudeExtraUsage};

fn local_utc(year: i32, month: u32, day: u32, hour: u32, min: u32, sec: u32) -> DateTime<Utc> {
    Local
        .with_ymd_and_hms(year, month, day, hour, min, sec)
        .single()
        .expect("valid local datetime")
        .with_timezone(&Utc)
}

fn local_ts(year: i32, month: u32, day: u32, hour: u32, min: u32) -> i64 {
    Local
        .with_ymd_and_hms(year, month, day, hour, min, 0)
        .single()
        .expect("valid local timestamp")
        .timestamp()
}

#[test]
fn parses_new_multiline_usage_with_time_only_session_reset_and_credits() {
    let sample = "\
Current session
████████████████████████████▍              ┃       57% used
Resets 1:30am (Asia/Ho_Chi_Minh) · 4h 19m of 5h

Current week (all models)
████████████████████████                     ┃     48% used
Resets Dec 13, 4pm (Asia/Ho_Chi_Minh) · day 7 of 7

What's contributing to your usage?
Approximate · sessions on this computer only

Last 24h · shares overlap

100%  Review sessions active over many hours · whole sessions with requests in 8 or more separate hours
96%   Check which model \"general-purpose\" subagents use
68%   Start fresh when you switch tasks · run /clear
12%   Compact before you step away · run /compact

Subagents               % of usage
general-purpose                96%
subagent-driven-development     2%

Usage credits
█████████████████████████▌                         51% used
$12.75 / $25.00 spent · Resets Jan 1, 2027 (Asia/Ho_Chi_Minh)";

    let now = local_utc(2026, 12, 13, 0, 50, 58);
    let snap = parse_cli_usage_snapshot(sample, now).expect("parses new /usage format");

    let five = snap.five_hour.expect("5h window");
    assert_eq!(five.used_percentage, Some(57.0));
    assert_eq!(five.resets_at, Some(local_ts(2026, 12, 13, 1, 30)));

    let seven = snap.seven_day.expect("7d window");
    assert_eq!(seven.used_percentage, Some(48.0));
    assert_eq!(seven.resets_at, Some(local_ts(2026, 12, 13, 16, 0)));

    let extra = snap.extra_usage.expect("extra usage");
    assert!(extra.is_enabled);
    assert_eq!(extra.used_credits, Some(1275.0));
    assert_eq!(extra.monthly_limit, Some(2500.0));
    assert_eq!(extra.utilization, Some(51.0));
}

#[test]
fn time_only_reset_rolls_over_to_tomorrow_when_already_passed_today() {
    let now = local_utc(2026, 12, 13, 22, 50, 0);
    assert_eq!(
        parse_cli_reset_timestamp("1:30am (Asia/Ho_Chi_Minh) · 4h 19m of 5h", now),
        Some(local_ts(2026, 12, 14, 1, 30))
    );
    assert_eq!(
        parse_cli_reset_timestamp("12:00am (Asia/Ho_Chi_Minh)", now),
        Some(local_ts(2026, 12, 14, 0, 0))
    );
}

#[test]
fn handles_noon_midnight_year_rollover_and_date_only_resets() {
    let dec_now = local_utc(2026, 12, 31, 10, 0, 0);
    assert_eq!(
        parse_cli_reset_timestamp("12:30pm (UTC)", dec_now),
        Some(local_ts(2026, 12, 31, 12, 30))
    );
    assert_eq!(
        parse_cli_reset_timestamp("Jan 2, 3pm (UTC)", dec_now),
        Some(local_ts(2027, 1, 2, 15, 0))
    );
    assert_eq!(
        parse_cli_reset_timestamp("Jan 1, 2027 (Asia/Ho_Chi_Minh)", dec_now),
        Some(local_ts(2027, 1, 1, 0, 0))
    );
}

#[test]
fn strips_ansi_and_ignores_model_specific_weekly_section() {
    let sample = "\
\x1b[1mCurrent session\x1b[0m
\x1b[32m████\x1b[0m 25% used
Resets 2:15pm (UTC) · 1h 0m of 5h

Current week (all models)
████ 40% used
Resets Dec 18, 4pm (UTC) · day 2 of 7

Current week (Sonnet only)
████ 88% used
Resets Dec 19, 1pm (UTC)";

    let now = local_utc(2026, 12, 13, 10, 0, 0);
    let snap = extract_cli_usage_snapshot(sample, now);
    assert_eq!(
        snap.five_hour.as_ref().and_then(|w| w.used_percentage),
        Some(25.0)
    );
    assert_eq!(
        snap.five_hour.as_ref().and_then(|w| w.resets_at),
        Some(local_ts(2026, 12, 13, 14, 15))
    );
    assert_eq!(
        snap.seven_day.as_ref().and_then(|w| w.used_percentage),
        Some(40.0)
    );
    assert_eq!(
        snap.seven_day.as_ref().and_then(|w| w.resets_at),
        Some(local_ts(2026, 12, 18, 16, 0))
    );
}

#[test]
fn parses_uncapped_comma_formatted_and_disabled_extra_usage() {
    let now = local_utc(2026, 12, 13, 10, 0, 0);

    let uncapped = "Current session\n10% used\n\nExtra usage\n$1,234.56 spent";
    let snap = extract_cli_usage_snapshot(uncapped, now);
    let extra = snap.extra_usage.expect("uncapped extra usage");
    assert!(extra.is_enabled);
    assert_eq!(extra.used_credits, Some(123_456.0));
    assert_eq!(extra.monthly_limit, None);

    let disabled = "Current session\n10% used\n\nUsage credits\nExtra usage not enabled";
    let snap_disabled = extract_cli_usage_snapshot(disabled, now);
    let extra_disabled = snap_disabled.extra_usage.expect("disabled extra usage");
    assert!(!extra_disabled.is_enabled);
    assert_eq!(extra_disabled.used_credits, None);
    assert_eq!(extra_disabled.monthly_limit, None);
}

#[test]
fn rejects_invalid_and_empty_reset_timestamps() {
    let now = local_utc(2026, 12, 13, 10, 0, 0);
    for raw in [
        "",
        "   ",
        "(Asia/Ho_Chi_Minh)",
        "0:30am (UTC)",
        "13:00pm (UTC)",
        "1:99am (UTC)",
        "soon",
    ] {
        assert_eq!(
            parse_cli_reset_timestamp(raw, now),
            None,
            "expected None for {raw:?}"
        );
    }
}

#[test]
fn parses_zero_spend_and_comma_formatted_capped_usage_credits() {
    let now = local_utc(2026, 12, 13, 10, 0, 0);

    let zero = "Current session\n5% used\n\nUsage credits\n0% used\n$0.00 / $25.00 spent";
    let zero_extra = extract_cli_usage_snapshot(zero, now)
        .extra_usage
        .expect("zero spend extra usage");
    assert!(zero_extra.is_enabled);
    assert_eq!(zero_extra.used_credits, Some(0.0));
    assert_eq!(zero_extra.monthly_limit, Some(2500.0));
    assert_eq!(zero_extra.utilization, Some(0.0));

    let large = "Current session\n5% used\n\nUsage credits\n49% used\n$1,234.56 / $2,500.00 spent";
    let large_extra = extract_cli_usage_snapshot(large, now)
        .extra_usage
        .expect("large capped extra usage");
    assert!(large_extra.is_enabled);
    assert_eq!(large_extra.used_credits, Some(123_456.0));
    assert_eq!(large_extra.monthly_limit, Some(250_000.0));
    assert_eq!(large_extra.utilization, Some(49.0));
}

#[test]
fn account_usage_status_serializes_extra_usage_as_camel_case_and_omits_when_none() {
    let account = ClaudeAccount {
        id: "claude-1".to_string(),
        config_dir: "C:/profiles/a".to_string(),
        profile_name: "A".to_string(),
        subscription_type: Some("team".to_string()),
        rate_limit_tier: Some("default_raven".to_string()),
        expires_at: None,
        expired: None,
        email: None,
        organization_name: None,
        source: "profile".to_string(),
        authenticated: true,
        launcher_command: None,
    };
    let with_extra = ClaudeAccountUsageStatus {
        account: account.clone(),
        five_hour: None,
        seven_day: None,
        extra_usage: Some(ClaudeExtraUsage {
            is_enabled: true,
            monthly_limit: Some(2500.0),
            used_credits: Some(1275.0),
            utilization: Some(51.0),
        }),
        extra_usage_fetched_at: Some(900),
        usage_fresh: true,
        usage_fetched_at: Some(1000),
        active: false,
        suspended: false,
        suspended_process_count: 0,
        error: None,
    };
    let with_json = serde_json::to_value(&with_extra).expect("serializes with extraUsage");
    assert_eq!(with_json["extraUsage"]["isEnabled"], true);
    assert_eq!(with_json["extraUsage"]["monthlyLimit"], 2500.0);
    assert_eq!(with_json["extraUsage"]["usedCredits"], 1275.0);
    assert_eq!(with_json["extraUsage"]["utilization"], 51.0);

    assert_eq!(with_json["extraUsageFetchedAt"], 900);

    let without_extra = ClaudeAccountUsageStatus {
        extra_usage: None,
        extra_usage_fetched_at: None,
        ..with_extra
    };
    let without_json = serde_json::to_value(&without_extra).expect("serializes without extraUsage");
    assert!(without_json.get("extraUsage").is_none());
    assert!(without_json.get("extraUsageFetchedAt").is_none());
}
