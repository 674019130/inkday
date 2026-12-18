use std::collections::hash_map::DefaultHasher;
use std::collections::{BTreeSet, HashMap};
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use notify_debouncer_mini::notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_mini::{DebounceEventResult, DebouncedEventBatch, Debouncer, new_debouncer};

use crate::vault;

pub const DEBOUNCE: Duration = Duration::from_millis(300);
const OWN_WRITE_WINDOW: Duration = Duration::from_secs(3);

fn hash(bytes: &[u8]) -> u64 {
    let mut hasher = DefaultHasher::new();
    bytes.hash(&mut hasher);
    hasher.finish()
}

/// Remembers recent writes made by the app so the watcher can tell them apart from edits made
/// by other programs. A file counts as ours only while its content still matches what we wrote.
#[derive(Default)]
pub struct WriteLog {
    entries: Mutex<HashMap<PathBuf, (Option<u64>, Instant)>>,
}

impl WriteLog {
    pub fn record(&self, path: PathBuf, bytes: &[u8]) {
        let mut entries = self.entries.lock().unwrap_or_else(|e| e.into_inner());
        entries.retain(|_, (_, at)| at.elapsed() < OWN_WRITE_WINDOW);
        entries.insert(path, (Some(hash(bytes)), Instant::now()));
    }

    pub fn record_removed(&self, path: PathBuf) {
        let mut entries = self.entries.lock().unwrap_or_else(|e| e.into_inner());
        entries.retain(|_, (_, at)| at.elapsed() < OWN_WRITE_WINDOW);
        entries.insert(path, (None, Instant::now()));
    }

    pub fn is_own(&self, path: &Path) -> bool {
        let expected = {
            let entries = self.entries.lock().unwrap_or_else(|e| e.into_inner());
            match entries.get(path) {
                Some((h, at)) if at.elapsed() < OWN_WRITE_WINDOW => *h,
                _ => return false,
            }
        };
        match expected {
            Some(h) => std::fs::read(path).is_ok_and(|bytes| hash(&bytes) == h),
            None => !path.exists(),
        }
    }
}

/// The vault-relative path for an event, or None when it should be ignored
/// (.git, hidden files and folders except .inkday, temp and editor swap files).
pub fn relevant(root: &Path, path: &Path) -> Option<String> {
    let rel = vault::to_rel(root, path)?;
    let parts: Vec<&str> = rel.split('/').collect();
    for (i, part) in parts.iter().enumerate() {
        let allowed_hidden = i == 0 && *part == ".inkday" && parts.len() > 1;
        if (part.starts_with('.') && !allowed_hidden) || *part == "node_modules" {
            return None;
        }
    }
    let name = parts.last()?;
    if vault::is_temp_name(name) || name.ends_with('~') || name.ends_with(".swp") {
        return None;
    }
    Some(rel)
}

pub fn changed_paths(
    root: &Path,
    paths: impl IntoIterator<Item = PathBuf>,
    writes: &WriteLog,
) -> Vec<String> {
    let mut out = BTreeSet::new();
    for path in paths {
        if let Some(rel) = relevant(root, &path)
            && !path.is_dir()
            && !writes.is_own(&path)
        {
            out.insert(rel);
        }
    }
    out.into_iter().collect()
}

pub struct VaultWatcher {
    _debouncer: Debouncer<RecommendedWatcher>,
}

pub fn watch(
    root: PathBuf,
    writes: Arc<WriteLog>,
    on_change: impl Fn(Vec<String>) + Send + 'static,
) -> Result<VaultWatcher, String> {
    let base = root.clone();
    let mut debouncer = new_debouncer(DEBOUNCE, move |result: DebounceEventResult| {
        let paths = match result {
            Ok(DebouncedEventBatch::Events(events)) => {
                changed_paths(&base, events.into_iter().map(|e| e.path), &writes)
            }
            Ok(DebouncedEventBatch::Rescan) => vault::list_files(&base).unwrap_or_default(),
            Ok(_) => Vec::new(),
            Err(e) => {
                log::warn!("vault watcher error: {e}");
                Vec::new()
            }
        };
        if !paths.is_empty() {
            on_change(paths);
        }
    })
    .map_err(|e| format!("Cannot watch the vault: {e}"))?;
    debouncer
        .watcher()
        .watch(&root, RecursiveMode::Recursive)
        .map_err(|e| format!("Cannot watch the vault: {e}"))?;
    Ok(VaultWatcher {
        _debouncer: debouncer,
    })
}
