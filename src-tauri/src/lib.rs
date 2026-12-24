mod desktop;
pub mod git;
mod ml;
mod pdf;
pub mod system;
pub mod vault;
pub mod watch;

#[cfg(test)]
mod tests;

use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::git::{Commit, GitStatus, Probe, Side, Sides, SyncResult, Version};
use crate::vault::VaultInfo;
use crate::watch::{VaultWatcher, WriteLog};

pub const VAULT_CHANGED_EVENT: &str = "vault-changed";

#[derive(Default)]
struct AppState {
    root: Mutex<Option<PathBuf>>,
    writes: Arc<WriteLog>,
    watcher: Mutex<Option<VaultWatcher>>,
    git_lock: Arc<Mutex<()>>,
}

impl AppState {
    fn root(&self) -> Result<PathBuf, String> {
        self.root
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
            .ok_or_else(|| "No vault is open".to_string())
    }

    /// Runs a git operation off the main thread, one at a time per app.
    async fn git<T, F>(&self, op: F) -> Result<T, String>
    where
        T: Send + 'static,
        F: FnOnce(&std::path::Path) -> Result<T, String> + Send + 'static,
    {
        let root = self.root()?;
        let lock = self.git_lock.clone();
        blocking(move || {
            let _guard = lock.lock().unwrap_or_else(|e| e.into_inner());
            op(&root)
        })
        .await
    }
}

async fn blocking<T, F>(f: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn pick_vault(app: AppHandle) -> Result<Option<String>, String> {
    let picked = blocking(move || {
        Ok(app
            .dialog()
            .file()
            .set_title("Choose your Inkday folder")
            .blocking_pick_folder())
    })
    .await?;
    picked
        .map(|p| {
            p.into_path()
                .map(|p| p.to_string_lossy().into_owned())
                .map_err(|e| e.to_string())
        })
        .transpose()
}

#[tauri::command]
async fn open_vault(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> Result<VaultInfo, String> {
    let lock = state.git_lock.clone();
    let (root, info) = blocking(move || {
        let _guard = lock.lock().unwrap_or_else(|e| e.into_inner());
        vault::open(&path)
    })
    .await?;
    app.asset_protocol_scope()
        .allow_directory(&root, true)
        .map_err(|e| e.to_string())?;

    let mut watcher = state.watcher.lock().unwrap_or_else(|e| e.into_inner());
    watcher.take();
    let emitter = app.clone();
    *watcher = Some(watch::watch(
        root.clone(),
        state.writes.clone(),
        move |paths| {
            if let Err(e) = emitter.emit(VAULT_CHANGED_EVENT, paths) {
                log::warn!("cannot emit {VAULT_CHANGED_EVENT}: {e}");
            }
        },
    )?);
    *state.root.lock().unwrap_or_else(|e| e.into_inner()) = Some(root);
    Ok(info)
}

#[tauri::command]
async fn list_files(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    let root = state.root()?;
    blocking(move || vault::list_files(&root)).await
}

#[tauri::command]
async fn read_file(state: State<'_, AppState>, rel: String) -> Result<Option<String>, String> {
    let root = state.root()?;
    blocking(move || vault::read_file(&root, &rel)).await
}

#[tauri::command]
async fn write_file(
    state: State<'_, AppState>,
    rel: String,
    content: String,
) -> Result<(), String> {
    let root = state.root()?;
    let writes = state.writes.clone();
    blocking(move || vault::write_atomic(&root, &rel, content.as_bytes(), &writes)).await
}

#[tauri::command]
async fn write_binary(
    state: State<'_, AppState>,
    rel: String,
    bytes: Vec<u8>,
) -> Result<(), String> {
    let root = state.root()?;
    let writes = state.writes.clone();
    blocking(move || vault::write_atomic(&root, &rel, &bytes, &writes)).await
}

#[tauri::command]
async fn remove_file(state: State<'_, AppState>, rel: String) -> Result<(), String> {
    let root = state.root()?;
    let writes = state.writes.clone();
    blocking(move || vault::remove_file(&root, &rel, &writes)).await
}

#[tauri::command]
async fn git_status(state: State<'_, AppState>) -> Result<GitStatus, String> {
    state.git(git::status).await
}

#[tauri::command]
async fn git_commit(state: State<'_, AppState>, message: String) -> Result<Option<Commit>, String> {
    state.git(move |root| git::commit(root, &message)).await
}

#[tauri::command]
async fn git_sync(state: State<'_, AppState>) -> Result<SyncResult, String> {
    state.git(git::sync).await
}

#[tauri::command]
async fn git_log(state: State<'_, AppState>, limit: u32) -> Result<Vec<Commit>, String> {
    state.git(move |root| git::log(root, limit)).await
}

#[tauri::command]
async fn git_resolve(state: State<'_, AppState>, path: String, side: String) -> Result<(), String> {
    let side = Side::parse(&side)?;
    state.git(move |root| git::resolve(root, &path, side)).await
}

#[tauri::command]
async fn git_resolve_with(
    state: State<'_, AppState>,
    path: String,
    content: String,
) -> Result<(), String> {
    let writes = state.writes.clone();
    state
        .git(move |root| git::resolve_with(root, &path, &content, &writes))
        .await
}

#[tauri::command]
async fn git_sides(state: State<'_, AppState>, path: String) -> Result<Sides, String> {
    let root = state.root()?;
    blocking(move || git::sides(&root, &path)).await
}

/// Reads only, so it does not wait for a sync that is busy with the network.
#[tauri::command]
async fn git_version(
    state: State<'_, AppState>,
    hash: String,
    path: String,
) -> Result<Version, String> {
    let root = state.root()?;
    blocking(move || git::version(&root, &hash, &path)).await
}

#[tauri::command]
async fn git_probe(state: State<'_, AppState>, url: String) -> Result<Probe, String> {
    let root = state.root()?;
    blocking(move || git::probe(&root, &url)).await
}

#[tauri::command]
async fn git_restore(state: State<'_, AppState>, hash: String) -> Result<Commit, String> {
    state.git(move |root| git::restore(root, &hash)).await
}

#[tauri::command]
async fn git_set_remote(state: State<'_, AppState>, url: Option<String>) -> Result<(), String> {
    state
        .git(move |root| git::set_remote(root, url.as_deref()))
        .await
}

#[tauri::command]
async fn open_url(url: String) -> Result<(), String> {
    blocking(move || system::open_url(&url)).await
}

#[tauri::command]
async fn reveal_vault(state: State<'_, AppState>) -> Result<(), String> {
    let root = state.root()?;
    blocking(move || system::reveal(&root)).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    if std::env::args_os().nth(1).as_deref() == Some(std::ffi::OsStr::new("--entity-smoke")) {
        let ready = std::env::current_exe()
            .ok()
            .and_then(|p| p.parent()?.parent().map(|d| d.join("Resources/ml")))
            .is_some_and(|dir| ml::smoke(&dir));
        std::process::exit(if ready { 0 } else { 1 });
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState::default())
        .setup(|app| {
            ml::setup(app.path().resource_dir()?.join("ml"));
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            ml::detect_entities,
            ml::entity_status,
            ml::entity_warmup,
            ml::organize::organize_input,
            ml::organize::classify_icons,
            desktop::shortcut,
            desktop::hide_capture,
            desktop::tap,
            desktop::authenticate,
            desktop::reminders,
            desktop::backup,
            desktop::export_markdown,
            desktop::export_image,
            desktop::export_book,
            desktop::reveal_export,
            desktop::copy_image,
            desktop::copy_rich,
            desktop::show_attachment,
            pick_vault,
            open_vault,
            list_files,
            read_file,
            write_file,
            write_binary,
            remove_file,
            git_status,
            git_commit,
            git_sync,
            git_log,
            git_resolve,
            git_resolve_with,
            git_sides,
            git_version,
            git_probe,
            git_restore,
            git_set_remote,
            open_url,
            reveal_vault,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Inkday");
}
