use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;

use crate::vault;

pub const NETWORK_TIMEOUT: Duration = Duration::from_secs(30);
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

/// Serialised as `[sign, text]`.
pub type DiffLine = (&'static str, String);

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

fn ensure_not_rebasing(root: &Path) -> Result<(), String> {
    if rebase_in_progress(root) {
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
    ensure_not_rebasing(root)?;
    git(root, &["add", "-A"])?;
    if !has_staged_changes(root) {
        return Ok(None);
    }
    git(root, &with_ident(root, &["commit", "-q", "-m", message]))?;
    commit_info(root, "HEAD").map(Some)
}

pub fn sync(root: &Path) -> Result<SyncResult, String> {
    if !is_repo(root) {
        return Err("This vault is not a Git repository".to_string());
    }
    if remote_url(root).is_none() {
        return Ok(SyncResult::done(0, 0));
    }
    if rebase_in_progress(root) {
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

    let fetch = run(
        root,
        &["fetch", "-q", "--prune", "origin"],
        Some(NETWORK_TIMEOUT),
    )?;
    if !fetch.ok {
        return Ok(SyncResult::failed(&fetch, 0));
    }

    let mut upstream = has_upstream(root);
    if upstream {
        let tracked = git(root, &["rev-parse", "--symbolic-full-name", "@{upstream}"])?;
        if tracked.trim() != format!("refs/remotes/origin/{branch}") {
            return Err(format!(
                "Expected origin/{branch}, found {}",
                tracked.trim()
            ));
        }
    }
    let tracking = format!("refs/remotes/origin/{branch}");
    if !upstream && succeeds(root, &["rev-parse", "--verify", "-q", &tracking]) {
        let target = format!("origin/{branch}");
        git(root, &["branch", "-q", "--set-upstream-to", &target])?;
        upstream = true;
    }

    let mut pulled = 0;
    if upstream {
        let behind = count(root, &["rev-list", "--count", "HEAD..@{upstream}"]);
        if behind > 0 {
            let rebase = run(
                root,
                &with_ident(root, &["rebase", "-q", "--autostash", "@{upstream}"]),
                None,
            )?;
            if !rebase.ok {
                let left = conflicts(root)?;
                if !left.is_empty() {
                    return Ok(SyncResult {
                        ok: false,
                        conflicts: Some(left),
                        ..Default::default()
                    });
                }
                if rebase_in_progress(root) {
                    let _ = run(root, &["rebase", "--abort"], None);
                }
                return Ok(SyncResult::failed(&rebase, 0));
            }
            pulled = behind;
        }
    }

    let ahead = if upstream {
        count(root, &["rev-list", "--count", "@{upstream}..HEAD"])
    } else {
        count(
            root,
            &["rev-list", "--count", "HEAD", "--not", "--remotes=origin"],
        )
    };
    let mut pushed = 0;
    if ahead > 0 || !upstream {
        let push = run(
            root,
            &["push", "-q", "-u", "origin", "HEAD"],
            Some(NETWORK_TIMEOUT),
        )?;
        if !push.ok {
            return Ok(SyncResult::failed(&push, pulled));
        }
        pushed = ahead;
    }
    Ok(SyncResult::done(pulled, pushed))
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

pub fn resolve(root: &Path, path: &str, side: Side) -> Result<(), String> {
    vault::relative(path)?;
    if !conflicts(root)?.iter().any(|p| p == path) {
        return Err(format!("{path} is not in conflict"));
    }
    let rebasing = rebase_in_progress(root);
    // During a rebase git swaps the names: `--ours` is the upstream (remote) commit being rebased
    // onto and `--theirs` is the local commit being replayed. Inkday's sides are fixed instead:
    // Ours = this Mac's version, Theirs = the remote version.
    let flag = match (side, rebasing) {
        (Side::Ours, true) | (Side::Theirs, false) => "--theirs",
        (Side::Theirs, true) | (Side::Ours, false) => "--ours",
    };
    let stage = if flag == "--ours" { "2" } else { "3" };
    let entries = git(root, &["--literal-pathspecs", "ls-files", "-u", "--", path])?;
    if entries.is_empty() {
        return Err("Missing conflict index entries".into());
    }
    if entries
        .lines()
        .any(|line| line.split_whitespace().nth(2) == Some(stage))
    {
        git(root, &["--literal-pathspecs", "checkout", flag, "--", path])?;
        git(root, &["--literal-pathspecs", "add", "--", path])?;
    } else {
        // The chosen side deleted the file.
        git(root, &["--literal-pathspecs", "rm", "-q", "--", path])?;
    }
    if rebasing && conflicts(root)?.is_empty() {
        continue_rebase(root)?;
        if !rebase_in_progress(root) && remote_url(root).is_some() {
            let push = run(
                root,
                &["push", "-q", "-u", "origin", "HEAD"],
                Some(NETWORK_TIMEOUT),
            )?;
            if !push.ok {
                log::warn!("push after resolving failed: {}", push.message());
            }
        }
    }
    Ok(())
}

pub fn restore(root: &Path, hash: &str) -> Result<Commit, String> {
    ensure_not_rebasing(root)?;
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

pub fn diff(root: &Path, hash: &str) -> Result<Vec<DiffLine>, String> {
    let full = verify_commit(root, hash)?;
    let raw = git(
        root,
        &[
            "show",
            "--format=",
            "--unified=1",
            "--no-color",
            "--no-ext-diff",
            "--no-renames",
            &full,
            "--",
        ],
    )?;
    Ok(parse_diff(&raw, |path, new_side| {
        let rev = if new_side {
            format!("{full}:{path}")
        } else {
            format!("{full}^:{path}")
        };
        git(root, &["show", &rev]).ok()
    }))
}

fn is_heading(line: &str) -> bool {
    let t = line.trim_start();
    let hashes = t.chars().take_while(|c| *c == '#').count();
    (1..=6).contains(&hashes) && t[hashes..].starts_with([' ', '\t'])
}

struct Hunk {
    header: String,
    old_start: usize,
    new_start: usize,
    lines: Vec<DiffLine>,
}

#[derive(Default)]
struct FileCtx {
    old_path: Option<String>,
    new_path: Option<String>,
    fallback: String,
    announced: bool,
}

fn start_number(header: &str, sign: char) -> usize {
    header
        .split_whitespace()
        .find_map(|t| t.strip_prefix(sign))
        .and_then(|t| t.split(',').next())
        .and_then(|n| n.parse().ok())
        .unwrap_or(0)
}

/// Turns `git show` output into `[sign, text]` lines. Each file starts with an '@' line holding
/// its path; each hunk starts with an '@' line holding the nearest Markdown heading above the
/// first change (or the raw hunk header when the file has none).
pub fn parse_diff(
    raw: &str,
    mut content: impl FnMut(&str, bool) -> Option<String>,
) -> Vec<DiffLine> {
    let mut out: Vec<DiffLine> = Vec::new();
    let mut file = FileCtx::default();
    let mut hunk: Option<Hunk> = None;

    let mut flush = |hunk: &mut Option<Hunk>, file: &FileCtx, out: &mut Vec<DiffLine>| {
        let Some(h) = hunk.take() else { return };
        let first = h.lines.iter().position(|(s, _)| *s != " ").unwrap_or(0);
        let before = &h.lines[..first];
        let heading = if let Some(path) = &file.new_path {
            let line = h.new_start + before.iter().filter(|(s, _)| *s != "-").count();
            let limit = if h.lines.get(first).is_some_and(|(s, _)| *s == "-") {
                line.saturating_sub(1)
            } else {
                line
            };
            content(path, true).and_then(|text| {
                text.lines()
                    .take(limit)
                    .filter(|l| is_heading(l))
                    .last()
                    .map(|l| l.trim().to_string())
            })
        } else if let Some(path) = &file.old_path {
            let limit = h.old_start + before.iter().filter(|(s, _)| *s != "+").count();
            content(path, false).and_then(|text| {
                text.lines()
                    .take(limit)
                    .filter(|l| is_heading(l))
                    .last()
                    .map(|l| l.trim().to_string())
            })
        } else {
            None
        };
        out.push(("@", heading.unwrap_or(h.header)));
        out.extend(h.lines);
    };

    fn announce(file: &mut FileCtx, out: &mut Vec<DiffLine>) {
        if !file.announced {
            let path = file
                .new_path
                .clone()
                .or_else(|| file.old_path.clone())
                .unwrap_or_else(|| file.fallback.clone());
            out.push(("@", path));
            file.announced = true;
        }
    }

    fn side_path(line: &str, prefix: &str) -> Option<String> {
        let path = line[4..].trim_end_matches('\t');
        if path == "/dev/null" {
            None
        } else {
            Some(path.strip_prefix(prefix).unwrap_or(path).to_string())
        }
    }

    for line in raw.lines() {
        if let Some(rest) = line.strip_prefix("diff --git ") {
            flush(&mut hunk, &file, &mut out);
            file = FileCtx {
                fallback: rest
                    .rsplit_once(" b/")
                    .map(|(_, p)| p.to_string())
                    .unwrap_or_else(|| rest.to_string()),
                ..Default::default()
            };
            continue;
        }
        if let Some(h) = hunk.as_mut() {
            match line.chars().next() {
                Some('+') => {
                    h.lines.push(("+", line[1..].to_string()));
                    continue;
                }
                Some('-') => {
                    h.lines.push(("-", line[1..].to_string()));
                    continue;
                }
                Some(' ') => {
                    h.lines.push((" ", line[1..].to_string()));
                    continue;
                }
                None => {
                    h.lines.push((" ", String::new()));
                    continue;
                }
                Some('\\') => continue,
                _ => {}
            }
        }
        if line.starts_with("@@") {
            flush(&mut hunk, &file, &mut out);
            announce(&mut file, &mut out);
            hunk = Some(Hunk {
                old_start: start_number(line, '-'),
                new_start: start_number(line, '+'),
                header: line.to_string(),
                lines: Vec::new(),
            });
        } else if line.starts_with("--- ") {
            file.old_path = side_path(line, "a/");
        } else if line.starts_with("+++ ") {
            file.new_path = side_path(line, "b/");
            announce(&mut file, &mut out);
        } else if line.starts_with("Binary files") {
            announce(&mut file, &mut out);
        }
    }
    flush(&mut hunk, &file, &mut out);
    out
}
