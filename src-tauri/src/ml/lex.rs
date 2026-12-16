use super::role::Role;
use regex::Regex;
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::Path,
};
type Words = HashSet<String>;
pub struct Lex {
    pub re: HashMap<String, Regex>,
    pub given: Words,
    pub org: Words,
    pub aliases: Words,
    pub negative: Words,
    pub tools: Words,
    pub family: Words,
    pub surnames: String,
    pub cloud: Words,
    pub role: Role,
}
impl Lex {
    pub fn load(dir: &Path) -> Option<Self> {
        let read = |n: &str| fs::read_to_string(dir.join(n)).ok();
        let lines = |n: &str| Some(read(n)?.lines().map(str::to_owned).collect::<Words>());
        let r: serde_json::Value = serde_json::from_str(&read("rules.json")?).ok()?;
        let mut re = HashMap::new();
        for key in [
            "contact",
            "tech",
            "social",
            "activity",
            "time",
            "kin",
            "nonperson",
            "pair",
            "life",
            "suffix",
            "noun",
            "prefix",
            "cloud_context",
            "org_context",
        ] {
            let flags = if matches!(key, "tech" | "contact") {
                "(?i)"
            } else {
                ""
            };
            re.insert(
                key.to_owned(),
                Regex::new(&format!("{flags}{}", r[key].as_str()?)).ok()?,
            );
        }
        let aliases = lines("institutions.txt")?;
        let mut ascii = aliases
            .iter()
            .filter(|v| v.is_ascii())
            .map(|v| regex::escape(v))
            .collect::<Vec<_>>();
        ascii.sort_by_key(|v| std::cmp::Reverse(v.len()));
        re.insert(
            "institution".into(),
            Regex::new(&format!("(?i:{})", ascii.join("|"))).ok()?,
        );
        let (bias, coef) = serde_json::from_str(&read("role.json")?).ok()?;
        Some(Self {
            re,
            given: read("given.txt")?
                .to_lowercase()
                .lines()
                .map(str::to_owned)
                .collect(),
            org: lines("org.txt")?,
            aliases,
            negative: lines("negative.txt")?,
            tools: read("tools.txt")?
                .to_lowercase()
                .split_whitespace()
                .map(str::to_owned)
                .collect(),
            family: serde_json::from_value(r["family"].clone()).ok()?,
            surnames: r["surnames"].as_str()?.to_owned(),
            cloud: serde_json::from_value(r["cloud"].clone()).ok()?,
            role: Role(bias, coef),
        })
    }
    pub fn blocked(&self, n: &str) -> bool {
        let k = n.to_lowercase();
        self.tools.contains(&k)
            || self.aliases.contains(&k)
            || self.org.contains(n)
            || (!self.given.contains(&k) && self.negative.contains(&k))
    }
}
