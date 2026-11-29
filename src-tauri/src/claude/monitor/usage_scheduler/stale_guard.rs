use super::ClaudeRateLimitWindow;

/// Two reports whose `resets_at` differ by no more than this describe the same window; probes and
/// the `statusLine` payload round the reset time differently.
const SAME_WINDOW_TOLERANCE_SECS: i64 = 60;

/// Where an externally captured window came from; decides which staleness rules apply.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum ExternalSource {
    /// Claude Code `statusLine` payload: whichever session ran last, so it can be out of order.
    StatusLine,
    /// A live usage response (for example the piggybacked reset-credits request). Usage can fall
    /// inside a window there (a reset credit was used), so only expiry and older windows count.
    Api,
}

/// Decides whether an externally captured rate-limit window may replace the stored one. Returns
/// the window to store, or `None` when the report is stale and must be ignored.
///
/// An idle or older Claude Code session keeps reporting the window it last saw. Such a report
/// shows a higher percentage than the fresh window that started after the reset, so it is
/// rejected when:
/// - its `resets_at` has already passed (the percentage belongs to a window that is over),
/// - its `resets_at` is older than the stored window's (it describes a previous window), or
/// - (`statusLine` only) it describes the same window as the stored one but with lower usage
///   (usage never falls within a window, so it is an out-of-order report).
///
/// A window without `resets_at` cannot be judged and is accepted; a stored window that has since
/// expired is replaced by the next probe.
pub(super) fn accept_incoming_window(
    incoming: Option<ClaudeRateLimitWindow>,
    current: Option<&ClaudeRateLimitWindow>,
    now_secs: i64,
    source: ExternalSource,
) -> Option<ClaudeRateLimitWindow> {
    let incoming = incoming?;
    let Some(incoming_reset) = incoming.resets_at else {
        return Some(incoming);
    };
    if incoming_reset <= now_secs {
        return None;
    }

    let Some(current_reset) = current.and_then(|window| window.resets_at) else {
        return Some(incoming);
    };
    if incoming_reset < current_reset - SAME_WINDOW_TOLERANCE_SECS {
        return None;
    }

    let same_window = (incoming_reset - current_reset).abs() <= SAME_WINDOW_TOLERANCE_SECS;
    let regressed = match (
        incoming.used_percentage,
        current.and_then(|window| window.used_percentage),
    ) {
        (Some(new_used), Some(old_used)) => new_used < old_used,
        _ => false,
    };
    if source == ExternalSource::StatusLine && same_window && regressed {
        return None;
    }
    Some(incoming)
}
