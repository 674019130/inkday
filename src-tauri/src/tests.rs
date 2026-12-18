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
    assert_eq!((both.pulled, both.pushed), (2, 1));
    assert_eq!(read(&r.b, "journal/2026-01-03.md"), "three\n");
    assert_eq!(read(&r.b, "lists/places.md"), "- [ ] uncommitted\n");

    let back = git::sync(&r.a).unwrap();
    assert_eq!((back.pulled, back.pushed), (1, 0));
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
    assert_eq!(a.pulled, 1, "resolve pushed the result");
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
fn diff_lines_with_heading_context() {
    let (_tmp, root) = new_vault();
    let first = "# 2026-12-14\n\n## 最重要的事\n- [ ] one\n- [ ] two\n- [ ] three\n- [ ] four\n\n## 随记\nrain\n";
    write(&root, "journal/2026-12-14.md", first);
    let c1 = git::commit(&root, "add").unwrap().unwrap();
    let second = first
        .replace("- [ ] two", "- [x] two")
        .replace("rain", "sun");
    write(&root, "journal/2026-12-14.md", &second);
    let c2 = git::commit(&root, "edit").unwrap().unwrap();

    let diff = git::diff(&root, &c2.hash).unwrap();
    let lines: Vec<(&str, &str)> = diff.iter().map(|(s, t)| (*s, t.as_str())).collect();
    assert_eq!(
        lines,
        vec![
            ("@", "journal/2026-12-14.md"),
            ("@", "## 最重要的事"),
            (" ", "- [ ] one"),
            ("-", "- [ ] two"),
            ("+", "- [x] two"),
            (" ", "- [ ] three"),
            ("@", "## 随记"),
            (" ", "## 随记"),
            ("-", "rain"),
            ("+", "sun"),
        ]
    );

    let added = git::diff(&root, &c1.short).unwrap();
    assert_eq!(added[0], ("@", "journal/2026-12-14.md".to_string()));
    assert_eq!(added[1], ("@", "# 2026-12-14".to_string()));
    assert_eq!(added.iter().filter(|(s, _)| *s == "+").count(), 10);

    let root_commit = git::log(&root, 10).unwrap().pop().unwrap();
    let initial = git::diff(&root, &root_commit.hash).unwrap();
    assert_eq!(
        initial,
        vec![
            ("@", ".gitignore".to_string()),
            ("@", "@@ -0,0 +1 @@".to_string()),
            ("+", ".DS_Store".to_string()),
        ]
    );

    fs::remove_file(root.join("journal/2026-12-14.md")).unwrap();
    let c3 = git::commit(&root, "delete").unwrap().unwrap();
    let deleted = git::diff(&root, &c3.hash).unwrap();
    assert_eq!(deleted[0], ("@", "journal/2026-12-14.md".to_string()));
    assert!(deleted.iter().skip(2).all(|(s, _)| *s == "-"));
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
    let line: git::DiffLine = ("+", "x".to_string());
    assert_eq!(serde_json::to_string(&line).unwrap(), r#"["+","x"]"#);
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
    assert!(git::rebase_in_progress(&r.b));
}
