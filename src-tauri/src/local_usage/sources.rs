use super::inventory::{self, Job, Kind};
use super::store::{self, CachedFile, FileStamp, Store};
use super::{aggregate, parsers, Buckets, UsageReport};
use chrono::Utc;
use serde_json::Value;
use std::collections::HashSet;
use std::fs::File;
use std::io::{BufRead, BufReader};
use std::path::Path;
use std::sync::Mutex;

static SCAN_LOCK: Mutex<()> = Mutex::new(());

fn json_lines(path: &Path, mut visit: impl FnMut(Value)) -> bool {
    let Ok(file) = File::open(path) else {
        return false;
    };
    for line in BufReader::new(file).lines() {
        let Ok(line) = line else {
            return false;
        };
        // Active writers can leave an incomplete last record.
        if let Ok(value) = serde_json::from_str(&line) {
            visit(value);
        }
    }
    true
}

fn read_file(job: &Job, stamp: Option<FileStamp>) -> Option<CachedFile> {
    let mut result = CachedFile {
        agent: job.kind.agent().to_owned(),
        ..CachedFile::default()
    };
    let mut buckets = Buckets::new();
    let ok = match job.kind {
        Kind::Codex => {
            let mut parser = parsers::CodexParser::default();
            json_lines(&job.path, |value| {
                if value["type"] == "session_meta" {
                    if let Some(id) = value["payload"]["id"].as_str() {
                        result.session = Some(store::digest(id));
                    }
                }
                if let Some(event) = parser.parse(&value) {
                    aggregate(&mut buckets, "codex", event);
                }
            })
        }
        Kind::Claude => json_lines(&job.path, |value| {
            if let Some((id, event)) = parsers::claude(&value) {
                let id = store::digest(&id);
                let rank = (event.timestamp_ms, event.tokens.output);
                if result
                    .messages
                    .get(&id)
                    .is_none_or(|old| (old.timestamp_ms, old.tokens.output) <= rank)
                {
                    result.messages.insert(id, event);
                }
            }
        }),
        Kind::Antigravity => json_lines(&job.path, |value| {
            if let Some(event) = parsers::antigravity(&value) {
                aggregate(&mut buckets, "antigravity", event);
            }
        }),
        Kind::OpenCodeJson => {
            let value = File::open(&job.path)
                .ok()
                .and_then(|file| serde_json::from_reader(BufReader::new(file)).ok())?;
            if let Some(event) = parsers::opencode(&value) {
                aggregate(&mut buckets, "opencode", event);
            }
            true
        }
        Kind::OpenCodeDb => read_opencode_db(&job.path, &mut buckets),
    };
    if !ok {
        return None;
    }
    // If the source changes during the read, retry on the next update.
    result.stamp = stamp.filter(|before| FileStamp::read(job).as_ref() == Some(before));
    result.buckets = buckets.into_values().collect();
    Some(result)
}

// Query only usage metadata, never prompts or message parts. The SQLite CLI is optional.
fn read_opencode_db(db: &Path, buckets: &mut Buckets) -> bool {
    let sql = "SELECT json_object('role','assistant','modelID',json_extract(data,'$.modelID'),\
               'variant',json_extract(data,'$.variant'),'time',json_object('created',time_created),\
               'tokens',json_extract(data,'$.tokens')) FROM message \
               WHERE json_valid(data) AND json_extract(data,'$.role')='assistant';";
    let output = crate::run_cmd(std::process::Command::new("sqlite3"))
        .arg("-readonly")
        .arg("-batch")
        .arg("-noheader")
        .arg(db)
        .arg(sql)
        .output();
    let Ok(output) = output else {
        return false;
    };
    if !output.status.success() {
        return false;
    }
    for line in BufReader::new(output.stdout.as_slice())
        .lines()
        .map_while(Result::ok)
    {
        if let Ok(value) = serde_json::from_str(&line) {
            if let Some(event) = parsers::opencode(&value) {
                aggregate(buckets, "opencode", event);
            }
        }
    }
    true
}

fn collect_job(state: &mut Store, job: Job, seen: &mut HashSet<String>) -> bool {
    let key = store::job_key(&job);
    if !seen.insert(key.clone()) {
        return true;
    }
    let stamp = FileStamp::read(&job);
    if stamp.is_some()
        && state
            .files
            .get(&key)
            .is_some_and(|file| file.stamp == stamp)
    {
        return true;
    }
    if let Some(file) = read_file(&job, stamp) {
        // A migration from legacy JSON to a SQLite database replaces, not adds to,
        // legacy OpenCode data. The database is the authoritative message store.
        if job.kind == Kind::OpenCodeDb {
            state
                .files
                .retain(|id, entry| entry.agent != "opencode" || id == &key);
        }
        state.files.insert(key, file);
        return true;
    }
    if let Some(file) = state.files.get_mut(&key) {
        file.stamp = None;
    }
    if let Some(source) = state
        .sources
        .iter_mut()
        .find(|source| source.agent == job.kind.agent())
    {
        source.warning = Some(job.kind.warning().to_owned());
    }
    false
}

pub(super) fn scan(
    full_rescan: bool,
    mut progress: impl FnMut(UsageReport),
) -> Result<UsageReport, String> {
    let _guard = SCAN_LOCK
        .lock()
        .map_err(|_| "Local usage scan lock failed")?;
    let path = store::path().ok_or("Local usage cache directory is unavailable")?;
    let home = dirs::home_dir().ok_or("Home directory is unavailable")?;
    let previous = match store::load(&path) {
        Ok(state) => state,
        Err(_) if full_rescan => Store::default(),
        Err(error) => return Err(error),
    };
    let had_cache = previous.last_fetched_at.is_some();
    if had_cache {
        progress(previous.report());
    }
    let inventory = inventory::discover(&home);
    let mut state = if full_rescan {
        Store::default()
    } else {
        previous
    };
    state.sources = inventory.sources;
    let mut seen = HashSet::new();
    let mut complete = true;
    for job in inventory.recent {
        complete &= collect_job(&mut state, job, &mut seen);
    }
    if !had_cache && !inventory.older.is_empty() {
        progress(state.report());
    }
    for job in inventory.older {
        complete &= collect_job(&mut state, job, &mut seen);
    }
    // Never replace a previously saved cache with an incomplete full rebuild.
    if full_rescan && had_cache && !complete {
        return Err("Some history could not be read. Previous usage was kept.".into());
    }
    state.last_fetched_at = Some(Utc::now().timestamp_millis());
    store::save(&path, &state)?;
    Ok(state.report())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unchanged_files_are_reused_and_changed_files_replace_their_totals() {
        let dir = std::env::temp_dir().join(format!("quotashift-usage-{}", rand::random::<u64>()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("message.json");
        let job = || Job {
            kind: Kind::OpenCodeJson,
            path: path.clone(),
            modified: None,
        };
        let write = |input| {
            let value = serde_json::json!({
                "role": "assistant",
                "time": {"created": 1767262200000_i64},
                "tokens": {"input": input, "output": 20}
            });
            std::fs::write(&path, value.to_string()).unwrap();
        };
        let mut state = Store {
            sources: vec![super::super::Source {
                agent: "opencode".into(),
                warning: None,
            }],
            ..Store::default()
        };
        write(100);
        assert!(collect_job(&mut state, job(), &mut HashSet::new()));
        assert_eq!(state.report().buckets[0].input, 100);
        assert!(collect_job(&mut state, job(), &mut HashSet::new()));
        assert_eq!(state.report().buckets[0].input, 100);
        write(1000);
        assert!(collect_job(&mut state, job(), &mut HashSet::new()));
        assert_eq!(state.report().buckets[0].input, 1000);
        std::fs::write(&path, "incomplete").unwrap();
        assert!(!collect_job(&mut state, job(), &mut HashSet::new()));
        assert_eq!(state.report().buckets[0].input, 1000);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
