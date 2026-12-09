//! Versioned usage-only persistence. Raw paths and transcript text are never saved.
use super::inventory::{Job, Kind};
use super::{aggregate, Bucket, Buckets, Event, Source, UsageReport};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashSet};
use std::fs::{self, File, OpenOptions};
use std::io::{BufReader, BufWriter, Write};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct FileStamp {
    len: u64,
    modified: u128,
    wal: Option<(u64, u128)>,
}

fn metadata(path: &Path) -> Option<(u64, u128)> {
    let meta = fs::metadata(path).ok()?;
    let modified = meta.modified().ok()?.duration_since(UNIX_EPOCH).ok()?;
    Some((meta.len(), modified.as_nanos()))
}

impl FileStamp {
    pub(super) fn read(job: &Job) -> Option<Self> {
        let (len, modified) = metadata(&job.path)?;
        let wal = if job.kind == Kind::OpenCodeDb {
            let mut path = job.path.as_os_str().to_os_string();
            path.push("-wal");
            metadata(Path::new(&path))
        } else {
            None
        };
        Some(Self { len, modified, wal })
    }
}

pub(super) fn digest(value: &str) -> String {
    format!("{:x}", Sha256::digest(value.as_bytes()))
}

pub(super) fn job_key(job: &Job) -> String {
    let identity = match job.kind {
        Kind::Antigravity => job.path.ancestors().nth(3).and_then(Path::file_name),
        Kind::OpenCodeJson => job.path.file_name(),
        _ => None,
    }
    .unwrap_or(job.path.as_os_str());
    digest(&format!(
        "{}:{}",
        job.kind.agent(),
        identity.to_string_lossy()
    ))
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub(super) struct CachedFile {
    pub agent: String,
    pub stamp: Option<FileStamp>,
    pub session: Option<String>,
    pub buckets: Vec<Bucket>,
    pub messages: BTreeMap<String, Event>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
pub(super) struct Store {
    pub last_fetched_at: Option<i64>,
    pub sources: Vec<Source>,
    pub files: BTreeMap<String, CachedFile>,
}

pub(super) fn path() -> Option<PathBuf> {
    Some(
        dirs::data_local_dir()?
            .join("QuotaShift")
            .join("local-token-usage-v1.json"),
    )
}

pub(super) fn load(path: &Path) -> Result<Store, String> {
    match File::open(path) {
        Ok(file) => serde_json::from_reader(BufReader::new(file)).map_err(|_| {
            "Saved local usage could not be read. Use Full rescan to rebuild it.".into()
        }),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Store::default()),
        Err(_) => Err("Saved local usage could not be opened.".into()),
    }
}

// Sync a replacement beside the previous cache before renaming over it.
pub(super) fn save(path: &Path, store: &Store) -> Result<(), String> {
    let result = (|| -> Result<(), Box<dyn std::error::Error>> {
        let parent = path.parent().ok_or("Missing cache directory")?;
        fs::create_dir_all(parent)?;
        let temp = path.with_extension("json.tmp");
        let mut options = OpenOptions::new();
        options.write(true).create(true).truncate(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut writer = BufWriter::new(options.open(&temp)?);
        serde_json::to_writer(&mut writer, store)?;
        writer.flush()?;
        writer.get_ref().sync_all()?;
        drop(writer);
        fs::rename(temp, path)?;
        Ok(())
    })();
    result.map_err(|_| "Local usage could not be saved; previous cache was kept.".into())
}

fn merge(buckets: &mut Buckets, row: &Bucket) {
    let key = (
        row.hour_ms,
        row.agent.clone(),
        row.model.clone(),
        row.effort.clone(),
        row.cache.clone(),
    );
    let target = buckets.entry(key).or_insert_with(|| Bucket {
        hour_ms: row.hour_ms,
        agent: row.agent.clone(),
        model: row.model.clone(),
        effort: row.effort.clone(),
        cache: row.cache.clone(),
        ..Bucket::default()
    });
    target.input = target.input.saturating_add(row.input);
    target.output = target.output.saturating_add(row.output);
    target.cached_read = target.cached_read.saturating_add(row.cached_read);
    target.cache_write = target.cache_write.saturating_add(row.cache_write);
    target.known_input = target.known_input.saturating_add(row.known_input);
    target.requests = target.requests.saturating_add(row.requests);
}

impl Store {
    pub(super) fn report(&self) -> UsageReport {
        let mut buckets = Buckets::new();
        let mut sessions = HashSet::new();
        let mut messages: BTreeMap<&str, &Event> = BTreeMap::new();
        let mut files: Vec<_> = self.files.values().collect();
        files.sort_by_key(|file| {
            std::cmp::Reverse(file.stamp.as_ref().map(|stamp| (stamp.len, stamp.modified)))
        });
        for file in files {
            if !self.sources.iter().any(|source| source.agent == file.agent) {
                continue;
            }
            if file.session.as_ref().is_some_and(|id| !sessions.insert(id)) {
                continue;
            }
            for bucket in &file.buckets {
                merge(&mut buckets, bucket);
            }
            for (id, event) in &file.messages {
                let rank = (event.timestamp_ms, event.tokens.output);
                if messages
                    .get(id.as_str())
                    .is_none_or(|old| (old.timestamp_ms, old.tokens.output) <= rank)
                {
                    messages.insert(id, event);
                }
            }
        }
        for event in messages.into_values() {
            aggregate(&mut buckets, "claude", event.clone());
        }
        UsageReport {
            sources: self.sources.clone(),
            buckets: buckets.into_values().collect(),
            last_fetched_at: self.last_fetched_at,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saved_contributions_round_trip_and_deduplicate_sessions() {
        let mut store = Store {
            last_fetched_at: Some(123),
            sources: vec![Source {
                agent: "codex".into(),
                warning: None,
            }],
            ..Store::default()
        };
        let entry = CachedFile {
            agent: "codex".into(),
            session: Some(digest("session")),
            buckets: vec![Bucket {
                agent: "codex".into(),
                input: 100,
                output: 20,
                ..Bucket::default()
            }],
            ..CachedFile::default()
        };
        store.files.insert("one".into(), entry.clone());
        store.files.insert("two".into(), entry);
        let dir = std::env::temp_dir().join(format!("quotashift-usage-{}", rand::random::<u64>()));
        let path = dir.join("usage.json");
        save(&path, &store).unwrap();
        let loaded = load(&path).unwrap();
        assert_eq!(loaded.report().last_fetched_at, Some(123));
        assert_eq!(loaded.report().buckets[0].input, 100);
        save(&path, &loaded).unwrap();
        assert_eq!(load(&path).unwrap().report().buckets[0].output, 20);
        fs::remove_dir_all(dir).unwrap();
    }
}
