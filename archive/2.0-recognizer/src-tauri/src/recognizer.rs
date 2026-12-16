use serde_json::Value;
use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::process::{Child, ChildStdout, Command, Stdio};
use std::sync::Mutex;
use tauri::Manager;

struct Worker {
    child: Child,
    reader: BufReader<ChildStdout>,
}

impl Worker {
    fn start(path: &Path) -> std::io::Result<Self> {
        let mut child = Command::new(path)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()?;
        let reader = BufReader::new(child.stdout.take().unwrap());
        Ok(Self { child, reader })
    }

    fn predict(&mut self, lines: &[String]) -> std::io::Result<Value> {
        let input = self.child.stdin.as_mut().unwrap();
        serde_json::to_writer(&mut *input, lines)?;
        writeln!(input)?;
        input.flush()?;
        let mut line = String::new();
        self.reader.read_line(&mut line)?;
        Ok(serde_json::from_str(&line)?)
    }
}
impl Drop for Worker {
    fn drop(&mut self) {
        drop(self.child.stdin.take());
        let _ = self.child.wait();
    }
}
static WORKER: Mutex<Option<Worker>> = Mutex::new(None);

#[tauri::command]
pub async fn recognize(app: tauri::AppHandle, lines: Vec<String>) -> Result<Value, String> {
    let path = if cfg!(debug_assertions) {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("target/ml/inkday-recognizer")
    } else {
        app.path()
            .resource_dir()
            .map_err(|e| e.to_string())?
            .join("inkday-recognizer")
    };
    super::blocking(move || {
        let mut slot = WORKER.lock().map_err(|e| e.to_string())?;
        if slot.is_none() {
            *slot = Some(Worker::start(&path).map_err(|e| e.to_string())?);
        }
        match slot.as_mut().unwrap().predict(&lines) {
            Ok(rows) if rows.as_array().is_some_and(|r| r.len() == lines.len()) => Ok(rows),
            _ => {
                *slot = None;
                Err("Local recognition unavailable".into())
            }
        }
    })
    .await
}

#[cfg(test)]
#[test]
#[ignore = "requires the local V5 bundle"]
fn offline_inference() {
    let mut worker = Worker::start(Path::new("target/ml/inkday-recognizer")).unwrap();
    for _ in 0..2 {
        let result = worker
            .predict(&["明天下午三点和 Vivian 开会".into()])
            .unwrap();
        assert!(
            result[0]
                .as_array()
                .unwrap()
                .iter()
                .any(|x| x["label"] == "person" && x["span"] == "Vivian")
        );
    }
}
