use super::*;
use sha2::{Digest, Sha256};
use std::{fs, path::Path, sync::OnceLock};
static HANDLE: OnceLock<AppHandle> = OnceLock::new();
unsafe extern "C" {
    fn ink_unlock() -> bool;
    fn ink_shortcut(enabled: bool, cb: extern "C" fn(bool)) -> i32;
    fn ink_hide();
    fn ink_tap(strong: bool);
    fn ink_alerts(times: *const std::ffi::c_char) -> i32;
    fn ink_copy_rich(html: *const std::ffi::c_char, text: *const std::ffi::c_char) -> bool;
    fn ink_copy_png(bytes: *const u8, len: std::ffi::c_ulong) -> bool;
    fn ink_book(
        html: *const std::ffi::c_char,
        spec: *const std::ffi::c_char,
        bytes: *mut *mut u8,
        len: *mut std::ffi::c_ulong,
    ) -> *mut std::ffi::c_char;
    fn free(p: *mut std::ffi::c_void);
}
/// Where the last export went, so it can be shown without the page ever naming a path.
static EXPORTED: Mutex<Option<PathBuf>> = Mutex::new(None);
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
pub fn tap(strong: bool) {
    unsafe { ink_tap(strong) }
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

fn sanitize_export_name(name: &str, fallback: &str, ext: &str) -> String {
    let base = Path::new(name)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .chars()
        .filter(|c| !c.is_control() && !matches!(c, '/' | '\\' | ':'))
        .collect::<String>();
    let trimmed = base.trim().trim_start_matches('.');
    if trimmed.is_empty() {
        format!("{fallback}{ext}")
    } else if trimmed.to_ascii_lowercase().ends_with(ext) {
        trimmed.to_string()
    } else {
        format!("{trimmed}{ext}")
    }
}

fn write_export(path: &Path, content: &[u8]) -> Result<(), String> {
    fs::write(path, content).map_err(|e| e.to_string())
}

/// Asks where to save; `None` when the dialog is cancelled.
async fn pick(
    app: AppHandle,
    name: String,
    filter: (&'static str, &'static str),
) -> Result<Option<PathBuf>, String> {
    let picked = blocking(move || {
        Ok(app
            .dialog()
            .file()
            .set_file_name(&name)
            .add_filter(filter.0, &[filter.1])
            .blocking_save_file())
    })
    .await?;
    picked
        .map(|file| file.into_path().map_err(|e| e.to_string()))
        .transpose()
}

/// Makes the file at `path` and answers with its name.
async fn put<F>(path: PathBuf, make: F) -> Result<String, String>
where
    F: FnOnce() -> Result<Vec<u8>, String> + Send + 'static,
{
    blocking(move || {
        write_export(&path, &make()?)?;
        let name = path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| path.to_string_lossy().into_owned());
        *EXPORTED.lock().unwrap_or_else(|e| e.into_inner()) = Some(path);
        Ok(name)
    })
    .await
}

/// Asks where to save, writes the file and answers with its name; `None` when the dialog is cancelled.
async fn save_as(
    app: AppHandle,
    name: String,
    filter: (&'static str, &'static str),
    content: Vec<u8>,
) -> Result<Option<String>, String> {
    match pick(app, name, filter).await? {
        Some(path) => put(path, move || Ok(content)).await.map(Some),
        None => Ok(None),
    }
}

#[tauri::command]
pub async fn reveal_export() -> Result<(), String> {
    let path = EXPORTED.lock().unwrap_or_else(|e| e.into_inner()).clone();
    let path = path.filter(|p| p.is_file()).ok_or("The file has moved")?;
    blocking(move || system::show(&path)).await
}

/// Binds laid-out pages into a PDF. See `ink_book` for what `spec` holds.
fn bind(html: String, spec: String) -> Result<Vec<u8>, String> {
    let c = |s: String| std::ffi::CString::new(s.replace('\0', "")).unwrap();
    let (html, spec) = (c(html), c(spec));
    let (mut bytes, mut len) = (std::ptr::null_mut(), 0);
    unsafe {
        let error = ink_book(html.as_ptr(), spec.as_ptr(), &mut bytes, &mut len);
        if !error.is_null() {
            let said = std::ffi::CStr::from_ptr(error)
                .to_string_lossy()
                .into_owned();
            free(error.cast());
            return Err(said);
        }
        let pdf = std::slice::from_raw_parts(bytes, len as usize).to_vec();
        free(bytes.cast());
        Ok(pdf::readable(pdf))
    }
}

#[tauri::command]
pub async fn export_book(
    app: AppHandle,
    name: String,
    html: String,
    spec: String,
) -> Result<Option<String>, String> {
    let name = sanitize_export_name(&name, "inkday", ".pdf");
    match pick(app.clone(), name, ("PDF", "pdf")).await? {
        Some(path) => {
            let _ = app.emit("book-binding", ());
            put(path, move || bind(html, spec)).await.map(Some)
        }
        None => Ok(None),
    }
}

#[tauri::command]
pub async fn export_markdown(
    app: AppHandle,
    name: String,
    content: String,
) -> Result<Option<String>, String> {
    let name = sanitize_export_name(&name, "inkday-review", ".md");
    save_as(app, name, ("Markdown", "md"), content.into_bytes()).await
}

/// A picture arrives as the raw request body; a webview without the raw channel sends a number array.
fn png_of(body: &tauri::ipc::InvokeBody) -> Result<Vec<u8>, String> {
    let bytes = match body {
        tauri::ipc::InvokeBody::Raw(bytes) => bytes.clone(),
        tauri::ipc::InvokeBody::Json(v) => {
            serde_json::from_value(v.clone()).map_err(|e| e.to_string())?
        }
    };
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Ok(bytes)
    } else {
        Err("Not a PNG".into())
    }
}

#[tauri::command]
pub async fn export_image(
    app: AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<Option<String>, String> {
    let png = png_of(request.body())?;
    let name = request
        .headers()
        .get("x-name")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let name = sanitize_export_name(name, "inkday", ".png");
    save_as(app, name, ("PNG", "png"), png).await
}

#[tauri::command]
pub async fn copy_image(request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let png = png_of(request.body())?;
    blocking(move || {
        if unsafe { ink_copy_png(png.as_ptr(), png.len() as std::ffi::c_ulong) } {
            Ok(())
        } else {
            Err("Clipboard unavailable".into())
        }
    })
    .await
}

#[tauri::command]
pub async fn copy_rich(html: String, text: String) -> Result<(), String> {
    blocking(move || {
        let c = |s: String| std::ffi::CString::new(s.replace('\0', "")).unwrap();
        let (html, text) = (c(html), c(text));
        if unsafe { ink_copy_rich(html.as_ptr(), text.as_ptr()) } {
            Ok(())
        } else {
            Err("Clipboard unavailable".into())
        }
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

#[test]
fn sanitizes_and_writes_exports() {
    let md = |name| sanitize_export_name(name, "inkday-review", ".md");
    assert_eq!(
        md("inkday-week-2026-04-13_2026-04-19.md"),
        "inkday-week-2026-04-13_2026-04-19.md"
    );
    assert_eq!(md("../../evil/review"), "review.md");
    assert_eq!(md("..."), "inkday-review.md");
    assert_eq!(md("a:b\n.md"), "ab.md");
    assert_eq!(
        sanitize_export_name("inkday-2026-04-13.png", "inkday", ".png"),
        "inkday-2026-04-13.png"
    );
    assert_eq!(sanitize_export_name("", "inkday", ".png"), "inkday.png");

    let d = tempfile::tempdir().unwrap();
    let out = d.path().join("review.md");
    write_export(&out, "# 周回顾\n".as_bytes()).unwrap();
    assert_eq!(fs::read_to_string(&out).unwrap(), "# 周回顾\n");
}

#[test]
fn takes_only_png_pictures() {
    use tauri::ipc::InvokeBody;
    let png = b"\x89PNG\r\n\x1a\nrest".to_vec();
    assert_eq!(png_of(&InvokeBody::Raw(png.clone())).unwrap(), png);
    assert_eq!(
        png_of(&InvokeBody::Json(serde_json::json!(png.clone()))).unwrap(),
        png
    );
    assert!(png_of(&InvokeBody::Raw(b"GIF89a".to_vec())).is_err());
}
