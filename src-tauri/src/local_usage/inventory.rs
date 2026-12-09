//! Enumerate history once; prioritize recently modified files before old history.

use super::Source;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Kind {
    Codex,
    Claude,
    Antigravity,
    OpenCodeJson,
    OpenCodeDb,
}

impl Kind {
    pub(super) fn agent(self) -> &'static str {
        match self {
            Self::Codex => "codex",
            Self::Claude => "claude",
            Self::Antigravity => "antigravity",
            Self::OpenCodeJson | Self::OpenCodeDb => "opencode",
        }
    }

    pub(super) fn warning(self) -> &'static str {
        match self {
            Self::Codex => "Some Codex rollouts could not be read.",
            Self::Claude => "Some Claude transcripts could not be read.",
            Self::Antigravity => {
                "Some transcripts were unreadable; only recorded transcript counters are included."
            }
            Self::OpenCodeJson => "Some OpenCode messages could not be read.",
            Self::OpenCodeDb => "OpenCode SQLite history could not be read; a compatible local sqlite3 executable is required.",
        }
    }
}

pub(super) struct Job {
    pub kind: Kind,
    pub path: PathBuf,
    pub(super) modified: Option<SystemTime>,
}

pub(super) struct Inventory {
    pub sources: Vec<Source>,
    pub recent: Vec<Job>,
    pub older: Vec<Job>,
    cutoff: SystemTime,
}

fn roots(custom: &str, default: PathBuf) -> Vec<PathBuf> {
    let mut paths = vec![default];
    if let Some(path) = std::env::var_os(custom).map(PathBuf::from) {
        if !paths.contains(&path) {
            paths.push(path);
        }
    }
    paths
}

// Do not follow directory symlinks while enumerating a supported history root.
fn files(root: &Path, matches: impl Fn(&Path) -> bool) -> Vec<PathBuf> {
    let mut result = Vec::new();
    let mut pending = vec![root.to_path_buf()];
    while let Some(directory) = pending.pop() {
        let Ok(entries) = fs::read_dir(directory) else {
            continue;
        };
        for entry in entries.flatten() {
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            if kind.is_dir() {
                pending.push(entry.path());
            } else if kind.is_file() && matches(&entry.path()) {
                result.push(entry.path());
            }
        }
    }
    result
}

fn extension(path: &Path, ext: &str) -> bool {
    path.extension().and_then(|item| item.to_str()) == Some(ext)
}

impl Inventory {
    fn register(&mut self, kind: Kind, roots: &[PathBuf]) -> bool {
        if !roots.iter().any(|root| root.is_dir()) {
            return false;
        }
        self.sources.push(Source {
            agent: kind.agent().to_owned(),
            warning: (kind == Kind::Antigravity).then(|| {
                "Only native brain-transcript counters are included; database-only history is not supported.".to_owned()
            }),
        });
        true
    }

    fn add_files(&mut self, kind: Kind, paths: Vec<PathBuf>) {
        for path in paths {
            let modified = fs::metadata(&path).and_then(|meta| meta.modified()).ok();
            let job = Job {
                kind,
                path,
                modified,
            };
            if modified.is_some_and(|time| time >= self.cutoff) {
                self.recent.push(job);
            } else {
                self.older.push(job);
            }
        }
    }

    fn codex(&mut self, home: &Path) {
        let roots = roots("CODEX_HOME", home.join(".codex"));
        if self.register(Kind::Codex, &roots) {
            for root in roots {
                for folder in ["sessions", "archived_sessions"] {
                    self.add_files(
                        Kind::Codex,
                        files(&root.join(folder), |path| extension(path, "jsonl")),
                    );
                }
            }
        }
    }

    fn claude(&mut self, home: &Path) {
        let roots = roots("CLAUDE_CONFIG_DIR", home.join(".claude"));
        if self.register(Kind::Claude, &roots) {
            for root in roots {
                self.add_files(
                    Kind::Claude,
                    files(&root.join("projects"), |path| extension(path, "jsonl")),
                );
            }
        }
    }

    fn antigravity(&mut self, home: &Path) {
        let gemini = home.join(".gemini");
        let roots = [gemini.join("antigravity"), gemini.join("antigravity-cli")];
        if self.register(Kind::Antigravity, &roots) {
            for root in roots {
                self.add_files(
                    Kind::Antigravity,
                    files(&root.join("brain"), |path| {
                        path.ends_with(".system_generated/logs/transcript.jsonl")
                    }),
                );
            }
        }
    }

    fn opencode(&mut self, home: &Path) {
        let default = std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(".local/share"))
            .join("opencode");
        let roots = roots("OPENCODE_DATA_DIR", default);
        if !self.register(Kind::OpenCodeJson, &roots) {
            return;
        }
        let Some(root) = roots.iter().rev().find(|root| root.is_dir()) else {
            return;
        };
        let db = root.join("opencode.db");
        if db.is_file() {
            // Read a changed database once, including its WAL.
            self.older.push(Job {
                kind: Kind::OpenCodeDb,
                path: db,
                modified: None,
            });
        } else {
            self.add_files(
                Kind::OpenCodeJson,
                files(&root.join("storage/message"), |path| {
                    extension(path, "json")
                }),
            );
        }
    }
}

fn newest_first(jobs: &mut [Job]) {
    jobs.sort_by(|a, b| {
        b.modified
            .cmp(&a.modified)
            .then_with(|| a.path.cmp(&b.path))
    });
}

pub(super) fn discover(home: &Path) -> Inventory {
    let cutoff = SystemTime::now() - Duration::from_secs(7 * 24 * 60 * 60);
    let mut inventory = Inventory {
        sources: Vec::new(),
        recent: Vec::new(),
        older: Vec::new(),
        cutoff,
    };
    inventory.antigravity(home);
    inventory.codex(home);
    inventory.claude(home);
    inventory.opencode(home);
    newest_first(&mut inventory.recent);
    newest_first(&mut inventory.older);
    inventory
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recent_jobs_sort_newest_first_and_unknown_dates_last() {
        let now = SystemTime::now();
        let mut jobs = vec![
            Job {
                kind: Kind::Codex,
                path: "old".into(),
                modified: None,
            },
            Job {
                kind: Kind::Claude,
                path: "earlier".into(),
                modified: Some(now - Duration::from_secs(60)),
            },
            Job {
                kind: Kind::Antigravity,
                path: "latest".into(),
                modified: Some(now),
            },
        ];
        newest_first(&mut jobs);
        assert_eq!(jobs[0].path, PathBuf::from("latest"));
        assert_eq!(jobs[1].path, PathBuf::from("earlier"));
        assert_eq!(jobs[2].path, PathBuf::from("old"));
    }
}
