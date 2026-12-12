use chrono::{DateTime, Datelike, Local, NaiveDate, TimeZone, Utc};
use regex::Regex;
use std::sync::OnceLock;

fn parse_month(raw: &str) -> Option<u32> {
    match raw.to_ascii_lowercase().as_str() {
        "jan" => Some(1),
        "feb" => Some(2),
        "mar" => Some(3),
        "apr" => Some(4),
        "may" => Some(5),
        "jun" => Some(6),
        "jul" => Some(7),
        "aug" => Some(8),
        "sep" => Some(9),
        "oct" => Some(10),
        "nov" => Some(11),
        "dec" => Some(12),
        _ => None,
    }
}

fn to_24_hour(hour12: u32, is_pm: bool) -> Option<u32> {
    if !(1..=12).contains(&hour12) {
        return None;
    }
    Some(match (hour12, is_pm) {
        (12, false) => 0,
        (12, true) => 12,
        (h, true) => h + 12,
        (h, false) => h,
    })
}

fn resolve_local_date_time(date: NaiveDate, hour: u32, minute: u32) -> Option<i64> {
    let naive = date.and_hms_opt(hour, minute, 0)?;
    match Local.from_local_datetime(&naive) {
        chrono::LocalResult::Single(dt) | chrono::LocalResult::Ambiguous(dt, _) => {
            Some(dt.timestamp())
        }
        chrono::LocalResult::None => None,
    }
}

fn resolve_local_timestamp(year: i32, month: u32, day: u32, hour: u32, minute: u32) -> Option<i64> {
    let date = NaiveDate::from_ymd_opt(year, month, day)?;
    resolve_local_date_time(date, hour, minute)
}

pub fn parse_cli_reset_timestamp(s: &str, now: DateTime<Utc>) -> Option<i64> {
    let head = s.split(['(', '·']).next()?.trim();
    if head.is_empty() {
        return None;
    }
    let local_now = now.with_timezone(&Local);

    static MONTH_DAY_TIME_RE: OnceLock<Regex> = OnceLock::new();
    let month_day_time = MONTH_DAY_TIME_RE.get_or_init(|| {
        Regex::new(
            r"(?i)\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:\s*,\s*(\d{4}))?(?:\s*(?:,|at))?\s*(\d{1,2})\s*(?::\s*(\d{2}))?\s*(am|pm)\b",
        )
        .expect("valid month day time regex")
    });
    if let Some(caps) = month_day_time.captures(head) {
        let month = parse_month(caps.get(1)?.as_str())?;
        let day: u32 = caps.get(2)?.as_str().parse().ok()?;
        let explicit_year: Option<i32> = caps.get(3).and_then(|m| m.as_str().parse().ok());
        let hour12: u32 = caps.get(4)?.as_str().parse().ok()?;
        let minute: u32 = caps
            .get(5)
            .map(|m| m.as_str().parse().unwrap_or(99))
            .unwrap_or(0);
        if minute >= 60 {
            return None;
        }
        let hour = to_24_hour(hour12, caps.get(6)?.as_str().eq_ignore_ascii_case("pm"))?;
        let current_year = local_now.year();
        let year = match explicit_year {
            Some(y) => y,
            None if (month == 1 && local_now.month() == 12)
                || (local_now.month() > month && local_now.month() - month > 6) =>
            {
                current_year + 1
            }
            None => current_year,
        };
        return resolve_local_timestamp(year, month, day, hour, minute);
    }

    static TIME_ONLY_RE: OnceLock<Regex> = OnceLock::new();
    let time_only = TIME_ONLY_RE.get_or_init(|| {
        Regex::new(r"(?i)^\s*(\d{1,2})\s*(?::\s*(\d{2}))?\s*(am|pm)\s*$")
            .expect("valid time only regex")
    });
    if let Some(caps) = time_only.captures(head) {
        let hour12: u32 = caps.get(1)?.as_str().parse().ok()?;
        let minute: u32 = caps
            .get(2)
            .map(|m| m.as_str().parse().unwrap_or(99))
            .unwrap_or(0);
        if minute >= 60 {
            return None;
        }
        let hour = to_24_hour(hour12, caps.get(3)?.as_str().eq_ignore_ascii_case("pm"))?;
        let today = local_now.date_naive();
        let ts = resolve_local_date_time(today, hour, minute)?;
        return if ts <= local_now.timestamp() {
            resolve_local_date_time(today.succ_opt()?, hour, minute)
        } else {
            Some(ts)
        };
    }

    static DATE_YEAR_RE: OnceLock<Regex> = OnceLock::new();
    let date_year = DATE_YEAR_RE.get_or_init(|| {
        Regex::new(
            r"(?i)\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})\s*,\s*(\d{4})\b",
        )
        .expect("valid date year regex")
    });
    if let Some(caps) = date_year.captures(head) {
        let month = parse_month(caps.get(1)?.as_str())?;
        let day: u32 = caps.get(2)?.as_str().parse().ok()?;
        let year: i32 = caps.get(3)?.as_str().parse().ok()?;
        return resolve_local_timestamp(year, month, day, 0, 0);
    }

    None
}
