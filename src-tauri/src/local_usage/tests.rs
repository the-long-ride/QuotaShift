use super::*;
use serde_json::json;

#[test]
fn codex_repeated_cumulative_snapshot_is_not_counted_twice() {
    let mut parser = parsers::CodexParser::default();
    parser.parse(&json!({
        "type": "turn_context",
        "payload": {"model": "gpt-test", "effort": "high"}
    }));
    let record = json!({
        "timestamp": "2026-01-01T10:10:00Z",
        "type": "event_msg",
        "payload": {"type": "token_count", "info": {
            "total_token_usage": {"input_tokens": 100, "cached_input_tokens": 40, "output_tokens": 20, "reasoning_output_tokens": 10},
            "last_token_usage": {"input_tokens": 100, "cached_input_tokens": 40, "output_tokens": 20}
        }}
    });
    let first = parser.parse(&record).unwrap();
    assert_eq!(first.model, "gpt-test");
    assert_eq!(first.effort, "high");
    assert_eq!(first.tokens.input, 100);
    assert_eq!(first.tokens.output, 20);
    assert_eq!(first.tokens.cached_read, 40);
    assert!(parser.parse(&record).is_none());
}

#[test]
fn claude_cache_is_included_once() {
    let (_, event) = parsers::claude(&json!({
        "type": "assistant",
        "timestamp": "2026-01-01T10:10:00Z",
        "message": {"id":"m1", "model":"claude-test", "usage":{
            "input_tokens": 30, "output_tokens": 20, "cache_read_input_tokens": 50,
            "cache_creation_input_tokens": 10
        }}
    }))
    .unwrap();
    assert_eq!(event.tokens.input, 90);
    assert_eq!(event.tokens.output, 20);
    assert_eq!(event.tokens.cached_read, 50);
}

#[test]
fn opencode_has_separate_reasoning_and_cache() {
    let event = parsers::opencode(&json!({
        "role":"assistant", "modelID":"model-test", "variant":"high",
        "time":{"created":1767262200000_i64},
        "tokens":{"input":20,"output":10,"reasoning":5,"cache":{"read":30,"write":40}}
    }))
    .unwrap();
    assert_eq!(event.tokens.input, 90);
    assert_eq!(event.tokens.output, 15);
}

#[test]
fn antigravity_only_counts_recorded_planner_usage() {
    assert!(parsers::antigravity(&json!({"type":"USER_INPUT","input_tokens":20})).is_none());
    let event = parsers::antigravity(&json!({
        "type":"PLANNER_RESPONSE","created_at":"2026-01-01T10:10:00Z",
        "input_tokens":20,"cache_read_tokens":80,"output_tokens":10
    }))
    .unwrap();
    assert_eq!(event.tokens.input, 100);
    assert_eq!(event.tokens.output, 10);
    assert_eq!(event.model, "Unknown");
}

#[test]
fn aggregation_keeps_cache_hit_and_unknown_separate() {
    let mut buckets = Buckets::new();
    let time = timestamp(&json!("2026-01-01T10:23:00Z")).unwrap();
    for known in [true, false] {
        aggregate(
            &mut buckets,
            "codex",
            Event {
                timestamp_ms: time,
                model: "test".into(),
                effort: "Unknown".into(),
                tokens: Tokens {
                    input: 100,
                    output: 10,
                    cached_read: if known { 40 } else { 0 },
                    cache_known: known,
                    cache_write: 0,
                },
            },
        );
    }
    assert_eq!(buckets.len(), 2);
    let hit = buckets.values().find(|row| row.cache == "hit").unwrap();
    assert_eq!(hit.hour_ms, time.div_euclid(HOUR_MS) * HOUR_MS);
    assert_eq!(hit.known_input, 100);
    assert_eq!(hit.input + hit.output, 110);
}
