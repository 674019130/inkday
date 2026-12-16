use super::Span;
use ort::{session::Session, value::Tensor};
use std::{collections::BTreeMap, path::Path};
use tokenizers::{Tokenizer, TruncationParams};
#[derive(serde::Deserialize)]
struct Limits {
    #[serde(rename = "plan_T")]
    plan_t: f32,
    #[serde(rename = "person_T")]
    person_t: f32,
    person_min: f32,
    min: std::collections::HashMap<String, f32>,
}
pub struct Net {
    tok: Tokenizer,
    session: Session,
    limits: Limits,
    labels: Vec<String>,
}
type Values = (usize, [f32; 13], [f32; 3], [f32; 9]);
#[derive(Default)]
pub struct Trace {
    pub ids: Vec<Vec<u32>>,
    pub top: [Vec<usize>; 3],
    pub totals: [f64; 3],
}
impl Net {
    pub fn load(dir: &Path) -> Option<Self> {
        let mut tok = Tokenizer::from_file(dir.join("tokenizer.json")).ok()?;
        tok.with_truncation(Some(TruncationParams {
            max_length: 128,
            stride: 32,
            ..Default::default()
        }))
        .ok()?;
        let limits: Limits =
            serde_json::from_slice(&std::fs::read(dir.join("thresholds.json")).ok()?).ok()?;
        let data: serde_json::Value =
            serde_json::from_slice(&std::fs::read(dir.join("labels.json")).ok()?).ok()?;
        let labels: Vec<String> = serde_json::from_value(data["plan"].clone()).ok()?;
        let env = ort::init_from(dir.join("libonnxruntime.dylib"))
            .ok()?
            .with_telemetry(false)
            .build()
            .ok()?;
        let session = Session::builder(&env)
            .ok()?
            .with_intra_threads(2)
            .ok()?
            .commit_from_file(dir.join("model.int8.onnx"))
            .ok()?;
        Some(Self {
            tok,
            session,
            limits,
            labels,
        })
    }
    pub fn raw(&mut self, t: &str, mut trace: Option<&mut Trace>) -> Option<Vec<Span>> {
        let enc = self.tok.encode(t, true).ok()?;
        let mut best: BTreeMap<(usize, usize), Values> = BTreeMap::new();
        for e in std::iter::once(&enc).chain(enc.get_overflowing().iter()) {
            let n = e.len();
            if let Some(s) = trace.as_deref_mut() {
                s.ids.push(e.get_ids().to_vec());
            }
            let tensor = |v: &[u32]| {
                Tensor::from_array(([1, n], v.iter().map(|&x| i64::from(x)).collect::<Vec<_>>()))
                    .ok()
            };
            let o=self.session.run(ort::inputs!["ids"=>tensor(e.get_ids())?,"mask"=>tensor(e.get_attention_mask())?]).ok()?;
            let w = o["works"].try_extract_tensor::<f32>().ok()?.1;
            let p = o["people"].try_extract_tensor::<f32>().ok()?.1;
            let q = o["plan"].try_extract_tensor::<f32>().ok()?.1;
            for (j, &(a, b)) in e.get_offsets().iter().enumerate() {
                let depth = j.min(n - 1 - j);
                if a >= b || best.get(&(a, b)).is_some_and(|v| v.0 >= depth) {
                    continue;
                }
                let mut works = [0.; 13];
                if trace.is_some() {
                    works.copy_from_slice(&w[j * 13..j * 13 + 13]);
                }
                best.insert(
                    (a, b),
                    (
                        depth,
                        works,
                        p[j * 3..j * 3 + 3].try_into().ok()?,
                        q[j * 9..j * 9 + 9].try_into().ok()?,
                    ),
                );
            }
        }
        if let Some(s) = trace {
            for (_, w, p, q) in best.values() {
                for (h, v) in [w.as_slice(), p.as_slice(), q.as_slice()]
                    .iter()
                    .enumerate()
                {
                    s.top[h].push(argmax(v));
                    s.totals[h] += v.iter().map(|&x| f64::from(x)).sum::<f64>();
                }
            }
        }
        let mut out = vec![];
        for person in [true, false] {
            let mut active: Option<(usize, usize, usize, f32, usize)> = None;
            let temp = if person {
                self.limits.person_t
            } else {
                self.limits.plan_t
            };
            for (&(a, b), (_, _, p, q)) in &best {
                let z = if person { p.as_slice() } else { q.as_slice() };
                let j = argmax(z);
                let k = j.saturating_sub(1) / 2;
                if active.is_some_and(|v| j == 0 || j % 2 == 1 || k != v.2) {
                    self.finish(t, person, active.take()?, &mut out)
                }
                if j > 0 {
                    let v = active.get_or_insert((a, b, k, 0., 0));
                    v.1 = b;
                    v.3 += 1. / z.iter().map(|x| ((x - z[j]) / temp).exp()).sum::<f32>();
                    v.4 += 1;
                }
            }
            if let Some(v) = active {
                self.finish(t, person, v, &mut out)
            }
        }
        Some(out)
    }
    fn finish(
        &self,
        t: &str,
        person: bool,
        (a, b, k, sum, count): (usize, usize, usize, f32, usize),
        out: &mut Vec<Span>,
    ) {
        let n = &t[a..b];
        let score = sum / count as f32;
        let label = if person {
            if n.chars().count() < 2
                || score < self.limits.person_min
                || (n.is_ascii()
                    && n.len() <= 5
                    && n.chars().any(|c| c.is_ascii_uppercase())
                    && !n.chars().any(|c| c.is_ascii_lowercase()))
            {
                return;
            }
            "person"
        } else {
            let name = &self.labels[k * 2 + 1][2..];
            if score < self.limits.min[name] {
                return;
            }
            name
        };
        let l = t[..a].chars().count();
        let r = l + n.chars().count();
        if !out.iter().any(|v| v.overlaps(l, r)) {
            out.push(Span::new(l, r, label, "model", Some(score)))
        }
    }
}
fn argmax(z: &[f32]) -> usize {
    (1..z.len()).fold(0, |i, j| if z[j] > z[i] { j } else { i })
}
