mod lex;
mod net;
pub mod organize;
mod role;
mod rules;
#[cfg(test)]
mod tests;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    path::{Path, PathBuf},
    sync::{
        Mutex, OnceLock,
        atomic::{AtomicU8, Ordering},
    },
};
#[derive(Deserialize)]
pub struct Named {
    name: String,
    aliases: Vec<String>,
}
#[derive(Default, Deserialize)]
pub struct Registry {
    people: Vec<Named>,
    ignored: Vec<String>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entity {
    start: u32,
    end: u32,
    text: String,
    label: String,
    source: String,
    score: Option<f32>,
    decision: String,
}
#[derive(Serialize)]
pub struct EngineStatus {
    state: String,
    model: bool,
    detail: Option<String>,
}
#[derive(Clone)]
struct Span {
    l: usize,
    r: usize,
    k: String,
    src: &'static str,
    score: Option<f32>,
}
impl Span {
    fn new(l: usize, r: usize, k: &str, src: &'static str, score: Option<f32>) -> Self {
        Self {
            l,
            r,
            k: k.into(),
            src,
            score,
        }
    }
    fn overlaps(&self, l: usize, r: usize) -> bool {
        self.l < r && self.r > l
    }
}
static ROOT: OnceLock<PathBuf> = OnceLock::new();
static CHECK: OnceLock<(bool, bool)> = OnceLock::new();
static ORT_ENV: OnceLock<Option<ort::environment::Environment>> = OnceLock::new();
pub(super) fn root_dir() -> Option<&'static PathBuf> {
    ROOT.get()
}
pub(super) fn ort_env(dir: &Path) -> Option<ort::environment::Environment> {
    ORT_ENV
        .get_or_init(|| {
            ort::init_from(dir.join("libonnxruntime.dylib"))
                .ok()?
                .with_telemetry(false)
                .build()
                .ok()
        })
        .clone()
}
static ENGINE: OnceLock<Mutex<Engine>> = OnceLock::new();
static STATE: AtomicU8 = AtomicU8::new(0);
fn verify(dir: &Path) -> (bool, bool) {
    let (mut rules, mut net) = (true, true);
    for line in include_str!("../../resources/ml/manifest.sha256").lines() {
        let Some((hash, name)) = line.split_once("  ") else {
            return (false, false);
        };
        let mut h = Sha256::new();
        let valid = std::fs::File::open(dir.join(name))
            .and_then(|mut f| std::io::copy(&mut f, &mut h))
            .is_ok()
            && format!("{:x}", h.finalize()) == hash;
        if !valid {
            if matches!(
                name,
                "model.int8.onnx"
                    | "libonnxruntime.dylib"
                    | "tokenizer.json"
                    | "labels.json"
                    | "thresholds.json"
            ) {
                net = false
            } else {
                rules = false
            }
        }
    }
    (rules, net)
}
pub fn setup(dir: PathBuf) {
    let root = ROOT.get_or_init(|| {
        if cfg!(debug_assertions) {
            Path::new(env!("CARGO_MANIFEST_DIR")).join("resources/ml")
        } else {
            dir
        }
    });
    std::thread::spawn(move || CHECK.get_or_init(|| verify(root)));
}
struct Engine {
    lex: Option<lex::Lex>,
    net: Option<net::Net>,
}
impl Engine {
    fn load(dir: &Path, (rules, model): (bool, bool)) -> Self {
        let lex = rules.then(|| lex::Lex::load(dir)).flatten();
        let net = (model && lex.is_some())
            .then(|| net::Net::load(dir))
            .flatten();
        Self { lex, net }
    }
    fn state(&self) -> u8 {
        if self.lex.is_none() {
            4
        } else if self.net.is_some() {
            2
        } else {
            3
        }
    }
    fn line(&mut self, line: &str, reg: &Registry, trace: Option<&mut net::Trace>) -> Vec<Entity> {
        let Some(lex) = self.lex.as_ref() else {
            return vec![];
        };
        let skip = lex.re["prefix"].find(line).map_or(0, |m| m.end());
        let t = line[skip..].trim_end();
        if t.is_empty() || t.ends_with([':', '：']) {
            return vec![];
        }
        let raw = if let Some(n) = &mut self.net {
            match n.raw(t, trace) {
                Some(v) => v,
                None => {
                    self.net = None;
                    vec![]
                }
            }
        } else {
            vec![]
        };
        let mut u16pos = line[..skip].encode_utf16().count() as u32;
        let mut offsets = vec![u16pos];
        for c in t.chars() {
            u16pos += c.len_utf16() as u32;
            offsets.push(u16pos)
        }
        lex.decide(t, raw, reg)
            .into_iter()
            .map(|v| {
                let user = v.src == "user_override";
                Entity {
                    start: offsets[v.l],
                    end: offsets[v.r],
                    text: t.chars().skip(v.l).take(v.r - v.l).collect(),
                    label: v.k,
                    source: if user || v.src == "model" {
                        v.src
                    } else {
                        "rule"
                    }
                    .into(),
                    score: v.score,
                    decision: if user { "auto" } else { "ask" }.into(),
                }
            })
            .collect()
    }
}
fn engine() -> Result<&'static Mutex<Engine>, String> {
    let root = ROOT.get().ok_or("Engine not initialized")?;
    Ok(ENGINE.get_or_init(|| {
        STATE.store(1, Ordering::Release);
        let e = Engine::load(root, *CHECK.get_or_init(|| verify(root)));
        STATE.store(e.state(), Ordering::Release);
        Mutex::new(e)
    }))
}
fn status() -> EngineStatus {
    let s = STATE.load(Ordering::Acquire);
    EngineStatus {
        state: ["idle", "loading", "ready", "rules_only", "error"][s as usize].into(),
        model: s == 2,
        detail: match s {
            3 => Some("Model unavailable".into()),
            4 => Some("Rule resources unavailable".into()),
            _ => None,
        },
    }
}
#[tauri::command]
pub async fn entity_status() -> Result<EngineStatus, String> {
    Ok(status())
}
#[tauri::command]
pub async fn entity_warmup() -> Result<EngineStatus, String> {
    super::blocking(|| {
        engine()?;
        Ok(status())
    })
    .await
}
#[tauri::command]
pub async fn detect_entities(
    lines: Vec<String>,
    registry: Registry,
) -> Result<Vec<Vec<Entity>>, String> {
    if lines.len() > 64 {
        return Err("At most 64 lines per request".into());
    }
    super::blocking(move || {
        let mut e = engine()?.lock().map_err(|_| "Engine unavailable")?;
        if e.lex.is_none() {
            return Err("Rule resources unavailable".into());
        }
        let rows = lines
            .iter()
            .map(|line| e.line(line, &registry, None))
            .collect();
        STATE.store(e.state(), Ordering::Release);
        Ok(rows)
    })
    .await
}

// A packaged executable can check its own resource layout without opening a journal.
pub fn smoke(dir: &Path) -> bool {
    let mut e = Engine::load(dir, verify(dir));
    let rows = e.line("明天下午三点和 Sophia 开会", &Registry::default(), None);
    e.state() == 2
        && [("Sophia", "person"), ("明天下午三点", "time")]
            .iter()
            .all(|&(text, label)| rows.iter().any(|v| v.text == text && v.label == label))
}
