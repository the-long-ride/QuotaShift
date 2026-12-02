use chrono::{DateTime, Utc};
use serde_json::Value;

use super::{
    family_for_entry, fraction_from, has_populated_quota_info, selectable_agent_model_ids,
    NormalizedQuotaBucket, QuotaFamily,
};

pub(crate) fn model_is_offered(model: &Value) -> bool {
    ![
        "isInternal",
        "disabled",
        "isDisabled",
        "is_disabled",
        "deprecated",
        "isDeprecated",
    ]
    .iter()
    .any(|key| model.get(key).and_then(Value::as_bool) == Some(true))
        && !["available", "isAvailable"]
            .iter()
            .any(|key| model.get(key).and_then(Value::as_bool) == Some(false))
}

pub(super) fn quota_catalog_entries(
    value: &Value,
) -> Option<impl Iterator<Item = (&str, &Value, Option<QuotaFamily>)>> {
    let models = value
        .get("models")
        .or_else(|| value.pointer("/response/models"))?
        .as_object()?;
    let selectable = selectable_agent_model_ids(value);
    let has_quota = models
        .values()
        .any(|model| model_is_offered(model) && has_catalog_quota(model));

    Some(models.iter().filter_map(move |(id, model)| {
        if super::image::is_image_model(value, id)
            || model.get("isInternal").and_then(Value::as_bool) == Some(true)
        {
            return None;
        }
        let family = family_for_entry(model, Some(id), None);
        if family == Some(QuotaFamily::ClaudeGpt)
            && (!model_is_offered(model)
                || super::premium::is_utility_model_id(id)
                || (has_quota && !has_catalog_quota(model))
                || selectable.as_ref().map_or_else(
                    || model.get("recommended").and_then(Value::as_bool) == Some(false),
                    |ids| !ids.contains(id.as_str()),
                ))
        {
            return None;
        }
        Some((id.as_str(), model, family))
    }))
}

fn has_catalog_quota(model: &Value) -> bool {
    has_populated_quota_info(model) || fraction_from(model).is_some()
}

/// A valid catalog is authoritative even when empty; missing/malformed catalogs
/// leave quota-only fallback available after a failed catalog request.
pub(super) fn available_families(value: &Value) -> Option<Vec<QuotaFamily>> {
    Some(
        quota_catalog_entries(value)?
            .filter_map(|(_, _, family)| family)
            .collect(),
    )
}

fn resets_close(left: Option<&str>, right: Option<&str>) -> bool {
    match (left, right) {
        (Some(a), Some(b)) => {
            if a == b {
                return true;
            }
            if let (Ok(ta), Ok(tb)) = (
                DateTime::parse_from_rfc3339(a),
                DateTime::parse_from_rfc3339(b),
            ) {
                return (ta.with_timezone(&Utc) - tb.with_timezone(&Utc))
                    .num_seconds()
                    .abs()
                    <= 120;
            }
            false
        }
        (None, None) => true,
        _ => false,
    }
}

pub(super) fn shares_gemini_quota(
    argon: &NormalizedQuotaBucket,
    gemini_buckets: &[&NormalizedQuotaBucket],
) -> bool {
    gemini_buckets.iter().any(|gemini| {
        let same_pct = (gemini.remaining_fraction - argon.remaining_fraction).abs() <= 0.01
            || (gemini.remaining_fraction.clamp(0.0, 1.0) * 100.0).round() as u32
                == (argon.remaining_fraction.clamp(0.0, 1.0) * 100.0).round() as u32;
        same_pct && resets_close(gemini.reset_time.as_deref(), argon.reset_time.as_deref())
    })
}
