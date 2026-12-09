//! Read-only local token usage. Only hourly aggregates leave the native backend.

mod inventory;
mod parsers;
mod sources;
mod store;

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

const HOUR_MS: i64 = 3_600_000;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
struct Tokens {
    input: u64,
    output: u64,
    cached_read: u64,
    cache_write: u64,
    cache_known: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Event {
    timestamp_ms: i64,
    model: String,
    effort: String,
    tokens: Tokens,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct Bucket {
    hour_ms: i64,
    agent: String,
    model: String,
    effort: String,
    cache: String,
    input: u64,
    output: u64,
    cached_read: u64,
    cache_write: u64,
    known_input: u64,
    requests: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Source {
    agent: String,
    warning: Option<String>,
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct UsageReport {
    sources: Vec<Source>,
    buckets: Vec<Bucket>,
    last_fetched_at: Option<i64>,
}

type BucketKey = (i64, String, String, String, String);
type Buckets = BTreeMap<BucketKey, Bucket>;

fn aggregate(buckets: &mut Buckets, agent: &str, event: Event) {
    let timestamp = event.timestamp_ms;
    // Reject invalid timestamps, including corrupt records far in the future.
    if timestamp < 946_684_800_000 || timestamp > Utc::now().timestamp_millis() {
        return;
    }
    let hour = timestamp.div_euclid(HOUR_MS) * HOUR_MS;
    let tokens = event.tokens;
    let cache = if !tokens.cache_known {
        "unknown"
    } else if tokens.cached_read > 0 {
        "hit"
    } else {
        "miss"
    };
    let key = (
        hour,
        agent.to_owned(),
        event.model,
        event.effort,
        cache.to_owned(),
    );
    let bucket = buckets.entry(key.clone()).or_insert_with(|| Bucket {
        hour_ms: hour,
        agent: key.1,
        model: key.2,
        effort: key.3,
        cache: key.4,
        ..Bucket::default()
    });
    bucket.input = bucket.input.saturating_add(tokens.input);
    bucket.output = bucket.output.saturating_add(tokens.output);
    bucket.cached_read = bucket.cached_read.saturating_add(tokens.cached_read);
    bucket.cache_write = bucket.cache_write.saturating_add(tokens.cache_write);
    if tokens.cache_known {
        bucket.known_input = bucket.known_input.saturating_add(tokens.input);
    }
    bucket.requests = bucket.requests.saturating_add(1);
}

fn timestamp(value: &serde_json::Value) -> Option<i64> {
    value.as_i64().or_else(|| {
        DateTime::parse_from_rfc3339(value.as_str()?)
            .ok()
            .map(|date| date.timestamp_millis())
    })
}

#[tauri::command]
pub(crate) fn has_local_token_usage_cache() -> bool {
    store::path().is_some_and(|path| path.is_file())
}

#[tauri::command]
pub(crate) async fn get_local_token_usage(
    progress: tauri::ipc::Channel<UsageReport>,
    full_rescan: bool,
) -> Result<UsageReport, String> {
    tauri::async_runtime::spawn_blocking(move || {
        sources::scan(full_rescan, |report| {
            let _ = progress.send(report);
        })
    })
    .await
    .map_err(|_| "Local usage scan did not complete".to_string())?
}

#[cfg(test)]
mod tests;
