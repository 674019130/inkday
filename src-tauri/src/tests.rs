use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tempfile::TempDir;

use crate::git::{self, Side};
use crate::vault;
use crate::watch::{self, WriteLog};

fn write(root: &Path, rel: &str, content: &str) {
    vault::write_atomic(root, rel, content.as_bytes(), &WriteLog::default()).unwrap();
}

fn read(root: &Path, rel: &str) -> String {
    vault::read_file(root, rel).unwrap().unwrap()
}

fn new_vault() -> (TempDir, PathBuf) {
    let tmp = TempDir::new().unwrap();
    let dir = tmp.path().join("vault");
    fs::create_dir(&dir).unwrap();
    let (root, _) = vault::open(dir.to_str().unwrap()).unwrap();
    (tmp, root)
}

/// A bare "remote" plus two clones, `a` and `b`, standing in for two Macs.
struct Remote {
    _tmp: TempDir,
    a: PathBuf,
    b: PathBuf,
}

fn two_macs() -> Remote {
    let tmp = TempDir::new().unwrap();
    let base = tmp.path().canonicalize().unwrap();
    git::git(&base, &["init", "-q", "--bare", "-b", "main", "remote.git"]).unwrap();
    let remote = base.join("remote.git");
    fs::create_dir(base.join("a")).unwrap();
    let (a, _) = vault::open(base.join("a").to_str().unwrap()).unwrap();
    git::set_remote(&a, remote.to_str()).unwrap();
    write(
        &a,
        "journal/2026-01-01.md",
        "# 2026-01-01\n\n## Notes\nfirst\n",
    );
    git::commit(&a, "first day").unwrap().unwrap();
    let first = git::sync(&a).unwrap();
    assert!(first.ok, "{first:?}");
    assert_eq!(first.pushed, 2);
    git::git(&base, &["clone", "-q", "remote.git", "b"]).unwrap();
    let (b, info) = vault::open(base.join("b").to_str().unwrap()).unwrap();
    assert!(info.created, "missing folders are created in a fresh clone");
    Remote { _tmp: tmp, a, b }
}

fn conflict(r: &Remote) {
    let rel = "journal/2026-01-01.md";
    write(&r.a, rel, "# 2026-01-01\n\n## Notes\nfrom a\n");
    git::commit(&r.a, "a edit").unwrap().unwrap();
    assert!(git::sync(&r.a).unwrap().ok);
    write(&r.b, rel, "# 2026-01-01\n\n## Notes\nfrom b\n");
    git::commit(&r.b, "b edit").unwrap().unwrap();
    let result = git::sync(&r.b).unwrap();
    assert!(!result.ok);
    assert_eq!(result.conflicts, Some(vec![rel.to_string()]));
    let status = git::status(&r.b).unwrap();
    assert_eq!(status.conflicts, vec![rel.to_string()]);
    assert_eq!(status.branch, "main");
    assert!(status.changes.iter().any(|c| c.status == "conflict"));
}

#[test]
fn rejects_paths_outside_the_vault() {
    let (tmp, root) = new_vault();
    for bad in [
        "",
        "../x.md",
        "journal/../../x.md",
        "/etc/passwd",
        ".git/config",
        "journal/.git/x",
        "a\0b",
    ] {
        assert!(vault::relative(bad).is_err(), "{bad:?} should be rejected");
        assert!(vault::read_file(&root, bad).is_err(), "{bad:?}");
        assert!(
            vault::write_atomic(&root, bad, b"x", &WriteLog::default()).is_err(),
            "{bad:?}"
        );
    }
    assert_eq!(
        vault::relative("./journal/2026-01-01.md").unwrap(),
        PathBuf::from("journal/2026-01-01.md")
    );

    let outside = tmp.path().join("outside");
    fs::create_dir(&outside).unwrap();
    fs::write(outside.join("secret.md"), "secret").unwrap();
    std::os::unix::fs::symlink(&outside, root.join("link")).unwrap();
    assert!(vault::read_file(&root, "link/secret.md").is_err());
    assert!(vault::write_atomic(&root, "link/new.md", b"x", &WriteLog::default()).is_err());
    assert!(vault::remove_file(&root, "link/secret.md", &WriteLog::default()).is_err());
    assert!(outside.join("secret.md").exists());
    assert!(!outside.join("new.md").exists());
}

#[test]
fn atomic_write_read_and_list() {
    let (_tmp, root) = new_vault();
    write(&root, "journal/2026-12-14.md", "# 2026-12-14\n");
    write(
        &root,
        "journal/2026-12-14.md",
        "# 2026-12-14\n\n## 随记\n下雨\n",
    );
    write(&root, "deep/new/folder/note.md", "x");
    write(&root, ".inkday/projects.md", "- Zen\n");
    write(&root, ".inkday/state.json", "{}");
    write(&root, ".hidden/skip.md", "x");
    vault::write_atomic(
        &root,
        "people/avatars/leo.jpg",
        &[0xff, 0xd8, 0, 1],
        &WriteLog::default(),
    )
    .unwrap();

    assert_eq!(
        read(&root, "journal/2026-12-14.md"),
        "# 2026-12-14\n\n## 随记\n下雨\n"
    );
    assert_eq!(
        fs::read(root.join("people/avatars/leo.jpg")).unwrap(),
        vec![0xff, 0xd8, 0, 1]
    );
    assert_eq!(vault::read_file(&root, "journal/missing.md").unwrap(), None);

    let files = vault::list_files(&root).unwrap();
    assert_eq!(
        files,
        vec![
            ".inkday/projects.md",
            ".inkday/state.json",
            "deep/new/folder/note.md",
            "journal/2026-12-14.md",
        ]
    );
    let leftovers: Vec<_> = fs::read_dir(root.join("journal"))
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    assert_eq!(leftovers, vec!["2026-12-14.md"]);
}

#[test]
fn open_creates_layout_and_initial_commit() {
    let tmp = TempDir::new().unwrap();
    let dir = tmp.path().join("fresh");
    fs::create_dir(&dir).unwrap();
    let (root, info) = vault::open(dir.to_str().unwrap()).unwrap();
    assert!(info.created);
    assert_eq!(info.name, "fresh");
    assert_eq!(info.path, root.to_string_lossy());
    for folder in vault::FOLDERS {
        assert!(root.join(folder).is_dir(), "{folder}");
    }
    assert_eq!(
        fs::read_to_string(root.join(".gitignore")).unwrap(),
        ".DS_Store\n"
    );
    let log = git::log(&root, 10).unwrap();
    assert_eq!(log.len(), 1);
    assert_eq!(
        log[0].files,
        vec![git::CommitFile {
            path: ".gitignore".into(),
            add: 1,
            del: 0
        }]
    );
    let status = git::status(&root).unwrap();
    assert!(status.repo);
    assert_eq!(status.branch, "main");
    assert_eq!(status.remote, None);
    assert!(status.changes.is_empty());

    let (_, again) = vault::open(dir.to_str().unwrap()).unwrap();
    assert!(!again.created);
    assert_eq!(git::log(&root, 10).unwrap().len(), 1);

    assert!(vault::open(tmp.path().join("missing").to_str().unwrap()).is_err());
}

#[test]
fn status_reports_each_kind_of_change() {
    let (_tmp, root) = new_vault();
    write(&root, "journal/keep.md", "keep\n");
    write(&root, "journal/gone.md", "gone\n");
    write(&root, "journal/old name.md", "rename me\n");
    git::commit(&root, "base").unwrap().unwrap();

    write(&root, "journal/keep.md", "keep\nmore\n");
    fs::remove_file(root.join("journal/gone.md")).unwrap();
    git::git(&root, &["mv", "journal/old name.md", "journal/新名字.md"]).unwrap();
    write(&root, "people/leo.md", "leo\n");
    write(&root, "lists/staged.md", "s\n");
    git::git(&root, &["add", "lists/staged.md"]).unwrap();

    let status = git::status(&root).unwrap();
    let mut changes: Vec<(String, &str)> = status
        .changes
        .iter()
        .map(|c| (c.path.clone(), c.status))
        .collect();
    changes.sort();
    assert_eq!(
        changes,
        vec![
            ("journal/gone.md".to_string(), "deleted"),
            ("journal/keep.md".to_string(), "modified"),
            ("journal/新名字.md".to_string(), "renamed"),
            ("lists/staged.md".to_string(), "added"),
            ("people/leo.md".to_string(), "untracked"),
        ]
    );
    assert!(status.conflicts.is_empty());
}

#[test]
fn commit_returns_none_when_clean_and_numstat_otherwise() {
    let (_tmp, root) = new_vault();
    assert_eq!(git::commit(&root, "nothing").unwrap(), None);
    assert!(git::commit(&root, "   ").is_err());

    write(&root, "journal/a.md", "one\ntwo\nthree\n");
    write(&root, "people/leo.md", "leo\n");
    let c = git::commit(&root, "two files").unwrap().unwrap();
    assert_eq!(c.message, "two files");
    assert_eq!(c.author, "Tester");
    assert_eq!(c.hash.len(), 40);
    assert!(c.hash.starts_with(&c.short));
    assert!(c.time > 1_600_000_000_000);
    assert_eq!(
        c.files,
        vec![
            git::CommitFile {
                path: "journal/a.md".into(),
                add: 3,
                del: 0
            },
            git::CommitFile {
                path: "people/leo.md".into(),
                add: 1,
                del: 0
            },
        ]
    );

    write(&root, "journal/a.md", "one\n2\nthree\n");
    git::commit(&root, "edit\n\nwith body").unwrap().unwrap();
    let log = git::log(&root, 10).unwrap();
    assert_eq!(log.len(), 3);
    assert_eq!(log[0].message, "edit\n\nwith body");
    assert_eq!(
        log[0].files,
        vec![git::CommitFile {
            path: "journal/a.md".into(),
            add: 1,
            del: 1
        }]
    );
    assert_eq!(log[1].files.len(), 2);
    assert_eq!(git::log(&root, 1).unwrap().len(), 1);
    assert!(git::log(&root, 0).unwrap().is_empty());
}

#[test]
fn sync_without_remote_is_a_no_op() {
    let (_tmp, root) = new_vault();
    let r = git::sync(&root).unwrap();
    assert!(r.ok);
    assert_eq!((r.pulled, r.pushed), (0, 0));
}

#[test]
fn sync_between_two_macs() {
    let r = two_macs();
    assert_eq!(
        read(&r.b, "journal/2026-01-01.md"),
        "# 2026-01-01\n\n## Notes\nfirst\n"
    );

    write(&r.a, "journal/2026-01-02.md", "two\n");
    git::commit(&r.a, "day two").unwrap().unwrap();
    write(&r.a, "journal/2026-01-03.md", "three\n");
    git::commit(&r.a, "day three").unwrap().unwrap();
    let pushed = git::sync(&r.a).unwrap();
    assert!(pushed.ok);
    assert_eq!((pushed.pulled, pushed.pushed), (0, 2));

    write(&r.b, "people/leo.md", "leo\n");
    git::commit(&r.b, "leo").unwrap().unwrap();
    write(&r.b, "lists/places.md", "- [ ] uncommitted\n");
    let both = git::sync(&r.b).unwrap();
    assert!(both.ok, "{both:?}");
    assert_eq!(
        (both.pulled, both.pushed),
        (2, 2),
        "what was written during the sync goes along"
    );
    assert_eq!(read(&r.b, "journal/2026-01-03.md"), "three\n");
    assert_eq!(read(&r.b, "lists/places.md"), "- [ ] uncommitted\n");

    let back = git::sync(&r.a).unwrap();
    assert_eq!((back.pulled, back.pushed), (2, 0));
    assert_eq!(read(&r.a, "people/leo.md"), "leo\n");

    let status = git::status(&r.a).unwrap();
    assert!(status.remote.is_some());
    assert_eq!((status.ahead, status.behind), (0, 0));

    let idle = git::sync(&r.a).unwrap();
    assert_eq!((idle.ok, idle.pulled, idle.pushed), (true, 0, 0));
}

#[test]
fn status_counts_ahead_and_behind() {
    let r = two_macs();
    write(&r.a, "journal/x.md", "x\n");
    git::commit(&r.a, "x").unwrap().unwrap();
    git::sync(&r.a).unwrap();
    write(&r.b, "journal/y.md", "y\n");
    git::commit(&r.b, "y").unwrap().unwrap();
    git::git(&r.b, &["fetch", "-q"]).unwrap();
    let status = git::status(&r.b).unwrap();
    assert_eq!((status.ahead, status.behind), (1, 1));
}

#[test]
fn conflict_resolved_with_this_macs_version() {
    let r = two_macs();
    conflict(&r);
    let rel = "journal/2026-01-01.md";
    assert!(git::commit(&r.b, "blocked").is_err());
    let again = git::sync(&r.b).unwrap();
    assert_eq!(again.conflicts, Some(vec![rel.to_string()]));

    git::resolve(&r.b, rel, Side::Ours).unwrap();
    assert!(!git::rebase_in_progress(&r.b));
    assert_eq!(read(&r.b, rel), "# 2026-01-01\n\n## Notes\nfrom b\n");
    assert!(git::status(&r.b).unwrap().conflicts.is_empty());

    let a = git::sync(&r.a).unwrap();
    assert!(a.ok);
    assert_eq!(a.pulled, 2, "resolve pushed the edit and the merge");
    assert_eq!(read(&r.a, rel), "# 2026-01-01\n\n## Notes\nfrom b\n");
}

#[test]
fn conflict_resolved_with_the_remote_version() {
    let r = two_macs();
    write(&r.b, "people/mia.md", "mia\n");
    conflict(&r);
    let rel = "journal/2026-01-01.md";
    assert!(git::resolve(&r.b, "journal/other.md", Side::Theirs).is_err());

    git::resolve(&r.b, rel, Side::Theirs).unwrap();
    assert!(!git::rebase_in_progress(&r.b));
    assert_eq!(read(&r.b, rel), "# 2026-01-01\n\n## Notes\nfrom a\n");
    assert_eq!(
        read(&r.b, "people/mia.md"),
        "mia\n",
        "autostash is restored"
    );
    let status = git::status(&r.b).unwrap();
    assert!(status.conflicts.is_empty());
    assert_eq!(status.ahead, 0);
    let after = git::sync(&r.b).unwrap();
    assert!(after.ok);
}

#[test]
fn offline_remote_is_reported() {
    let (_tmp, root) = new_vault();
    git::set_remote(&root, Some("http://127.0.0.1:9/inkday.git")).unwrap();
    let r = git::sync(&root).unwrap();
    assert!(!r.ok);
    assert_eq!(r.offline, Some(true), "{r:?}");
    assert!(r.error.is_some());

    git::set_remote(&root, Some("/definitely/not/a/repo.git")).unwrap();
    let r = git::sync(&root).unwrap();
    assert!(!r.ok);
    assert_eq!(r.offline, None, "{r:?}");
}

#[test]
fn restore_adds_a_commit_instead_of_rewriting_history() {
    let (_tmp, root) = new_vault();
    write(&root, "journal/a.md", "v1\n");
    let v1 = git::commit(&root, "v1").unwrap().unwrap();
    write(&root, "journal/a.md", "v2\n");
    write(&root, "journal/b.md", "added later\n");
    git::commit(&root, "v2").unwrap().unwrap();
    write(&root, "journal/a.md", "unsaved\n");

    let restored = git::restore(&root, &v1.short).unwrap();
    assert_eq!(restored.message, format!("Restore {}", v1.short));
    assert_eq!(read(&root, "journal/a.md"), "v1\n");
    assert!(!root.join("journal/b.md").exists());
    let log = git::log(&root, 10).unwrap();
    let messages: Vec<&str> = log.iter().map(|c| c.message.as_str()).collect();
    assert_eq!(
        messages,
        vec![
            restored.message.as_str(),
            &format!("Save before restoring {}", v1.short),
            "v2",
            "v1",
            "Initialize Inkday vault",
        ]
    );
    assert!(git::status(&root).unwrap().changes.is_empty());
    assert!(git::restore(&root, "--help").is_err());
    assert!(git::restore(&root, "0000000").is_err());
}

#[test]
fn set_remote_adds_replaces_and_removes() {
    let (_tmp, root) = new_vault();
    git::set_remote(&root, None).unwrap();
    git::set_remote(&root, Some("git@github.com:me/journal.git")).unwrap();
    assert_eq!(
        git::remote_url(&root).as_deref(),
        Some("git@github.com:me/journal.git")
    );
    git::set_remote(&root, Some("  https://example.com/j.git ")).unwrap();
    assert_eq!(
        git::remote_url(&root).as_deref(),
        Some("https://example.com/j.git")
    );
    assert!(git::set_remote(&root, Some("--upload-pack=evil")).is_err());
    git::set_remote(&root, Some("")).unwrap();
    assert_eq!(git::remote_url(&root), None);
}

#[test]
fn watcher_filter_ignores_git_temp_files_and_own_writes() {
    let (_tmp, root) = new_vault();
    let writes = WriteLog::default();
    vault::write_atomic(&root, "journal/own.md", b"mine", &writes).unwrap();
    fs::write(root.join("journal/external.md"), "theirs").unwrap();
    let events = [
        root.join("journal/own.md"),
        root.join("journal/external.md"),
        root.join(".git/index"),
        root.join("journal/.own.md.inkday-tmp-1-2"),
        root.join(".DS_Store"),
        root.join(".inkday/projects.md"),
        root.join("journal"),
        root.join("journal/gone.md"),
    ];
    assert_eq!(
        watch::changed_paths(&root, events, &writes),
        vec![
            ".inkday/projects.md",
            "journal/external.md",
            "journal/gone.md"
        ]
    );

    fs::write(root.join("journal/own.md"), "edited elsewhere").unwrap();
    assert_eq!(
        watch::changed_paths(&root, [root.join("journal/own.md")], &writes),
        vec!["journal/own.md"]
    );
}

#[test]
fn watcher_reports_external_changes_only() {
    let (_tmp, root) = new_vault();
    let writes = Arc::new(WriteLog::default());
    let seen = Arc::new(Mutex::new(Vec::<String>::new()));
    let sink = seen.clone();
    let _watcher = watch::watch(root.clone(), writes.clone(), move |paths| {
        sink.lock().unwrap().extend(paths);
    })
    .unwrap();
    std::thread::sleep(Duration::from_millis(300));

    vault::write_atomic(&root, "journal/own.md", b"mine", &writes).unwrap();
    fs::write(root.join("journal/external.md"), "theirs").unwrap();

    let deadline = Instant::now() + Duration::from_secs(5);
    while Instant::now() < deadline
        && !seen
            .lock()
            .unwrap()
            .contains(&"journal/external.md".to_string())
    {
        std::thread::sleep(Duration::from_millis(50));
    }
    std::thread::sleep(Duration::from_millis(500));
    let seen = seen.lock().unwrap();
    assert!(
        seen.contains(&"journal/external.md".to_string()),
        "{seen:?}"
    );
    assert!(!seen.contains(&"journal/own.md".to_string()), "{seen:?}");
}

#[test]
fn status_of_a_plain_folder() {
    let tmp = TempDir::new().unwrap();
    let status = git::status(tmp.path()).unwrap();
    assert!(!status.repo);
}

#[test]
fn serialises_to_the_frontend_shape() {
    let r = git::SyncResult::default();
    assert_eq!(
        serde_json::to_value(&r).unwrap(),
        serde_json::json!({ "ok": false, "pulled": 0, "pushed": 0 })
    );
    assert_eq!(
        serde_json::to_value(git::Sides::default()).unwrap(),
        serde_json::json!({ "mine": null, "theirs": null, "mineTime": null, "theirsTime": null, "binary": false })
    );
    assert_eq!(
        serde_json::to_value(git::Probe::default()).unwrap(),
        serde_json::json!({ "ok": false, "offline": false, "public": false })
    );
}

#[test]
fn only_web_and_mail_urls_can_be_opened() {
    for ok in [
        "https://github.com/674019130/inkday",
        "http://example.com",
        "HTTPS://EXAMPLE.COM",
        "mailto:hi@example.com",
    ] {
        assert!(crate::system::validate_url(ok).is_ok(), "{ok}");
    }
    for bad in [
        "",
        "https://",
        "file:///etc/passwd",
        "/Applications/Calculator.app",
        "javascript:alert(1)",
        "ssh://host",
        "vscode://file/x",
        "-a Calculator",
        "https://example.com/\nx",
    ] {
        assert!(crate::system::validate_url(bad).is_err(), "{bad:?}");
    }
}

#[test]
fn commit_on_another_remote_branch_still_pushes_to_main() {
    let r = two_macs();
    write(&r.a, "journal/2026-01-02.md", "new day");
    git::commit(&r.a, "day two").unwrap();
    git::git(&r.a, &["push", "origin", "HEAD:refs/heads/backup"]).unwrap();
    let result = git::sync(&r.a).unwrap();
    assert_eq!(result.pushed, 1);
    assert!(git::sync(&r.b).unwrap().ok);
    assert_eq!(read(&r.b, "journal/2026-01-02.md"), "new day");
}

#[test]
fn mismatched_tracking_branch_does_not_rebase_main() {
    let r = two_macs();
    git::git(&r.a, &["push", "origin", "HEAD:refs/heads/backup"]).unwrap();
    git::git(&r.a, &["branch", "--set-upstream-to=origin/backup"]).unwrap();
    assert!(git::sync(&r.a).unwrap_err().contains("origin/backup"));
}

#[test]
fn divergent_edits_in_different_files_survive_sync() {
    let r = two_macs();
    write(&r.a, "journal/2026-01-02.md", "from a");
    write(&r.b, "journal/2026-01-03.md", "from b");
    for root in [&r.a, &r.b] {
        git::commit(root, "new day").unwrap();
        assert!(git::sync(root).unwrap().ok);
    }
    assert!(git::sync(&r.a).unwrap().ok);
    for root in [&r.a, &r.b] {
        assert_eq!(read(root, "journal/2026-01-02.md"), "from a");
        assert_eq!(read(root, "journal/2026-01-03.md"), "from b");
    }
}

#[test]
fn index_lock_keeps_conflict_and_working_copy_intact() {
    let r = two_macs();
    conflict(&r);
    let rel = "journal/2026-01-01.md";
    let before = read(&r.b, rel);
    fs::write(r.b.join(".git/index.lock"), "").unwrap();
    assert!(git::resolve(&r.b, rel, Side::Ours).is_err());
    assert_eq!(read(&r.b, rel), before);
    assert!(git::merge_in_progress(&r.b));
}

/// Versions before 2.3 stopped in the middle of a rebase. One may still be waiting when the app is updated.
#[test]
fn a_rebase_left_by_an_older_version_can_be_finished() {
    for (side, text) in [(Side::Ours, "from b"), (Side::Theirs, "from a")] {
        let r = two_macs();
        conflict(&r);
        git::git(&r.b, &["merge", "--abort"]).unwrap();
        assert!(git::git(&r.b, &["rebase", "@{upstream}"]).is_err());
        assert!(git::rebase_in_progress(&r.b));
        assert_eq!(git::sync(&r.b).unwrap().conflicts, Some(vec![DAY.into()]));
        let sides = git::sides(&r.b, DAY).unwrap();
        assert!(sides.mine.unwrap().contains("from b"));
        assert!(sides.theirs.unwrap().contains("from a"));
        assert!(sides.mine_time.is_some() && sides.theirs_time.is_some());
        git::resolve(&r.b, DAY, side).unwrap();
        assert!(read(&r.b, DAY).contains(text));
        assert!(!git::rebase_in_progress(&r.b));
        assert!(git::sync(&r.b).unwrap().ok);
    }
}

const DAY: &str = "journal/2026-01-01.md";

#[test]
fn a_page_changed_in_many_commits_is_asked_about_once() {
    let r = two_macs();
    write(&r.a, DAY, "# 2026-01-01\n\n## Notes\nfrom a\n");
    git::commit(&r.a, "a edit").unwrap().unwrap();
    assert!(git::sync(&r.a).unwrap().ok);
    for text in ["one", "one two", "one two three"] {
        write(&r.b, DAY, &format!("# 2026-01-01\n\n## Notes\n{text}\n"));
        git::commit(&r.b, text).unwrap().unwrap();
    }
    let result = git::sync(&r.b).unwrap();
    assert_eq!(result.conflicts, Some(vec![DAY.to_string()]));
    let sides = git::sides(&r.b, DAY).unwrap();
    assert_eq!(
        sides.mine.as_deref(),
        Some("# 2026-01-01\n\n## Notes\none two three\n"),
        "the page as it is now, not as it was three commits ago"
    );
    assert_eq!(
        sides.theirs.as_deref(),
        Some("# 2026-01-01\n\n## Notes\nfrom a\n")
    );
    assert!(sides.mine_time.is_some() && sides.theirs_time.is_some());
    assert!(!sides.binary);

    let both = "# 2026-01-01\n\n## Notes\nfrom a\none two three\n";
    git::resolve_with(&r.b, DAY, both, &WriteLog::default()).unwrap();
    assert!(!git::merge_in_progress(&r.b));
    assert_eq!(git::status(&r.b).unwrap().ahead, 0, "pushed");
    assert_eq!(read(&r.b, DAY), both);
    assert!(git::sync(&r.a).unwrap().ok);
    assert_eq!(read(&r.a, DAY), both);

    let log = git::log(&r.b, 10).unwrap();
    assert_eq!(log[0].message, "Merge the remote copy");
    assert_eq!(log[0].files[0].path, DAY, "a merge lists what it changed");
    assert!(git::resolve_with(&r.b, DAY, both, &WriteLog::default()).is_err());
}

#[test]
fn words_written_during_a_conflict_are_kept() {
    let r = two_macs();
    conflict(&r);
    assert!(read(&r.b, DAY).contains("<<<<<<< "));
    let later = "# 2026-01-01\n\n## Notes\nfrom b\nand one more line\n";
    write(&r.b, DAY, later);
    assert_eq!(git::sides(&r.b, DAY).unwrap().mine.as_deref(), Some(later));
    git::resolve(&r.b, DAY, Side::Ours).unwrap();
    assert_eq!(read(&r.b, DAY), later);
    assert!(git::sync(&r.a).unwrap().ok);
    assert_eq!(read(&r.a, DAY), later);
}

/// Nothing is asked of the remote unless it turns something down, so what it was sent from elsewhere stays there.
#[test]
fn sending_brings_nothing_in_by_itself() {
    let r = two_macs();
    write(&r.a, "journal/2026-01-02.md", "from a\n");
    git::commit(&r.a, "a day").unwrap().unwrap();
    git::git(&r.b, &["push", "origin", "HEAD:refs/heads/other"]).unwrap();
    let sent = git::sync(&r.a).unwrap();
    assert_eq!((sent.ok, sent.pulled, sent.pushed), (true, 0, 1));
    assert!(!git::git(&r.a, &["branch", "-r"]).unwrap().contains("other"));
}

/// A repository made with a readme, or one an earlier journal went to, shares no history with this one.
#[test]
fn a_repository_that_already_held_something_takes_the_journal_too() {
    let r = two_macs();
    let bare = r.a.parent().unwrap().join("remote.git");
    let (_tmp, root) = new_vault();
    write(&root, DAY, "# 2026-01-01\n\n## Notes\nwritten here\n");
    write(&root, "journal/2026-01-05.md", "only here\n");
    git::commit(&root, "own days").unwrap().unwrap();
    git::set_remote(&root, bare.to_str()).unwrap();
    let met = git::sync(&root).unwrap();
    assert_eq!(met.conflicts, Some(vec![DAY.to_string()]), "{met:?}");
    git::resolve(&root, DAY, Side::Ours).unwrap();
    assert_eq!(git::status(&root).unwrap().ahead, 0, "sent");
    assert!(read(&root, DAY).contains("written here"));
    assert!(git::sync(&r.b).unwrap().ok);
    assert_eq!(read(&r.b, "journal/2026-01-05.md"), "only here\n");
}

#[test]
fn unsaved_words_take_part_in_the_sync() {
    let r = two_macs();
    write(&r.a, DAY, "# 2026-01-01\n\n## Notes\nfrom a\n");
    git::commit(&r.a, "a edit").unwrap().unwrap();
    assert!(git::sync(&r.a).unwrap().ok);
    write(&r.b, DAY, "# 2026-01-01\n\n## Notes\nstill typing\n");
    let result = git::sync(&r.b).unwrap();
    assert_eq!(result.conflicts, Some(vec![DAY.to_string()]));
    git::resolve(&r.b, DAY, Side::Ours).unwrap();
    assert!(read(&r.b, DAY).contains("still typing"));
    assert_eq!(git::git(&r.b, &["stash", "list"]).unwrap(), "");
}

#[test]
fn a_page_deleted_on_one_side_can_go_or_stay() {
    for (side, stays) in [(Side::Ours, false), (Side::Theirs, true)] {
        let r = two_macs();
        write(&r.a, DAY, "# 2026-01-01\n\n## Notes\nfrom a\n");
        git::commit(&r.a, "a edit").unwrap().unwrap();
        assert!(git::sync(&r.a).unwrap().ok);
        fs::remove_file(r.b.join(DAY)).unwrap();
        git::commit(&r.b, "b deletes").unwrap().unwrap();
        assert!(git::sync(&r.b).unwrap().conflicts.is_some());
        let sides = git::sides(&r.b, DAY).unwrap();
        assert_eq!(sides.mine, None);
        assert!(sides.theirs.unwrap().contains("from a"));
        git::resolve(&r.b, DAY, side).unwrap();
        assert_eq!(r.b.join(DAY).exists(), stays);
        assert!(git::sync(&r.b).unwrap().ok);
    }
}

#[test]
fn version_shows_a_page_and_the_one_before() {
    let (_tmp, root) = new_vault();
    write(&root, DAY, "v1\n");
    let v1 = git::commit(&root, "v1").unwrap().unwrap();
    write(&root, DAY, "v2\n");
    git::commit(&root, "v2").unwrap().unwrap();
    let v = git::version(&root, "HEAD", DAY).unwrap();
    assert_eq!(v.now.as_deref(), Some("v2\n"));
    assert_eq!(v.was.as_deref(), Some("v1\n"));
    let v = git::version(&root, &v1.hash, DAY).unwrap();
    assert_eq!(v.was, None);
    let first = git::log(&root, 10).unwrap().pop().unwrap();
    assert_eq!(git::version(&root, &first.hash, DAY).unwrap().now, None);
    assert!(git::version(&root, "HEAD", "../x").is_err());
    assert!(git::version(&root, "--help", DAY).is_err());
}

#[test]
fn probe_asks_before_anything_is_connected() {
    let r = two_macs();
    let bare = r.a.parent().unwrap().join("remote.git");
    let before = git::git(&bare, &["for-each-ref"]).unwrap();
    let ok = git::probe(&r.a, bare.to_str().unwrap()).unwrap();
    assert!(ok.ok && !ok.public && ok.error.is_none(), "{ok:?}");
    assert_eq!(git::git(&bare, &["for-each-ref"]).unwrap(), before);

    let missing = git::probe(&r.a, "/definitely/not/a/repo.git").unwrap();
    assert!(!missing.ok && !missing.offline && missing.error.is_some());
    let away = git::probe(&r.a, "http://127.0.0.1:9/inkday.git").unwrap();
    assert!(!away.ok && away.offline, "{away:?}");
    assert!(git::probe(&r.a, "--upload-pack=evil").is_err());
    assert!(git::probe(&r.a, " ").is_err());
}

#[test]
fn web_url_of_every_way_to_write_an_address() {
    let same = Some("https://github.com/me/journal.git".to_string());
    for url in [
        "git@github.com:me/journal.git",
        "github.com:me/journal",
        "ssh://git@github.com:22/me/journal.git",
        "https://github.com/me/journal",
        "https://token@github.com/me/journal.git/",
    ] {
        assert_eq!(git::web_url(url), same, "{url}");
    }
    for url in ["/Users/me/journal.git", "./a:b", "file:///x/y.git", "me"] {
        assert_eq!(git::web_url(url), None, "{url}");
    }
}

/// Answers one request the way a Git host does, then hangs up.
fn host(answer: &'static str) -> String {
    use std::io::{Read, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/me/journal.git", listener.local_addr().unwrap());
    std::thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        let mut buf = [0; 2048];
        let n = stream.read(&mut buf).unwrap();
        let asked = String::from_utf8_lossy(&buf[..n]).to_lowercase();
        assert!(!asked.contains("authorization:"));
        stream.write_all(answer.as_bytes()).unwrap();
    });
    url
}

#[test]
fn a_repository_strangers_can_read_is_public() {
    let (_tmp, root) = new_vault();
    let open = host(
        "HTTP/1.1 200 OK\r\nContent-Type: application/x-git-upload-pack-advertisement\r\nContent-Length: 0\r\n\r\n",
    );
    assert!(git::is_public(&root, &open));
    let closed = host("HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\n\r\n");
    assert!(!git::is_public(&root, &closed));
    let login = host("HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: 0\r\n\r\n");
    assert!(
        !git::is_public(&root, &login),
        "a sign-in page is no answer"
    );
    assert!(!git::is_public(&root, "/some/folder"));
}
