use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};

use super::ResolvedCredentials;

const CHUNK_SIZE: usize = 1024 * 1024;
const OVERLAP_SIZE: usize = 256;

#[derive(Default)]
struct ScannedCredentials {
    consumer_id: Option<String>,
    consumer_secret: Option<String>,
    enterprise_id: Option<String>,
    enterprise_secret: Option<String>,
}

impl ScannedCredentials {
    fn is_complete(&self) -> bool {
        self.consumer_id.is_some()
            && self.consumer_secret.is_some()
            && self.enterprise_id.is_some()
            && self.enterprise_secret.is_some()
    }
}

fn is_ascii_client_char(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.')
}

fn is_ascii_secret_char(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_')
}

fn scan_client_id(window: &[u8], prefix: &[u8]) -> Option<String> {
    let suffix = b".apps.googleusercontent.com";
    let mut offset = 0;
    while let Some(pos) = window[offset..]
        .windows(prefix.len())
        .position(|slice| slice == prefix)
    {
        let start = offset + pos;
        let mut end = start + prefix.len();
        while end < window.len() && end - start < 120 && is_ascii_client_char(window[end]) {
            end += 1;
        }
        let candidate = &window[start..end];
        if let Some(suffix_pos) = candidate
            .windows(suffix.len())
            .position(|slice| slice == suffix)
        {
            return std::str::from_utf8(&candidate[..suffix_pos + suffix.len()])
                .ok()
                .map(ToOwned::to_owned);
        }
        offset = start + 1;
    }
    None
}

fn scan_paired_gocsp_secret(window: &[u8], marker: &[u8]) -> Option<String> {
    let prefix = b"GOCSPX-";
    let mut offset = 0;
    while let Some(pos) = window[offset..]
        .windows(prefix.len())
        .position(|slice| slice == prefix)
    {
        let start = offset + pos;
        let max_end = window.len().min(start + 64);
        for end in (start + 16)..=max_end {
            if !is_ascii_secret_char(window[end - 1]) {
                break;
            }
            if window.get(end..end + marker.len()) == Some(marker) {
                return std::str::from_utf8(&window[start..end])
                    .ok()
                    .map(ToOwned::to_owned);
            }
        }
        offset = start + 1;
    }
    None
}

fn scan_binary_window(window: &[u8], found: &mut ScannedCredentials) {
    if found.consumer_id.is_none() {
        found.consumer_id = scan_client_id(window, b"1071006060");
    }
    if found.enterprise_id.is_none() {
        found.enterprise_id = scan_client_id(window, b"8843549190");
    }
    if found.consumer_secret.is_none() {
        found.consumer_secret = scan_paired_gocsp_secret(window, b"cloudcode-pa");
    }
    if found.enterprise_secret.is_none() {
        found.enterprise_secret = scan_paired_gocsp_secret(window, b"GEMINI_ENTERPRISE");
    }
}

pub(super) fn resolve_from_language_server_path(path: &Path) -> Option<ResolvedCredentials> {
    let mut file = File::open(path).ok()?;
    let mut buffer = vec![0u8; CHUNK_SIZE + OVERLAP_SIZE];
    let mut carry = 0usize;
    let mut found = ScannedCredentials::default();

    loop {
        let read_bytes = file.read(&mut buffer[carry..carry + CHUNK_SIZE]).ok()?;
        if read_bytes == 0 {
            break;
        }
        let total = carry + read_bytes;
        scan_binary_window(&buffer[..total], &mut found);
        if found.is_complete() {
            break;
        }
        let keep = total.min(OVERLAP_SIZE);
        buffer.copy_within(total - keep..total, 0);
        carry = keep;
    }

    let enterprise_id = found.enterprise_id?;
    let enterprise_secret = found.enterprise_secret?;
    let consumer_id = found
        .consumer_id
        .unwrap_or_else(|| crate::secrets::AG_CONSUMER_CLIENT_ID.to_string());
    let consumer_secret = found
        .consumer_secret
        .unwrap_or_else(|| crate::secrets::AG_CONSUMER_CLIENT_SECRET.to_string());

    Some(ResolvedCredentials {
        consumer_client_id: consumer_id,
        consumer_client_secret: consumer_secret,
        enterprise_client_id: enterprise_id,
        enterprise_client_secret: enterprise_secret,
    })
}

fn find_antigravity_language_server() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        let local = std::env::var("LOCALAPPDATA").ok()?;
        for dir in ["antigravity", "Antigravity", "Antigravity IDE"] {
            let p = PathBuf::from(&local)
                .join("Programs")
                .join(dir)
                .join("resources/bin/language_server.exe");
            if p.is_file() {
                return Some(p);
            }
        }
    }
    #[cfg(target_os = "macos")]
    {
        for c in &[
            "/Applications/Antigravity.app/Contents/Resources/bin/language_server",
            "/Applications/Antigravity IDE.app/Contents/Resources/bin/language_server",
        ] {
            let p = PathBuf::from(c);
            if p.is_file() {
                return Some(p);
            }
        }
    }
    #[cfg(target_os = "linux")]
    {
        for c in &[
            "/usr/lib/antigravity/resources/bin/language_server",
            "/opt/Antigravity/resources/bin/language_server",
        ] {
            let p = PathBuf::from(c);
            if p.is_file() {
                return Some(p);
            }
        }
    }
    None
}

pub(super) fn resolve_from_modern_install() -> Option<ResolvedCredentials> {
    let ls_path = find_antigravity_language_server()?;
    let resolved = resolve_from_language_server_path(&ls_path)?;
    crate::log_eprintln!(
        "[credential_store] resolved OAuth credentials from Antigravity language_server binary"
    );
    Some(resolved)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scans_consumer_and_enterprise_credentials_from_binary_window() {
        let synthetic = concat!(
            "noise-1071006060591-demo.apps.googleusercontent.com\0",
            "GOCSPX-ConsumerDemoSecret12345678cloudcode-pa.sandbox\0",
            "884354919052-demo.apps.googleusercontent.com\0",
            "GOCSPX-EnterpriseDemoSecret12345GEMINI_ENTERPRISE_LICENSE"
        );
        let mut found = ScannedCredentials::default();
        scan_binary_window(synthetic.as_bytes(), &mut found);
        assert_eq!(
            found.consumer_id.as_deref(),
            Some("1071006060591-demo.apps.googleusercontent.com")
        );
        assert_eq!(
            found.consumer_secret.as_deref(),
            Some("GOCSPX-ConsumerDemoSecret12345678")
        );
        assert_eq!(
            found.enterprise_id.as_deref(),
            Some("884354919052-demo.apps.googleusercontent.com")
        );
        assert_eq!(
            found.enterprise_secret.as_deref(),
            Some("GOCSPX-EnterpriseDemoSecret12345")
        );
    }
}
