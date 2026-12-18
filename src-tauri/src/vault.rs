use std::fs;
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use serde::Serialize;

use crate::git;
use crate::watch::WriteLog;

pub const FOLDERS: [&str; 5] = ["journal", "people", "people/avatars", "lists", ".inkday"];
const TEMP_MARKER: &str = ".inkday-tmp-";

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct VaultInfo {
    pub path: String,
    pub name: String,
    pub created: bool,
}

/// Opens (and if needed initialises) a vault. Returns the canonical root.
pub fn open(path: &str) -> Result<(PathBuf, VaultInfo), String> {
    let root = Path::new(path)
        .canonicalize()
        .map_err(|e| format!("Cannot open {path}: {e}"))?;
    if !root.is_dir() {
        return Err(format!("{path} is not a folder"));
    }
    let mut created = false;
    for folder in FOLDERS {
        let dir = root.join(folder);
        if !dir.is_dir() {
            fs::create_dir_all(&dir).map_err(|e| format!("Cannot create {folder}/: {e}"))?;
            created = true;
        }
    }
    created |= git::init(&root)?;
    let info = VaultInfo {
        path: root.to_string_lossy().into_owned(),
        name: root
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| root.to_string_lossy().into_owned()),
        created,
    };
    Ok((root, info))
}

/// Validates a vault-relative path: no absolute paths, no `..`, nothing inside `.git`.
pub fn relative(rel: &str) -> Result<PathBuf, String> {
    let invalid = || format!("Invalid path outside the vault: {rel:?}");
    if rel.is_empty() || rel.contains('\0') {
        return Err(invalid());
    }
    let mut clean = PathBuf::new();
    for component in Path::new(rel).components() {
        match component {
            Component::Normal(part) if part != ".git" => clean.push(part),
            Component::CurDir => {}
            _ => return Err(invalid()),
        }
    }
    if clean.as_os_str().is_empty() {
        return Err(invalid());
    }
    Ok(clean)
}

pub fn resolve(root: &Path, rel: &str) -> Result<PathBuf, String> {
    Ok(root.join(relative(rel)?))
}

/// Symlinks inside the vault must not lead outside of it.
fn ensure_inside(root: &Path, path: &Path, rel: &str) -> Result<(), String> {
    let real = path
        .canonicalize()
        .map_err(|e| format!("Cannot access {rel}: {e}"))?;
    if real.starts_with(root) {
        Ok(())
    } else {
        Err(format!("Invalid path outside the vault: {rel:?}"))
    }
}

pub fn is_temp_name(name: &str) -> bool {
    name.contains(TEMP_MARKER)
}

pub fn to_rel(root: &Path, path: &Path) -> Option<String> {
    let rel = path.strip_prefix(root).ok()?;
    let parts: Vec<String> = rel
        .components()
        .map(|c| c.as_os_str().to_string_lossy().into_owned())
        .collect();
    if parts.is_empty() {
        None
    } else {
        Some(parts.join("/"))
    }
}

pub fn list_files(root: &Path) -> Result<Vec<String>, String> {
    let mut out = Vec::new();
    walk(root, root, &mut out).map_err(|e| format!("Cannot list the vault: {e}"))?;
    out.sort();
    Ok(out)
}

fn walk(root: &Path, dir: &Path, out: &mut Vec<String>) -> std::io::Result<()> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let name = entry.file_name();
        let name = name.to_string_lossy();
        let kind = entry.file_type()?;
        if kind.is_dir() {
            let hidden = name.starts_with('.') && !(dir == root && name == ".inkday");
            if hidden || name == "node_modules" || (dir == root && name == "attachments") {
                continue;
            }
            walk(root, &entry.path(), out)?;
        } else if kind.is_file()
            && !name.starts_with('.')
            && (name.ends_with(".md") || name.ends_with(".json"))
            && let Some(rel) = to_rel(root, &entry.path())
        {
            out.push(rel);
        }
    }
    Ok(())
}

pub fn read_file(root: &Path, rel: &str) -> Result<Option<String>, String> {
    let path = resolve(root, rel)?;
    if !path.exists() {
        return Ok(None);
    }
    ensure_inside(root, &path, rel)?;
    match fs::read(&path) {
        Ok(bytes) => String::from_utf8(bytes)
            .map(Some)
            .map_err(|_| format!("{rel} is not valid UTF-8 text")),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("Cannot read {rel}: {e}")),
    }
}

/// Writes through a temp file in the same folder and renames it into place, so a crash never
/// leaves a half-written day file.
pub fn write_atomic(root: &Path, rel: &str, bytes: &[u8], writes: &WriteLog) -> Result<(), String> {
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let path = resolve(root, rel)?;
    let parent = path
        .parent()
        .ok_or_else(|| format!("Invalid path {rel:?}"))?;
    fs::create_dir_all(parent).map_err(|e| format!("Cannot create folder for {rel}: {e}"))?;
    ensure_inside(root, parent, rel)?;
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let temp = parent.join(format!(
        ".{name}{TEMP_MARKER}{}-{}",
        std::process::id(),
        COUNTER.fetch_add(1, Ordering::Relaxed)
    ));
    let result = (|| {
        let mut file = fs::File::create(&temp)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        writes.record(path.clone(), bytes);
        fs::rename(&temp, &path)
    })();
    if let Err(e) = result {
        let _ = fs::remove_file(&temp);
        return Err(format!("Cannot write {rel}: {e}"));
    }
    Ok(())
}

pub fn remove_file(root: &Path, rel: &str, writes: &WriteLog) -> Result<(), String> {
    let path = resolve(root, rel)?;
    if !path.exists() {
        return Ok(());
    }
    ensure_inside(root, &path, rel)?;
    if path.is_dir() {
        return Err(format!("Cannot remove folder {rel}"));
    }
    writes.record_removed(path.clone());
    match fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("Cannot remove {rel}: {e}")),
    }
}
