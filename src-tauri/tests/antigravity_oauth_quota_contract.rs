use std::path::PathBuf;

fn repo_file(path: &str) -> String {
    let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let full_path = manifest.join(path);
    std::fs::read_to_string(&full_path)
        .unwrap_or_else(|error| panic!("failed to read {}: {}", full_path.display(), error))
}

#[test]
fn oauth_requests_antigravity_cloud_scopes() {
    let oauth = repo_file("src/auth/oauth.rs");

    for scope in [
        "https://www.googleapis.com/auth/cloud-platform",
        "https://www.googleapis.com/auth/userinfo.email",
        "https://www.googleapis.com/auth/userinfo.profile",
        "https://www.googleapis.com/auth/cclog",
        "https://www.googleapis.com/auth/experimentsandconfigs",
    ] {
        assert!(
            oauth.contains(scope),
            "missing Antigravity OAuth scope: {scope}"
        );
    }
}

#[test]
fn token_refresh_preserves_original_antigravity_scopes() {
    let quota = repo_file("src/quota/refresh.rs");

    assert!(
        !quota.contains("params.push((\"scope\""),
        "refreshing an Antigravity OAuth token must not narrow the original grant scopes"
    );
}

#[test]
fn cloud_code_uses_prod_for_project_discovery_and_daily_for_quota() {
    let remote = repo_file("src/antigravity/remote.rs");

    assert!(
        remote.contains("https://cloudcode-pa.googleapis.com"),
        "loadCodeAssist must use PROD Cloud Code"
    );
    assert!(
        remote.contains("https://daily-cloudcode-pa.googleapis.com"),
        "quota calls must use DAILY Cloud Code"
    );
    assert!(
        remote.contains("FULL_ELIGIBILITY_CHECK"),
        "loadCodeAssist must request full Antigravity eligibility"
    );
    assert!(
        remote.contains("antigravity/cli/"),
        "quota calls must use an Antigravity CLI user-agent"
    );
    assert!(
        !remote.contains("antigravity/cli/2.0"),
        "QuotaShift must not identify OAuth quota calls as antigravity/cli/2.0"
    );
}

#[test]
fn oauth_cloud_quota_prefers_authoritative_grouped_summary() {
    let remote = repo_file("src/antigravity/remote.rs");
    let usage = repo_file("src/antigravity/usage.rs");

    assert!(
        remote.contains("retrieveUserQuotaSummary"),
        "saved-account cloud quota must expose Antigravity's grouped quota summary endpoint"
    );
    let summary_call = usage
        .find(".retrieve_user_quota_summary(")
        .expect("saved-account quota must request grouped quota summary first");
    let models_call = usage
        .find(".fetch_available_models(")
        .expect("legacy fetchAvailableModels fallback must remain available");
    assert!(
        summary_call < models_call,
        "grouped quota summary must be attempted before fetchAvailableModels"
    );
    for bucket_id in ["gemini-5h", "gemini-weekly", "3p-5h", "3p-weekly"] {
        assert!(
            usage.contains(bucket_id) || repo_file("src/antigravity/quota.rs").contains(bucket_id),
            "quota summary support must recognize explicit bucket {bucket_id}"
        );
    }
}

#[test]
fn oauth_cloud_quota_does_not_fabricate_weekly_from_retrieve_user_quota() {
    let usage = repo_file("src/antigravity/usage.rs");
    let aggregation = repo_file("src/antigravity/quota.rs");
    let frontend = repo_file("../src/components/antigravity/AntigravityQuotaRows.tsx");

    assert!(
        !usage.contains(".retrieve_user_quota("),
        "saved-account OAuth cloud quota must not depend on legacy retrieveUserQuota"
    );
    assert!(
        !aggregation.contains("applied as a shared five-hour and weekly quota"),
        "an unlabeled quota bucket must not be copied into the weekly lane"
    );
    assert!(
        frontend.contains("Unavailable") && frontend.contains("Not available"),
        "missing quota windows must render as unavailable"
    );
}
