use std::collections::{HashMap, HashSet};
pub struct Role(pub [f64; 3], pub HashMap<String, [f64; 3]>);
impl Role {
    pub fn predict(&self, left: &str, right: &str) -> [f64; 3] {
        let mut sums = self.0;
        let mut used = HashSet::new();
        let mut feature = |key: String| {
            if let Some(v) = self.1.get(&key)
                && used.insert(key)
            {
                for i in 0..3 {
                    sums[i] += v[i]
                }
            }
        };
        for (side, s) in [
            (
                'L',
                left.to_lowercase()
                    .chars()
                    .rev()
                    .filter(|c| !c.is_whitespace())
                    .take(10)
                    .collect::<Vec<_>>(),
            ),
            (
                'R',
                right
                    .to_lowercase()
                    .chars()
                    .filter(|c| !c.is_whitespace())
                    .take(12)
                    .collect(),
            ),
        ] {
            if s.is_empty() {
                feature(format!("{side}!"))
            }
            for n in 1..=4 {
                for (i, part) in s.windows(n).enumerate() {
                    let word: String = part.iter().collect();
                    feature(format!("{side}{word}"));
                    if i == 0 {
                        feature(format!("{side}^{word}"))
                    }
                }
            }
        }
        let p = sums.map(f64::exp);
        let total = p.iter().sum::<f64>();
        p.map(|v| v / total)
    }
}
