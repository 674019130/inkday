use super::*;
use sha2::{Digest, Sha256};
use std::{fs, path::Path, sync::OnceLock};
static HANDLE: OnceLock<AppHandle> = OnceLock::new();
unsafe extern "C" {
    fn ink_unlock() -> bool;
    fn ink_shortcut(enabled: bool, cb: extern "C" fn(bool)) -> i32;
    fn ink_hide();
    fn ink_alerts(times: *const std::ffi::c_char) -> i32;
}
extern "C" fn capture(background: bool) {
    if let Some(app) = HANDLE.get()
        && let Some(w) = app.get_webview_window("main")
    {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        let _ = w.emit("quick-note", background);
    }
}
#[tauri::command]
pub fn shortcut(app: AppHandle, enabled: bool) -> Result<(), String> {
    HANDLE.get_or_init(|| app);
    if unsafe { ink_shortcut(enabled, capture) } == 0 {
        Ok(())
    } else {
        Err("⌥⌘I unavailable".into())
    }
}
#[tauri::command]
pub fn hide_capture() {
    unsafe { ink_hide() }
}
#[tauri::command]
pub async fn authenticate() -> Result<bool, String> {
    blocking(|| Ok(unsafe { ink_unlock() })).await
}
#[tauri::command]
pub async fn reminders(times: Vec<i64>) -> Result<(), String> {
    blocking(move || {
        let json = std::ffi::CString::new(serde_json::to_string(&times).unwrap()).unwrap();
        match unsafe { ink_alerts(json.as_ptr()) } {
            0 => Ok(()),
            2 => Err("Notifications disabled in macOS".into()),
            _ => Err("Cannot schedule notifications in this build".into()),
        }
    })
    .await
}
#[tauri::command]
pub fn show_attachment(state: State<'_, AppState>, rel: String) -> Result<(), String> {
    let root = state.root()?;
    let p = vault::resolve(&root, &rel)?
        .canonicalize()
        .map_err(|e| e.to_string())?;
    if !p.starts_with(root.join("attachments")) || !p.is_file() {
        return Err("Invalid attachment".into());
    }
    std::process::Command::new("/usr/bin/open")
        .arg("-R")
        .arg(p)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}
fn snapshot(src: &Path, dst: &Path) -> std::io::Result<()> {
    fs::create_dir(dst)?;
    for entry in fs::read_dir(src)? {
        let item = entry?;
        let name = item.file_name();
        if name == ".git" || vault::is_temp_name(&name.to_string_lossy()) {
            continue;
        }
        let dest = dst.join(&name);
        let kind = item.file_type()?;
        if kind.is_dir() {
            snapshot(&item.path(), &dest)?;
        } else if kind.is_file() {
            fs::copy(item.path(), &dest)?;
            let hash = |path: &Path| -> std::io::Result<_> {
                let mut h = Sha256::new();
                std::io::copy(&mut fs::File::open(path)?, &mut h)?;
                Ok(h.finalize())
            };
            if hash(&item.path())? != hash(&dest)? {
                return Err(std::io::Error::other("Backup verification failed"));
            }
        }
    }
    Ok(())
}
#[tauri::command]
pub async fn backup(
    state: State<'_, AppState>,
    app: AppHandle,
    reveal: bool,
) -> Result<String, String> {
    let root = state.root()?;
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("Backups")
        .join(format!(
            "{:x}",
            Sha256::digest(root.as_os_str().as_encoded_bytes())
        ));
    blocking(move || {
        if base.starts_with(&root) {
            return Err("Backup folder inside journal".into());
        }
        fs::create_dir_all(&base).map_err(|e| e.to_string())?;
        let base = base.canonicalize().map_err(|e| e.to_string())?;
        if base.starts_with(&root) {
            return Err("Backup folder inside journal".into());
        }
        if reveal {
            system::reveal(&base)?;
        } else {
            let n = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_millis();
            let tmp = base.join(format!(".partial-{n}"));
            snapshot(&root, &tmp).map_err(|e| e.to_string())?;
            fs::rename(tmp, base.join(n.to_string())).map_err(|e| e.to_string())?;
        }
        Ok(base.display().to_string())
    })
    .await
}
#[test]
fn verified_snapshot() {
    let d = tempfile::tempdir().unwrap();
    let src = d.path().join("journal");
    fs::create_dir_all(src.join(".git")).unwrap();
    fs::write(src.join("day.md"), "note").unwrap();
    let dest = d.path().join("copy");
    snapshot(&src, &dest).unwrap();
    assert!(!dest.join(".git").exists());
    assert_eq!(fs::read_to_string(dest.join("day.md")).unwrap(), "note");
}
