use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;

use crate::vault;
use crate::watch::WriteLog;

pub const NETWORK_TIMEOUT: Duration = Duration::from_secs(30);
/// Commits this file writes by itself. `core/history.ts` puts them into words.
const MERGED: &str = "Merge the remote copy";
const SAVED_MEANWHILE: &str = "Save while syncing";
const FALLBACK_IDENT: [&str; 4] = [
    "-c",
    "user.name=Inkday",
    "-c",
    "user.email=inkday@localhost",
];

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FileChange {
    pub path: String,
    pub status: &'static str,
}

#[derive(Debug, Clone, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GitStatus {
    pub repo: bool,
    pub branch: String,
    pub remote: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub changes: Vec<FileChange>,
    pub conflicts: Vec<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommitFile {
    pub path: String,
    pub add: u32,
    pub del: u32,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Commit {
    pub hash: String,
    pub short: String,
    pub message: String,
    pub time: i64,
    pub author: String,
    pub files: Vec<CommitFile>,
}

#[derive(Debug, Clone, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SyncResult {
    pub ok: bool,
    pub pulled: u32,
    pub pushed: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub offline: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub conflicts: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

impl SyncResult {
    fn done(pulled: u32, pushed: u32) -> Self {
        SyncResult {
            ok: true,
            pulled,
            pushed,
            ..Default::default()
        }
    }

    fn failed(output: &Output, pulled: u32) -> Self {
        SyncResult {
            ok: false,
            pulled,
            offline: output.is_offline().then_some(true),
            error: Some(output.message()),
            ..Default::default()
        }
    }
}

/// One file as a commit left it, and as it was just before.
#[derive(Debug, Clone, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Version {
    pub now: Option<String>,
    pub was: Option<String>,
}

/// What this Mac and the remote hold of a file they disagree on. A side that deleted the file is None.
#[derive(Debug, Clone, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Sides {
    pub mine: Option<String>,
    pub theirs: Option<String>,
    /// Unix time in milliseconds.
    pub mine_time: Option<i64>,
    pub theirs_time: Option<i64>,
    /// Not text, so there is nothing to show of it.
    pub binary: bool,
}

/// Whether an address can take the journal.
#[derive(Debug, Clone, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Probe {
    pub ok: bool,
    pub offline: bool,
    /// Anyone can read it without signing in.
    pub public: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Side {
    Ours,
    Theirs,
}

impl Side {
    pub fn parse(side: &str) -> Result<Side, String> {
        match side {
            "ours" => Ok(Side::Ours),
            "theirs" => Ok(Side::Theirs),
            _ => Err(format!(
                "Unknown side {side:?}; expected \"ours\" or \"theirs\""
            )),
        }
    }
}

#[derive(Debug)]
pub struct Output {
    pub ok: bool,
    pub stdout: String,
    pub stderr: String,
    pub timed_out: bool,
}

impl Output {
    pub fn message(&self) -> String {
        let text = if self.stderr.trim().is_empty() {
            &self.stdout
        } else {
            &self.stderr
        };
        let lines: Vec<&str> = text
            .lines()
            .map(str::trim)
            .filter(|l| !l.is_empty() && !l.starts_with("hint:"))
            .map(|l| {
                l.strip_prefix("fatal: ")
                    .or_else(|| l.strip_prefix("error: "))
                    .unwrap_or(l)
            })
            .collect();
        if lines.is_empty() {
            "Git command failed".to_string()
        } else {
            lines.join("\n")
        }
    }

    /// The remote holds commits that are not here, which is why it took none.
    pub fn is_behind(&self) -> bool {
        self.stderr.contains("(fetch first)") || self.stderr.contains("(non-fast-forward)")
    }

    pub fn is_offline(&self) -> bool {
        const NETWORK: [&str; 13] = [
            "could not resolve host",
            "could not resolve hostname",
            "connection refused",
            "connection timed out",
            "operation timed out",
            "network is unreachable",
            "no route to host",
            "failed to connect",
            "couldn't connect to server",
            "connection reset",
            // An HTTP proxy answering for an unreachable host.
            "returned error: 502",
            "returned error: 503",
            "returned error: 504",
        ];
        let text = self.stderr.to_lowercase();
        self.timed_out || NETWORK.iter().any(|p| text.contains(p))
    }
}

fn command(root: &Path) -> Command {
    let mut cmd = Command::new("git");
    cmd.args(["-c", "core.quotePath=false"])
        .current_dir(root)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_EDITOR", "true")
        .env("GIT_MERGE_AUTOEDIT", "no")
        .env("LC_ALL", "C")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(test)]
    cmd.env("GIT_CONFIG_GLOBAL", "/dev/null")
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .env("GIT_AUTHOR_NAME", "Tester")
        .env("GIT_AUTHOR_EMAIL", "tester@example.com")
        .env("GIT_COMMITTER_NAME", "Tester")
        .env("GIT_COMMITTER_EMAIL", "tester@example.com");
    cmd
}

fn collect<R: Read + Send + 'static>(mut reader: R) -> thread::JoinHandle<Vec<u8>> {
    thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = reader.read_to_end(&mut buf);
        buf
    })
}

/// Runs git and captures its output. With a timeout the process is killed when it runs over,
/// which keeps a hanging network operation from freezing the app.
pub fn run(root: &Path, args: &[&str], timeout: Option<Duration>) -> Result<Output, String> {
    let mut child = command(root)
        .args(args)
        .spawn()
        .map_err(|e| format!("Could not run git ({e}). Is Git installed?"))?;
    let stdout = child.stdout.take().map(collect);
    let stderr = child.stderr.take().map(collect);
    let status = match timeout {
        None => child.wait().map_err(|e| e.to_string())?,
        Some(limit) => {
            let deadline = Instant::now() + limit;
            loop {
                if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
                    break status;
                }
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Ok(Output {
                        ok: false,
                        stdout: String::new(),
                        stderr: "The remote did not respond in time.".to_string(),
                        timed_out: true,
                    });
                }
                thread::sleep(Duration::from_millis(40));
            }
        }
    };
    let text = |h: Option<thread::JoinHandle<Vec<u8>>>| {
        String::from_utf8_lossy(&h.and_then(|h| h.join().ok()).unwrap_or_default()).into_owned()
    };
    Ok(Output {
        ok: status.success(),
        stdout: text(stdout),
        stderr: text(stderr),
        timed_out: false,
    })
}

pub fn git(root: &Path, args: &[&str]) -> Result<String, String> {
    let output = run(root, args, None)?;
    if output.ok {
        Ok(output.stdout)
    } else {
        Err(output.message())
    }
}

/// Commits must not fail just because the user never configured a Git identity.
fn with_ident<'a>(root: &Path, args: &[&'a str]) -> Vec<&'a str> {
    let mut all = Vec::new();
    if !run(root, &["var", "GIT_COMMITTER_IDENT"], None).is_ok_and(|o| o.ok) {
        all.extend(FALLBACK_IDENT);
    }
    all.extend_from_slice(args);
    all
}

fn succeeds(root: &Path, args: &[&str]) -> bool {
    run(root, args, None).is_ok_and(|o| o.ok)
}

fn count(root: &Path, args: &[&str]) -> u32 {
    git(root, args)
        .ok()
        .and_then(|s| s.trim().parse().ok())
        .unwrap_or(0)
}

pub fn is_repo(root: &Path) -> bool {
    root.join(".git").exists() && succeeds(root, &["rev-parse", "--git-dir"])
}

fn has_head(root: &Path) -> bool {
    succeeds(root, &["rev-parse", "--verify", "-q", "HEAD"])
}

fn has_upstream(root: &Path) -> bool {
    succeeds(root, &["rev-parse", "--verify", "-q", "@{upstream}"])
}

fn git_path(root: &Path, name: &str) -> PathBuf {
    let raw = git(root, &["rev-parse", "--git-path", name]).unwrap_or_default();
    let path = PathBuf::from(raw.trim());
    if path.is_absolute() {
        path
    } else {
        root.join(path)
    }
}

pub fn rebase_in_progress(root: &Path) -> bool {
    git_path(root, "rebase-merge").exists() || git_path(root, "rebase-apply").exists()
}

pub fn merge_in_progress(root: &Path) -> bool {
    git_path(root, "MERGE_HEAD").exists()
}

pub fn remote_url(root: &Path) -> Option<String> {
    git(root, &["remote", "get-url", "origin"])
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

pub fn conflicts(root: &Path) -> Result<Vec<String>, String> {
    let raw = git(root, &["diff", "--name-only", "--diff-filter=U", "-z"])?;
    let mut paths: Vec<String> = raw
        .split('\0')
        .filter(|p| !p.is_empty())
        .map(String::from)
        .collect();
    paths.dedup();
    Ok(paths)
}

fn ensure_settled(root: &Path) -> Result<(), String> {
    if rebase_in_progress(root) || merge_in_progress(root) {
        Err("A sync is waiting for conflicts to be resolved.".to_string())
    } else {
        Ok(())
    }
}

/// Initialises a repository when the folder has none. Returns true when it did.
pub fn init(root: &Path) -> Result<bool, String> {
    if root.join(".git").exists() {
        return Ok(false);
    }
    git(root, &["init", "-q", "-b", "main"])?;
    let ignore = root.join(".gitignore");
    let existing = fs::read_to_string(&ignore).unwrap_or_default();
    if !existing.lines().any(|l| l.trim() == ".DS_Store") {
        let mut content = existing;
        if !content.is_empty() && !content.ends_with('\n') {
            content.push('\n');
        }
        content.push_str(".DS_Store\n");
        fs::write(&ignore, content).map_err(|e| format!("Cannot write .gitignore: {e}"))?;
    }
    git(root, &["add", "--", ".gitignore"])?;
    git(
        root,
        &with_ident(root, &["commit", "-q", "-m", "Initialize Inkday vault"]),
    )?;
    Ok(true)
}

pub fn status(root: &Path) -> Result<GitStatus, String> {
    if !is_repo(root) {
        return Ok(GitStatus::default());
    }
    let raw = git(
        root,
        &[
            "status",
            "--porcelain=v2",
            "--branch",
            "-z",
            "--untracked-files=all",
        ],
    )?;
    let mut status = parse_status(&raw);
    if status.branch == "(detached)" {
        for dir in ["rebase-merge", "rebase-apply"] {
            if let Ok(head) = fs::read_to_string(git_path(root, &format!("{dir}/head-name"))) {
                let head = head.trim();
                status.branch = head.strip_prefix("refs/heads/").unwrap_or(head).to_string();
                break;
            }
        }
    }
    status.remote = remote_url(root);
    Ok(status)
}

pub fn parse_status(raw: &str) -> GitStatus {
    let mut status = GitStatus {
        repo: true,
        ..Default::default()
    };
    let mut records = raw.split('\0').filter(|r| !r.is_empty());
    while let Some(record) = records.next() {
        if let Some(header) = record.strip_prefix("# ") {
            if let Some(head) = header.strip_prefix("branch.head ") {
                status.branch = head.to_string();
            } else if let Some(ab) = header.strip_prefix("branch.ab ") {
                for part in ab.split_whitespace() {
                    if let Some(n) = part.strip_prefix('+') {
                        status.ahead = n.parse().unwrap_or(0);
                    } else if let Some(n) = part.strip_prefix('-') {
                        status.behind = n.parse().unwrap_or(0);
                    }
                }
            }
            continue;
        }
        let (kind, rest) = record.split_at(1);
        let rest = rest.trim_start();
        let (path, state) = match kind {
            "1" => {
                let fields: Vec<&str> = rest.splitn(8, ' ').collect();
                let xy = fields.first().copied().unwrap_or("..");
                let state = if xy.contains('A') {
                    "added"
                } else if xy.contains('D') {
                    "deleted"
                } else {
                    "modified"
                };
                (fields.get(7).copied(), state)
            }
            "2" => {
                records.next();
                (rest.splitn(9, ' ').nth(8), "renamed")
            }
            "u" => (rest.splitn(10, ' ').nth(9), "conflict"),
            "?" => (Some(rest), "untracked"),
            _ => (None, ""),
        };
        if let Some(path) = path {
            if state == "conflict" {
                status.conflicts.push(path.to_string());
            }
            status.changes.push(FileChange {
                path: path.to_string(),
                status: state,
            });
        }
    }
    status
}

const LOG_FORMAT: &str = "--format=%x1e%H%x1f%h%x1f%at%x1f%an%x1f%B%x1f";

pub fn parse_log(raw: &str) -> Vec<Commit> {
    raw.split('\x1e')
        .filter_map(|chunk| {
            let fields: Vec<&str> = chunk.splitn(6, '\x1f').collect();
            if fields.len() < 6 {
                return None;
            }
            let files = fields[5]
                .split('\0')
                .map(|t| t.trim_matches('\n'))
                .filter_map(|line| {
                    let mut parts = line.splitn(3, '\t');
                    let add = parts.next()?;
                    let del = parts.next()?;
                    let path = parts.next()?;
                    Some(CommitFile {
                        path: path.to_string(),
                        add: add.parse().unwrap_or(0),
                        del: del.parse().unwrap_or(0),
                    })
                })
                .collect();
            Some(Commit {
                hash: fields[0].trim().to_string(),
                short: fields[1].to_string(),
                time: fields[2].parse::<i64>().unwrap_or(0) * 1000,
                author: fields[3].to_string(),
                message: fields[4].trim().to_string(),
                files,
            })
        })
        .collect()
}

pub fn log(root: &Path, limit: u32) -> Result<Vec<Commit>, String> {
    if limit == 0 || !has_head(root) {
        return Ok(Vec::new());
    }
    let n = format!("-n{limit}");
    let raw = git(
        root,
        &[
            "log",
            &n,
            "--no-renames",
            "--diff-merges=first-parent",
            "--numstat",
            "-z",
            LOG_FORMAT,
            "HEAD",
            "--",
        ],
    )?;
    Ok(parse_log(&raw))
}

fn commit_info(root: &Path, rev: &str) -> Result<Commit, String> {
    let raw = git(
        root,
        &[
            "log",
            "-n1",
            "--no-renames",
            "--diff-merges=first-parent",
            "--numstat",
            "-z",
            LOG_FORMAT,
            rev,
            "--",
        ],
    )?;
    parse_log(&raw)
        .pop()
        .ok_or_else(|| format!("Commit {rev} not found"))
}

fn verify_commit(root: &Path, hash: &str) -> Result<String, String> {
    let hash = hash.trim();
    if hash.is_empty() || hash.starts_with('-') {
        return Err(format!("Invalid commit {hash:?}"));
    }
    let spec = format!("{hash}^{{commit}}");
    git(root, &["rev-parse", "--verify", "-q", &spec])
        .map(|s| s.trim().to_string())
        .map_err(|_| format!("Commit {hash} not found"))
}

fn has_staged_changes(root: &Path) -> bool {
    !succeeds(root, &["diff", "--cached", "--quiet"])
}

pub fn commit(root: &Path, message: &str) -> Result<Option<Commit>, String> {
    let message = message.trim();
    if message.is_empty() {
        return Err("Commit message is empty".to_string());
    }
    ensure_settled(root)?;
    git(root, &["add", "-A"])?;
    if !has_staged_changes(root) {
        return Ok(None);
    }
    git(root, &with_ident(root, &["commit", "-q", "-m", message]))?;
    commit_info(root, "HEAD").map(Some)
}

/// Sends what was committed to the remote. Nothing is asked for on the way: only when the remote turns the
/// push down, because it holds commits this Mac has never seen, are those taken in first.
pub fn sync(root: &Path) -> Result<SyncResult, String> {
    if !is_repo(root) {
        return Err("This vault is not a Git repository".to_string());
    }
    if remote_url(root).is_none() {
        return Ok(SyncResult::done(0, 0));
    }
    if ensure_settled(root).is_err() {
        return Ok(SyncResult {
            ok: false,
            conflicts: Some(conflicts(root)?),
            error: Some("A sync is waiting for conflicts to be resolved.".to_string()),
            ..Default::default()
        });
    }
    let branch = git(root, &["symbolic-ref", "--short", "-q", "HEAD"])
        .map(|s| s.trim().to_string())
        .map_err(|_| "Cannot sync: no branch is checked out".to_string())?;
    let tracking = format!("refs/remotes/origin/{branch}");
    if has_upstream(root) {
        let tracked = git(root, &["rev-parse", "--symbolic-full-name", "@{upstream}"])?;
        if tracked.trim() != tracking {
            return Err(format!(
                "Expected origin/{branch}, found {}",
                tracked.trim()
            ));
        }
    }

    let ahead = unsent(root, &tracking);
    let push = push(root)?;
    if push.ok {
        return Ok(SyncResult::done(0, ahead));
    }
    if !push.is_behind() {
        return Ok(SyncResult::failed(&push, 0));
    }

    let fetch = run(
        root,
        &["fetch", "-q", "--prune", "origin"],
        Some(NETWORK_TIMEOUT),
    )?;
    if !fetch.ok {
        return Ok(SyncResult::failed(&fetch, 0));
    }
    let target = format!("origin/{branch}");
    git(root, &["branch", "-q", "--set-upstream-to", &target])?;
    let pulled = count(root, &["rev-list", "--count", "HEAD..@{upstream}"]);
    if pulled > 0 {
        // Fetching takes a while and people keep writing. What they wrote goes in as a commit of
        // its own, so that it takes part in what follows instead of waiting in the stash.
        commit(root, SAVED_MEANWHILE)?;
        let rebase = run(
            root,
            &with_ident(root, &["rebase", "-q", "--autostash", "@{upstream}"]),
            None,
        )?;
        if !rebase.ok {
            let clashed = !conflicts(root)?.is_empty();
            if rebase_in_progress(root) {
                git(root, &["rebase", "--abort"])?;
            }
            if !clashed {
                return Ok(SyncResult::failed(&rebase, 0));
            }
            if let Some(result) = merge(root)? {
                return Ok(result);
            }
        }
    }
    let ahead = unsent(root, &tracking);
    if ahead > 0 {
        let push = self::push(root)?;
        if !push.ok {
            return Ok(SyncResult::failed(&push, pulled));
        }
    }
    Ok(SyncResult::done(pulled, ahead))
}

fn push(root: &Path) -> Result<Output, String> {
    run(
        root,
        &["push", "-q", "-u", "origin", "HEAD"],
        Some(NETWORK_TIMEOUT),
    )
}

/// Commits the remote is not known to have.
fn unsent(root: &Path, tracking: &str) -> u32 {
    if succeeds(root, &["rev-parse", "--verify", "-q", tracking]) {
        count(root, &["rev-list", "--count", &format!("{tracking}..HEAD")])
    } else {
        count(
            root,
            &["rev-list", "--count", "HEAD", "--not", "--remotes=origin"],
        )
    }
}

/// Both copies changed the same lines. Replaying the local commits one by one would stop at the same page
/// once per commit, each time with a half-written version of it. A merge stops once, with both pages as
/// they are now. The two may also have started apart, as when a repository already held something the
/// first time this Mac was connected to it. Returns None when it went through.
fn merge(root: &Path) -> Result<Option<SyncResult>, String> {
    let merge = run(
        root,
        &with_ident(
            root,
            &[
                "merge",
                "-q",
                "--allow-unrelated-histories",
                "-m",
                MERGED,
                "@{upstream}",
            ],
        ),
        None,
    )?;
    if merge.ok {
        return Ok(None);
    }
    let left = conflicts(root)?;
    if left.is_empty() {
        if merge_in_progress(root) {
            git(root, &["merge", "--abort"])?;
        }
        return Ok(Some(SyncResult::failed(&merge, 0)));
    }
    Ok(Some(SyncResult {
        ok: false,
        conflicts: Some(left),
        ..Default::default()
    }))
}

/// Let Git handle empty resolutions. Never skip a commit on a failed continuation.
fn continue_rebase(root: &Path) -> Result<(), String> {
    let step = run(root, &with_ident(root, &["rebase", "--continue"]), None)?;
    if step.ok || !conflicts(root)?.is_empty() {
        Ok(())
    } else {
        Err(step.message())
    }
}

/// The versions Git keeps of a file in conflict, by index stage: 2 and 3 are the two sides.
fn stages(root: &Path, path: &str) -> Result<Vec<String>, String> {
    vault::relative(path)?;
    let entries = git(root, &["--literal-pathspecs", "ls-files", "-u", "--", path])?;
    let found: Vec<String> = entries
        .lines()
        .filter_map(|line| line.split_whitespace().nth(2).map(String::from))
        .collect();
    if found.is_empty() {
        return Err(format!("{path} is not in conflict"));
    }
    Ok(found)
}

/// Where a side is kept. A merge puts this Mac first. During a rebase git swaps the two: it stands on the
/// remote commits and replays the local ones onto them. Versions before 2.3 left rebases behind.
fn stage_of(root: &Path, side: Side) -> &'static str {
    match (side, rebase_in_progress(root)) {
        (Side::Ours, false) | (Side::Theirs, true) => "2",
        (Side::Theirs, false) | (Side::Ours, true) => "3",
    }
}

fn staged(root: &Path, stage: &str, path: &str) -> Option<String> {
    git(root, &["show", &format!(":{stage}:{path}")]).ok()
}

/// What this Mac has written in the file since it came into conflict. Git leaves the file with both
/// versions marked up in it; saving the page puts plain words back, and those are the ones to keep.
fn rewritten(root: &Path, path: &str, stages: &[String]) -> Option<String> {
    if !["2", "3"].iter().all(|n| stages.iter().any(|s| s == n)) {
        return None;
    }
    let text = vault::read_file(root, path).ok().flatten()?;
    let marked = text.lines().any(|l| l.starts_with("<<<<<<< "));
    (!marked && !text.contains('\0')).then_some(text)
}

pub fn sides(root: &Path, path: &str) -> Result<Sides, String> {
    let kept = stages(root, path)?;
    let (mine, theirs) = (stage_of(root, Side::Ours), stage_of(root, Side::Theirs));
    let read = |stage: &str| {
        kept.iter()
            .any(|s| s == stage)
            .then(|| staged(root, stage, path))
            .flatten()
    };
    let when = |rev: &str| {
        git(root, &["log", "-n1", "--format=%at", rev, "--", path])
            .ok()
            .and_then(|s| s.trim().parse::<i64>().ok())
            .map(|t| t * 1000)
    };
    let (here, there) = if rebase_in_progress(root) {
        ("REBASE_HEAD", "HEAD")
    } else {
        ("HEAD", "MERGE_HEAD")
    };
    let mut out = Sides {
        mine: read(mine),
        theirs: read(theirs),
        mine_time: when(here),
        theirs_time: when(there),
        binary: false,
    };
    if [&out.mine, &out.theirs]
        .iter()
        .any(|t| t.as_ref().is_some_and(|t| t.contains('\0')))
    {
        return Ok(Sides {
            mine: None,
            theirs: None,
            binary: true,
            ..out
        });
    }
    if let Some(text) = rewritten(root, path, &kept) {
        out.mine = Some(text);
    }
    Ok(out)
}

pub fn resolve(root: &Path, path: &str, side: Side) -> Result<(), String> {
    let kept = stages(root, path)?;
    let stage = stage_of(root, side);
    if side == Side::Ours && rewritten(root, path, &kept).is_some() {
        git(root, &["--literal-pathspecs", "add", "--", path])?;
    } else if kept.iter().any(|s| s == stage) {
        let flag = if stage == "2" { "--ours" } else { "--theirs" };
        git(root, &["--literal-pathspecs", "checkout", flag, "--", path])?;
        git(root, &["--literal-pathspecs", "add", "--", path])?;
    } else {
        // The chosen side deleted the file.
        git(root, &["--literal-pathspecs", "rm", "-q", "--", path])?;
    }
    settle(root)
}

/// Settles a file in conflict with words of its own, such as those of both sides together.
pub fn resolve_with(
    root: &Path,
    path: &str,
    content: &str,
    writes: &WriteLog,
) -> Result<(), String> {
    stages(root, path)?;
    vault::write_atomic(root, path, content.as_bytes(), writes)?;
    git(root, &["--literal-pathspecs", "add", "--", path])?;
    settle(root)
}

/// Finishes the sync once no file is left in conflict.
fn settle(root: &Path) -> Result<(), String> {
    if !conflicts(root)?.is_empty() {
        return Ok(());
    }
    if rebase_in_progress(root) {
        continue_rebase(root)?;
    } else if merge_in_progress(root) {
        git(root, &with_ident(root, &["commit", "-q", "-m", MERGED]))?;
    } else {
        return Ok(());
    }
    if ensure_settled(root).is_ok() && remote_url(root).is_some() {
        let push = push(root)?;
        if !push.ok {
            log::warn!("push after resolving failed: {}", push.message());
        }
    }
    Ok(())
}

/// A file at a commit and at the one before it. `hash` may be `HEAD`.
pub fn version(root: &Path, hash: &str, path: &str) -> Result<Version, String> {
    vault::relative(path)?;
    let full = verify_commit(root, hash)?;
    let at = |rev: String| git(root, &["show", &format!("{rev}:{path}")]).ok();
    Ok(Version {
        now: at(full.clone()),
        was: at(format!("{full}^")),
    })
}

pub fn restore(root: &Path, hash: &str) -> Result<Commit, String> {
    ensure_settled(root)?;
    let full = verify_commit(root, hash)?;
    let short = git(root, &["rev-parse", "--short", &full])?
        .trim()
        .to_string();
    git(root, &["add", "-A"])?;
    if has_staged_changes(root) {
        let note = format!("Save before restoring {short}");
        git(root, &with_ident(root, &["commit", "-q", "-m", &note]))?;
    }
    git(root, &["read-tree", "-u", "--reset", &full])?;
    if !has_staged_changes(root) {
        return commit_info(root, "HEAD");
    }
    let message = format!("Restore {short}");
    git(root, &with_ident(root, &["commit", "-q", "-m", &message]))?;
    commit_info(root, "HEAD")
}

/// Asks an address whether it would take the journal, before it becomes the remote. A dry run needs the
/// same rights as the real push and changes nothing at the other end.
pub fn probe(root: &Path, url: &str) -> Result<Probe, String> {
    let url = url.trim();
    if url.is_empty() || url.starts_with('-') {
        return Err("Invalid remote URL".to_string());
    }
    let args: &[&str] = if has_head(root) {
        &[
            "push",
            "-q",
            "--dry-run",
            "--no-verify",
            url,
            "HEAD:refs/heads/inkday-check",
        ]
    } else {
        &["ls-remote", "-q", url]
    };
    let asked = run(root, args, Some(NETWORK_TIMEOUT))?;
    if !asked.ok {
        return Ok(Probe {
            offline: asked.is_offline(),
            error: Some(asked.message()),
            ..Default::default()
        });
    }
    Ok(Probe {
        ok: true,
        public: is_public(root, url),
        ..Default::default()
    })
}

/// The address of a repository on the web, also for one that is reached over ssh.
pub fn web_url(url: &str) -> Option<String> {
    let rest = |p: &str| url.strip_prefix(p);
    let (scheme, place) = if let Some(r) = rest("https://") {
        ("https", r.to_string())
    } else if let Some(r) = rest("http://") {
        ("http", r.to_string())
    } else if let Some(r) = rest("ssh://") {
        let (host, path) = r.split_once('/')?;
        let host = host.split_once(':').map_or(host, |(h, _)| h);
        ("https", format!("{host}/{path}"))
    } else if !url.contains("://") {
        // user@host:path, but not a folder such as ./a:b
        let (host, path) = url.split_once(':')?;
        if host.contains('/') || path.is_empty() {
            return None;
        }
        ("https", format!("{host}/{}", path.trim_start_matches('/')))
    } else {
        return None;
    };
    let (host, path) = place.split_once('/')?;
    let host = host.rsplit_once('@').map_or(host, |(_, h)| h);
    let path = path.trim_end_matches('/').trim_end_matches(".git");
    if host.is_empty() || path.is_empty() {
        return None;
    }
    Some(format!("{scheme}://{host}/{path}.git"))
}

/// Whether a stranger can read the repository. Asked with curl because it brings none of this Mac's
/// credentials along, which Git would. No answer counts as no.
pub fn is_public(root: &Path, url: &str) -> bool {
    let Some(page) = web_url(url) else {
        return false;
    };
    let refs = format!("{page}/info/refs?service=git-upload-pack");
    let proxy = git(root, &["config", "--get", "http.proxy"]).unwrap_or_default();
    let mut cmd = Command::new("curl");
    // -q first: a ~/.curlrc could bring a login of its own
    cmd.args(["-q", "-s", "-L", "--max-time", "10", "-o", "/dev/null"])
        .args(["-w", "%{http_code} %{content_type}"])
        .stdin(Stdio::null());
    if !proxy.trim().is_empty() {
        cmd.args(["-x", proxy.trim()]);
    }
    cmd.args(["--", &refs]).output().is_ok_and(|o| {
        let answer = String::from_utf8_lossy(&o.stdout);
        answer.starts_with("200 ") && answer.contains("git-upload-pack")
    })
}

pub fn set_remote(root: &Path, url: Option<&str>) -> Result<(), String> {
    let url = url.map(str::trim).filter(|u| !u.is_empty());
    if url.is_some_and(|u| u.starts_with('-')) {
        return Err("Invalid remote URL".to_string());
    }
    match (url, remote_url(root).is_some()) {
        (Some(url), true) => git(root, &["remote", "set-url", "origin", url]).map(drop),
        (Some(url), false) => git(root, &["remote", "add", "origin", url]).map(drop),
        (None, true) => git(root, &["remote", "remove", "origin"]).map(drop),
        (None, false) => Ok(()),
    }
}
