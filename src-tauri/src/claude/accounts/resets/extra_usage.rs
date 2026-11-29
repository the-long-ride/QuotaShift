use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Token-free extra-usage (pay-as-you-go credit) summary from `/api/oauth/usage`.
///
/// `monthly_limit` and `used_credits` are minor currency units (cents, USD); this is `assumed`
/// from the API shape and cross-checked against `utilization` (= used / limit * 100).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ClaudeExtraUsage {
    pub is_enabled: bool,
    pub monthly_limit: Option<f64>,
    pub used_credits: Option<f64>,
    pub utilization: Option<f64>,
}

/// Parses the `extra_usage` object; `None` when it is absent or not an object.
pub fn parse_extra_usage(value: Option<&Value>) -> Option<ClaudeExtraUsage> {
    let obj = value?.as_object()?;
    let number = |key: &str| obj.get(key).and_then(Value::as_f64);
    Some(ClaudeExtraUsage {
        is_enabled: obj.get("is_enabled").and_then(Value::as_bool) == Some(true),
        monthly_limit: number("monthly_limit"),
        used_credits: number("used_credits"),
        utilization: number("utilization"),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parses_enabled_extra_usage() {
        let body = json!({
            "extra_usage": {
                "is_enabled": true,
                "monthly_limit": 5000,
                "used_credits": 1750,
                "utilization": 35.0
            }
        });
        let parsed = parse_extra_usage(body.get("extra_usage")).expect("present");
        assert!(parsed.is_enabled);
        assert_eq!(parsed.monthly_limit, Some(5000.0));
        assert_eq!(parsed.used_credits, Some(1750.0));
        assert_eq!(parsed.utilization, Some(35.0));
    }

    #[test]
    fn parses_disabled_extra_usage() {
        let body = json!({ "extra_usage": { "is_enabled": false } });
        let parsed = parse_extra_usage(body.get("extra_usage")).expect("present");
        assert!(!parsed.is_enabled);
        assert_eq!(parsed.monthly_limit, None);
    }

    #[test]
    fn missing_or_non_object_extra_usage_is_none() {
        let body = json!({ "five_hour": {} });
        assert_eq!(parse_extra_usage(body.get("extra_usage")), None);
        assert_eq!(parse_extra_usage(Some(&json!(null))), None);
        assert_eq!(parse_extra_usage(Some(&json!("x"))), None);
    }

    #[test]
    fn null_fields_stay_none_for_uncapped_accounts() {
        let body = json!({
            "extra_usage": {
                "is_enabled": true,
                "monthly_limit": null,
                "used_credits": 1750,
                "utilization": null
            }
        });
        let parsed = parse_extra_usage(body.get("extra_usage")).expect("present");
        assert!(parsed.is_enabled);
        assert_eq!(parsed.monthly_limit, None);
        assert_eq!(parsed.used_credits, Some(1750.0));
        assert_eq!(parsed.utilization, None);
    }

    #[test]
    fn old_cache_entries_without_the_field_still_deserialize() {
        use super::super::parse::ClaudeResetCredits;
        let old = json!({
            "status": "none", "count": 0, "grants": [],
            "nearestExpiresAt": null, "reason": null, "fetchedAt": 1
        });
        let credits: ClaudeResetCredits = serde_json::from_value(old).expect("deserializes");
        assert_eq!(credits.extra_usage, None);
    }
}
