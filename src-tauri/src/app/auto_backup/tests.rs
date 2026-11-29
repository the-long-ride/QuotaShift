use super::*;

struct TempDir(PathBuf);

impl TempDir {
    fn new(label: &str) -> Self {
        let path = std::env::temp_dir().join(format!(
            "quotashift-autobackup-{label}-{}-{}",
            std::process::id(),
            rand::random::<u64>()
        ));
        fs::create_dir_all(&path).unwrap();
        Self(path)
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn names_in(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(dir)
        .unwrap()
        .filter_map(|entry| entry.ok())
        .map(|entry| entry.file_name().to_string_lossy().to_string())
        .collect();
    names.sort();
    names
}

#[test]
fn overwrite_on_replaces_the_target_without_tmp_leftovers() {
    let dir = TempDir::new("overwrite");
    let nested = dir.0.join("nested");
    let first = write_auto_backup_file_in_dir(&nested, "QuotaShift-Backup.json", "{\"v\":1}", true)
        .unwrap();
    let second =
        write_auto_backup_file_in_dir(&nested, "QuotaShift-Backup.json", "{\"v\":2}", true)
            .unwrap();
    assert_eq!(first, second);
    assert_eq!(fs::read_to_string(&second).unwrap(), "{\"v\":2}");
    assert_eq!(names_in(&nested), vec!["QuotaShift-Backup.json"]);
}

#[test]
fn overwrite_off_keeps_an_earlier_backup_with_the_same_name() {
    let dir = TempDir::new("keep-earlier");
    let name = "QuotaShift-Backup-2026-11-28.json";
    // A manual run and the scheduled run of the same day build the same file name.
    let manual = write_auto_backup_file_in_dir(&dir.0, name, "manual", false).unwrap();
    let scheduled = write_auto_backup_file_in_dir(&dir.0, name, "scheduled", false).unwrap();
    let third = write_auto_backup_file_in_dir(&dir.0, name, "third", false).unwrap();

    assert_eq!(fs::read_to_string(&manual).unwrap(), "manual");
    assert_eq!(fs::read_to_string(&scheduled).unwrap(), "scheduled");
    assert_eq!(fs::read_to_string(&third).unwrap(), "third");
    assert_eq!(
        names_in(&dir.0),
        vec![
            "QuotaShift-Backup-2026-11-28-2.json",
            "QuotaShift-Backup-2026-11-28-3.json",
            "QuotaShift-Backup-2026-11-28.json",
        ]
    );
}

#[test]
fn overwrite_off_never_touches_a_user_file_it_does_not_own() {
    let dir = TempDir::new("foreign");
    let name = "QuotaShift-Backup-2026-11-28_14-30.json";
    fs::write(dir.0.join(name), "earlier recovery point").unwrap();
    let saved = write_auto_backup_file_in_dir(&dir.0, name, "new", false).unwrap();
    assert_ne!(saved, dir.0.join(name));
    assert_eq!(
        fs::read_to_string(dir.0.join(name)).unwrap(),
        "earlier recovery point"
    );
    assert_eq!(fs::read_to_string(&saved).unwrap(), "new");
}

#[test]
fn a_missing_overwrite_flag_from_the_command_keeps_existing_files() {
    let dir = TempDir::new("default-safe");
    let dir_path = dir.0.to_string_lossy().to_string();
    let first = write_auto_backup_file(
        dir_path.clone(),
        "QuotaShift-Backup.json".to_string(),
        "{\"v\":1}".to_string(),
        None,
    )
    .unwrap();
    let second = write_auto_backup_file(
        dir_path,
        "QuotaShift-Backup.json".to_string(),
        "{\"v\":2}".to_string(),
        None,
    )
    .unwrap();
    assert_ne!(first, second);
    assert_eq!(fs::read_to_string(&first).unwrap(), "{\"v\":1}");
}

#[test]
fn creates_distinct_timestamped_files_without_overwriting() {
    let dir = TempDir::new("timestamped");
    let day =
        write_auto_backup_file_in_dir(&dir.0, "QuotaShift-Backup-2026-11-28.json", "day", false)
            .unwrap();
    let hour = write_auto_backup_file_in_dir(
        &dir.0,
        "QuotaShift-Backup-2026-11-28_14-30.json",
        "hour",
        false,
    )
    .unwrap();
    assert_ne!(day, hour);
    assert_eq!(fs::read_to_string(&day).unwrap(), "day");
    assert_eq!(fs::read_to_string(&hour).unwrap(), "hour");
}

#[test]
fn rejects_invalid_filenames_and_empty_content() {
    let dir = TempDir::new("invalid");
    for overwrite in [true, false] {
        assert!(write_auto_backup_file_in_dir(&dir.0, "../evil.json", "{}", overwrite).is_err());
        assert!(write_auto_backup_file_in_dir(&dir.0, "sub/file.json", "{}", overwrite).is_err());
        assert!(write_auto_backup_file_in_dir(&dir.0, "file.txt", "{}", overwrite).is_err());
        assert!(
            write_auto_backup_file_in_dir(&dir.0, "QuotaShift-Backup.json", "   ", overwrite)
                .is_err()
        );
    }
}
