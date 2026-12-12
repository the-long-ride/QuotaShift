use chrono::{DateTime, Utc};
use regex::Regex;
use std::path::Path;
use std::sync::OnceLock;

pub use super::cli_reset_time::parse_cli_reset_timestamp;
use super::{run_claude_cli_usage_for_config, ClaudeRateLimitWindow};
use crate::claude::accounts::ClaudeExtraUsage;

#[derive(Debug, Clone, Default, PartialEq)]
pub struct CliUsageSnapshot {
    pub five_hour: Option<ClaudeRateLimitWindow>,
    pub seven_day: Option<ClaudeRateLimitWindow>,
    pub extra_usage: Option<ClaudeExtraUsage>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Section {
    None,
    FiveHour,
    SevenDay,
    ExtraUsage,
    Other,
}

fn strip_ansi(input: &str) -> String {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| Regex::new(r"\x1b\[[0-9;?]*[ -/]*[@-~]").expect("valid ansi regex"));
    re.replace_all(input, "").into_owned()
}

fn detect_section(line: &str) -> Option<Section> {
    static SESSION_HDR: OnceLock<Regex> = OnceLock::new();
    static WEEK_ALL_HDR: OnceLock<Regex> = OnceLock::new();
    static WEEK_OTHER_HDR: OnceLock<Regex> = OnceLock::new();
    static CREDITS_HDR: OnceLock<Regex> = OnceLock::new();
    static OTHER_HDR: OnceLock<Regex> = OnceLock::new();

    if SESSION_HDR
        .get_or_init(|| Regex::new(r"(?i)^current\s+session\b").unwrap())
        .is_match(line)
    {
        return Some(Section::FiveHour);
    }
    if WEEK_ALL_HDR
        .get_or_init(|| {
            Regex::new(r"(?i)^current\s+week(?:\s*\(\s*all\s+models\s*\))?(?:\s*:|$)").unwrap()
        })
        .is_match(line)
    {
        return Some(Section::SevenDay);
    }
    if WEEK_OTHER_HDR
        .get_or_init(|| Regex::new(r"(?i)^current\s+week\s*\(").unwrap())
        .is_match(line)
    {
        return Some(Section::Other);
    }
    if CREDITS_HDR
        .get_or_init(|| Regex::new(r"(?i)^(?:usage\s+credits|extra\s+usage)\b").unwrap())
        .is_match(line)
    {
        return Some(Section::ExtraUsage);
    }
    if OTHER_HDR
        .get_or_init(|| {
            Regex::new(r"(?i)^(?:what's\s+contributing|subagents\b|last\s+\d+h\b)").unwrap()
        })
        .is_match(line)
    {
        return Some(Section::Other);
    }
    None
}

fn pct_used_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(?i)(\d+(?:\.\d+)?)\s*%\s*used").unwrap())
}

fn resets_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(?i)\bresets\s+(.+)$").unwrap())
}

fn update_window_from_line(
    window: &mut Option<ClaudeRateLimitWindow>,
    line: &str,
    now: DateTime<Utc>,
) {
    if let Some(pct) = pct_used_regex()
        .captures(line)
        .and_then(|c| c.get(1)?.as_str().parse::<f64>().ok())
    {
        let entry = window.get_or_insert(ClaudeRateLimitWindow {
            used_percentage: None,
            resets_at: None,
        });
        entry.used_percentage = Some(pct);
    }
    if let Some(resets_at) = resets_regex()
        .captures(line)
        .and_then(|c| parse_cli_reset_timestamp(c.get(1)?.as_str().trim(), now))
    {
        if let Some(entry) = window.as_mut() {
            entry.resets_at = Some(resets_at);
        }
    }
}

fn parse_dollars_to_cents(raw: &str) -> Option<f64> {
    let cleaned = raw.replace(',', "");
    let dollars: f64 = cleaned.parse().ok()?;
    dollars.is_finite().then(|| (dollars * 100.0).round())
}

pub fn extract_cli_usage_snapshot(output: &str, now: DateTime<Utc>) -> CliUsageSnapshot {
    static NOT_ENABLED_RE: OnceLock<Regex> = OnceLock::new();
    static CAPPED_SPENT_RE: OnceLock<Regex> = OnceLock::new();
    static UNCAPPED_SPENT_RE: OnceLock<Regex> = OnceLock::new();

    let clean = strip_ansi(output);
    let mut section = Section::None;
    let mut five_hour: Option<ClaudeRateLimitWindow> = None;
    let mut seven_day: Option<ClaudeRateLimitWindow> = None;
    let mut extra_disabled = false;
    let mut extra_utilization: Option<f64> = None;
    let mut extra_used_cents: Option<f64> = None;
    let mut extra_limit_cents: Option<f64> = None;

    for raw_line in clean.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        if let Some(next_section) = detect_section(line) {
            section = next_section;
        }
        match section {
            Section::FiveHour => update_window_from_line(&mut five_hour, line, now),
            Section::SevenDay => update_window_from_line(&mut seven_day, line, now),
            Section::ExtraUsage => {
                if NOT_ENABLED_RE
                    .get_or_init(|| Regex::new(r"(?i)\bnot\s+enabled\b").unwrap())
                    .is_match(line)
                {
                    extra_disabled = true;
                    continue;
                }
                if let Some(pct) = pct_used_regex()
                    .captures(line)
                    .and_then(|c| c.get(1)?.as_str().parse::<f64>().ok())
                {
                    extra_utilization = Some(pct);
                }
                let capped = CAPPED_SPENT_RE.get_or_init(|| {
                    Regex::new(r"(?i)\$\s*([\d,]+(?:\.\d+)?)\s*/\s*\$\s*([\d,]+(?:\.\d+)?)\s*spent")
                        .unwrap()
                });
                if let Some(caps) = capped.captures(line) {
                    extra_used_cents = caps.get(1).and_then(|m| parse_dollars_to_cents(m.as_str()));
                    extra_limit_cents =
                        caps.get(2).and_then(|m| parse_dollars_to_cents(m.as_str()));
                } else {
                    let uncapped = UNCAPPED_SPENT_RE.get_or_init(|| {
                        Regex::new(r"(?i)\$\s*([\d,]+(?:\.\d+)?)\s*spent").unwrap()
                    });
                    if let Some(caps) = uncapped.captures(line) {
                        extra_used_cents =
                            caps.get(1).and_then(|m| parse_dollars_to_cents(m.as_str()));
                    }
                }
            }
            Section::None | Section::Other => {}
        }
    }

    let extra_usage = if extra_disabled {
        Some(ClaudeExtraUsage {
            is_enabled: false,
            monthly_limit: None,
            used_credits: None,
            utilization: None,
        })
    } else if extra_used_cents.is_some() || extra_limit_cents.is_some() {
        Some(ClaudeExtraUsage {
            is_enabled: true,
            monthly_limit: extra_limit_cents,
            used_credits: extra_used_cents,
            utilization: extra_utilization,
        })
    } else {
        None
    };

    CliUsageSnapshot {
        five_hour,
        seven_day,
        extra_usage,
    }
}

pub fn probe_cli_usage_snapshot_for_config(
    config_dir: Option<&Path>,
) -> Result<CliUsageSnapshot, String> {
    let stdout = run_claude_cli_usage_for_config(config_dir)?;
    let parsed = parse_cli_usage_snapshot(&stdout, Utc::now());
    if parsed.is_err() {
        // No percentage lines: Claude Code has no usable login. Told once per launch.
        super::login_notice::notify_not_logged_in_once();
    }
    parsed
}

pub fn probe_cli_usage_for_config(
    config_dir: Option<&Path>,
) -> Result<(Option<ClaudeRateLimitWindow>, Option<ClaudeRateLimitWindow>), String> {
    let snapshot = probe_cli_usage_snapshot_for_config(config_dir)?;
    Ok((snapshot.five_hour, snapshot.seven_day))
}

/// `claude -p /usage` exits 0 even when the usage API is unreachable (e.g. VPN off) and then
/// prints only local insights. Treat that as a failure so the last good snapshot is kept.
pub fn parse_cli_usage_snapshot(
    output: &str,
    now: DateTime<Utc>,
) -> Result<CliUsageSnapshot, String> {
    let snapshot = extract_cli_usage_snapshot(output, now);
    if snapshot.five_hour.is_none() && snapshot.seven_day.is_none() {
        return Err(
            "claude -p /usage returned no quota lines (usage API unreachable - check network/VPN)"
                .to_string(),
        );
    }
    Ok(snapshot)
}

pub fn parse_cli_usage_output(
    output: &str,
    now: DateTime<Utc>,
) -> Result<(Option<ClaudeRateLimitWindow>, Option<ClaudeRateLimitWindow>), String> {
    let snapshot = parse_cli_usage_snapshot(output, now)?;
    Ok((snapshot.five_hour, snapshot.seven_day))
}
