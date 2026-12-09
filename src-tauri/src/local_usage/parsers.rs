use super::{timestamp, Event, Tokens};
use serde_json::Value;

fn count(value: &Value, key: &str) -> u64 {
    value[key].as_u64().unwrap_or(0)
}

fn label(value: &Value) -> String {
    value
        .as_str()
        .filter(|text| !text.is_empty())
        .unwrap_or("Unknown")
        .chars()
        .take(128)
        .collect()
}

fn event(time: i64, model: &Value, effort: &Value, tokens: Tokens) -> Option<Event> {
    (tokens.input > 0 || tokens.output > 0).then(|| Event {
        timestamp_ms: time,
        model: label(model),
        effort: label(effort),
        tokens,
    })
}

fn codex_counts(value: &Value) -> Tokens {
    let input = count(value, "input_tokens");
    Tokens {
        input,
        output: count(value, "output_tokens"),
        cached_read: count(value, "cached_input_tokens").min(input),
        cache_write: 0,
        cache_known: value["cached_input_tokens"].is_u64(),
    }
}

#[derive(Default)]
pub(super) struct CodexParser {
    model: Value,
    effort: Value,
    previous: Option<Tokens>,
}

impl CodexParser {
    pub(super) fn parse(&mut self, value: &Value) -> Option<Event> {
        let payload = &value["payload"];
        if value["type"] == "turn_context" {
            self.model = payload["model"].clone();
            self.effort = payload
                .get("effort")
                .or_else(|| payload.get("reasoning_effort"))
                .cloned()
                .unwrap_or_default();
            return None;
        }
        if value["type"] != "event_msg" || payload["type"] != "token_count" {
            return None;
        }
        let time = timestamp(&value["timestamp"])?;
        let info = &payload["info"];
        let total = &info["total_token_usage"];
        let last = &info["last_token_usage"];
        let tokens = if total.is_object() {
            let next = codex_counts(total);
            let previous = self.previous.replace(next);
            if let Some(old) = previous {
                // A cumulative snapshot may be repeated by rate-limit notifications.
                if next.input < old.input || next.output < old.output {
                    return None;
                }
                let input = next.input - old.input;
                Tokens {
                    input,
                    output: next.output - old.output,
                    cached_read: next.cached_read.saturating_sub(old.cached_read).min(input),
                    cache_write: 0,
                    cache_known: next.cache_known && old.cache_known,
                }
            } else if last.is_object() {
                codex_counts(last)
            } else {
                next
            }
        } else if last.is_object() {
            codex_counts(last)
        } else {
            return None;
        };
        event(time, &self.model, &self.effort, tokens)
    }
}

pub(super) fn claude(value: &Value) -> Option<(String, Event)> {
    if value["type"] != "assistant" {
        return None;
    }
    let message = &value["message"];
    let usage = &message["usage"];
    let id = message["id"].as_str()?.to_owned();
    if id.is_empty() || !usage.is_object() {
        return None;
    }
    let cached_read = count(usage, "cache_read_input_tokens");
    let cache_write = count(usage, "cache_creation_input_tokens");
    let input = count(usage, "input_tokens")
        .saturating_add(cached_read)
        .saturating_add(cache_write);
    let tokens = Tokens {
        input,
        output: count(usage, "output_tokens"),
        cached_read,
        cache_write,
        cache_known: usage["cache_read_input_tokens"].is_u64(),
    };
    let item = event(
        timestamp(&value["timestamp"])?,
        &message["model"],
        &message["effort"],
        tokens,
    )?;
    Some((id, item))
}

pub(super) fn antigravity(value: &Value) -> Option<Event> {
    if value["type"] != "PLANNER_RESPONSE" && value["event"] != "PLANNER_RESPONSE" {
        return None;
    }
    let cached_read = count(value, "cache_read_tokens");
    let tokens = Tokens {
        input: count(value, "input_tokens").saturating_add(cached_read),
        output: count(value, "output_tokens"),
        cached_read,
        cache_write: 0,
        cache_known: value["cache_read_tokens"].is_u64(),
    };
    event(
        timestamp(&value["created_at"])?,
        &value["model"],
        &value["effort"],
        tokens,
    )
}

pub(super) fn opencode(value: &Value) -> Option<Event> {
    if value["role"] != "assistant" {
        return None;
    }
    let usage = &value["tokens"];
    if !usage.is_object() {
        return None;
    }
    let cached_read = count(&usage["cache"], "read");
    let cache_write = count(&usage["cache"], "write");
    let tokens = Tokens {
        input: count(usage, "input")
            .saturating_add(cached_read)
            .saturating_add(cache_write),
        output: count(usage, "output").saturating_add(count(usage, "reasoning")),
        cached_read,
        cache_write,
        cache_known: usage["cache"]["read"].is_u64(),
    };
    event(
        timestamp(&value["time"]["created"])?,
        &value["modelID"],
        &value["variant"],
        tokens,
    )
}
