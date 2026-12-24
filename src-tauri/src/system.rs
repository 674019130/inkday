use std::path::Path;
use std::process::{Command, Stdio};

const ALLOWED_SCHEMES: [&str; 3] = ["http://", "https://", "mailto:"];

/// Only web and mail links may leave the app; anything else (file:, custom app schemes) could
/// launch arbitrary programs through `open`.
pub fn validate_url(url: &str) -> Result<&str, String> {
    let url = url.trim();
    let lower = url.to_ascii_lowercase();
    let allowed = ALLOWED_SCHEMES
        .iter()
        .any(|s| lower.starts_with(s) && lower.len() > s.len());
    if !allowed || url.chars().any(char::is_control) {
        return Err(format!(
            "Only http, https and mailto links can be opened: {url:?}"
        ));
    }
    Ok(url)
}

fn open(target: &str) -> Result<(), String> {
    let status = Command::new("/usr/bin/open")
        .arg(target)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map_err(|e| format!("Cannot run open: {e}"))?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("Could not open {target}"))
    }
}

pub fn open_url(url: &str) -> Result<(), String> {
    open(validate_url(url)?)
}

pub fn reveal(path: &Path) -> Result<(), String> {
    if !path.is_dir() {
        return Err(format!("{} is not a folder", path.display()));
    }
    open(&path.to_string_lossy())
}

/// Selects a file in the Finder.
pub fn show(path: &Path) -> Result<(), String> {
    Command::new("/usr/bin/open")
        .arg("-R")
        .arg(path)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}
