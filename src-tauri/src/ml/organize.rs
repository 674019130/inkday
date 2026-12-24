//! "Say it all, I'll sort it": one spoken or typed dump becomes tasks and notes.
//!
//! Layer 1 of `src/core/organize.ts` (`segment`): runs the bundled INT8 ONNX organizer model
//! (`resources/ml/organize/organize.int8.onnx`, verified against `manifest.sha256`) with
//! `source: "model"` / `mode: "model"`, and falls back seamlessly to the deterministic rules
//! algorithm (`organizeRules.json` + `iconsCatalog.json`, `source: "rules"`, `mode: "rules_only"`)
//! if the model files are absent or fail verification.
//! It only reads the text: dates, alarms and repeats are computed by the frontend from `time_expr`.
use super::{Entity, Registry};
use ort::{session::Session, value::Tensor};
use regex::{Regex, RegexBuilder};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, HashMap},
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
    time::Instant,
};
use tokenizers::{Tokenizer, TruncationParams};

const RULES_JSON: &str = include_str!("../../../src/core/organizeRules.json");
const ICONS_JSON: &str = include_str!("../../../src/core/iconsCatalog.json");
/// At most this many texts per `classify_icons` call.
pub const MAX_TEXTS: usize = 256;

#[derive(Deserialize)]
pub struct OrganizeRequest {
    text: String,
    today: String,
    registry: Registry,
    lang: String,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct OrganizedItem {
    pub bucket: String,
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub subs: Option<Vec<String>>,
    pub time_expr: Option<String>,
    pub target_date: Option<String>,
    pub alarm: Option<String>,
    pub end_time: Option<String>,
    pub repeat: Option<String>,
    pub every: Option<u32>,
    pub hold: Option<String>,
    pub icon: String,
    pub source_span: [u32; 2],
    pub confidence: f32,
    pub source: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OrganizeResult {
    items: Vec<Wire>,
    mode: String,
    elapsed_ms: f64,
}

/// `OrganizedItem` as sent to the frontend, entities included.
#[derive(Serialize)]
struct Wire {
    #[serde(flatten)]
    item: OrganizedItem,
    entities: Vec<Entity>,
}

/// A sticker and the place for it: the UTF-16 offset of the word it stands in front of.
#[derive(Serialize, Debug, Clone, PartialEq, Eq)]
pub struct IconPick {
    pub icon: &'static str,
    pub at: u32,
    pub stops: Vec<Stop>,
}

/// A pause the writer left out. `mark` stands before the character at UTF-16 offset `at` and takes the
/// place of any space there; an empty mark only closes the space.
#[derive(Serialize, Debug, Clone, PartialEq, Eq)]
pub struct Stop {
    pub at: u32,
    pub mark: &'static str,
}

/* ---------- rule tables ---------- */

#[derive(Deserialize)]
struct Pair {
    zh: Vec<String>,
    en: Vec<String>,
}
#[derive(Deserialize)]
struct AndSplit {
    word: String,
    #[serde(rename = "minWords")]
    min_words: usize,
}
#[derive(Deserialize)]
struct Lead {
    conn: Vec<String>,
    task: Vec<String>,
}
#[derive(Deserialize)]
struct First {
    lead: Vec<String>,
    any: Vec<String>,
}
#[derive(Deserialize)]
struct Hold {
    wait: String,
    pause: String,
}
#[derive(Deserialize)]
struct Subs {
    colon: String,
    list: String,
}
#[derive(Deserialize)]
struct Deadline {
    suffix: Vec<String>,
    keep: Vec<String>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RulesFile {
    max_len: usize,
    space: String,
    separators: String,
    trim_chars: String,
    connectors: Pair,
    connector_keep: Vec<String>,
    and_split: AndSplit,
    lead: Lead,
    trail: Pair,
    trail_keep: Vec<String>,
    squash: Vec<(String, String)>,
    first: First,
    note: Pair,
    hold: Hold,
    subs: Subs,
    deadline: Deadline,
    time: Vec<String>,
    time_reject: Vec<String>,
}
#[derive(Deserialize)]
struct IconDef {
    id: String,
    zh: Vec<String>,
    en: Vec<String>,
}
#[derive(Deserialize)]
struct Catalog {
    fallback: String,
    icons: Vec<IconDef>,
}

type Chars = Vec<char>;

struct Rules {
    max_len: usize,
    space: Chars,
    separators: Chars,
    trim: Chars,
    conn_zh: Vec<Chars>,
    conn_en: Vec<Chars>,
    keep: Vec<Chars>,
    and_word: Chars,
    and_min: usize,
    lead_conn: Vec<Chars>,
    lead_all: Vec<Chars>,
    first_lead: Vec<Chars>,
    first_any: Vec<Chars>,
    trail: Vec<Chars>,
    trail_keep: Vec<Chars>,
    squash: Vec<(String, String)>,
    note_zh: Vec<Chars>,
    note_en: Vec<Chars>,
    wait: Regex,
    pause: Regex,
    colon: Chars,
    list: char,
    time: Regex,
    reject: Vec<String>,
    deadline: Vec<Chars>,
    deadline_keep: Vec<Chars>,
    icons: Vec<(String, Vec<Chars>, Vec<Chars>)>,
    fallback: String,
}

fn chars(s: &str) -> Chars {
    s.chars().collect()
}
/// Longest first; ties keep their order in the JSON, like a stable JS sort.
fn by_len(xs: &[String]) -> Vec<Chars> {
    let mut v: Vec<Chars> = xs.iter().map(|s| chars(s)).collect();
    v.sort_by_key(|c| std::cmp::Reverse(c.len()));
    v
}
fn regex(p: &str) -> Regex {
    RegexBuilder::new(p)
        .case_insensitive(true)
        .build()
        .expect("organizeRules.json holds a valid pattern")
}

fn rules() -> &'static Rules {
    static R: OnceLock<Rules> = OnceLock::new();
    R.get_or_init(|| {
        let f: RulesFile = serde_json::from_str(RULES_JSON).expect("organizeRules.json parses");
        let c: Catalog = serde_json::from_str(ICONS_JSON).expect("iconsCatalog.json parses");
        let mut all = f.lead.conn.clone();
        all.extend(f.lead.task.iter().cloned());
        let mut trail = f.trail.zh.clone();
        trail.extend(f.trail.en.iter().cloned());
        let time = f
            .time
            .iter()
            .map(|p| format!("(?:{p})"))
            .collect::<Vec<_>>()
            .join("|");
        Rules {
            max_len: f.max_len,
            space: chars(&f.space),
            separators: chars(&f.separators),
            trim: chars(&f.trim_chars),
            conn_zh: by_len(&f.connectors.zh),
            conn_en: by_len(&f.connectors.en),
            keep: by_len(&f.connector_keep),
            and_word: chars(&f.and_split.word),
            and_min: f.and_split.min_words,
            lead_conn: by_len(&f.lead.conn),
            lead_all: by_len(&all),
            first_lead: f.first.lead.iter().map(|s| chars(s)).collect(),
            first_any: f.first.any.iter().map(|s| chars(s)).collect(),
            trail: by_len(&trail),
            trail_keep: f.trail_keep.iter().map(|s| chars(s)).collect(),
            squash: f.squash,
            note_zh: f.note.zh.iter().map(|s| chars(s)).collect(),
            note_en: f.note.en.iter().map(|s| chars(s)).collect(),
            wait: regex(&f.hold.wait),
            pause: regex(&f.hold.pause),
            colon: chars(&f.subs.colon),
            list: f.subs.list.chars().next().unwrap_or('、'),
            time: regex(&time),
            reject: f.time_reject,
            deadline: by_len(&f.deadline.suffix),
            deadline_keep: f.deadline.keep.iter().map(|s| chars(s)).collect(),
            icons: c
                .icons
                .into_iter()
                .map(|i| {
                    let lower = |v: Vec<String>| v.iter().map(|k| low(&chars(k))).collect();
                    (i.id, lower(i.zh), i.en.iter().map(|k| chars(k)).collect())
                })
                .collect(),
            fallback: c.fallback,
        }
    })
}

/* ---------- char helpers (mirror the UTF-16 string helpers in organize.ts) ---------- */

/// ASCII-only lowercase keeps every offset stable.
fn low(s: &[char]) -> Chars {
    s.iter().map(char::to_ascii_lowercase).collect()
}
fn at(s: &[char], i: usize, p: &[char]) -> bool {
    i + p.len() <= s.len() && s[i..i + p.len()] == *p
}
fn find(s: &[char], p: &[char]) -> Option<usize> {
    (0..=s.len().saturating_sub(p.len())).find(|&i| at(s, i, p))
}
fn includes(s: &[char], p: &[char]) -> bool {
    p.is_empty() || find(s, p).is_some()
}
fn ends(s: &[char], p: &[char]) -> bool {
    s.len() >= p.len() && s[s.len() - p.len()..] == *p
}
/// `[a-z0-9']`; a missing neighbour counts as a space.
fn word(c: Option<&char>) -> bool {
    c.is_some_and(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == '\'')
}
fn latin(c: Option<&char>) -> bool {
    c.is_some_and(char::is_ascii_alphanumeric)
}
fn before(s: &[char], i: usize) -> Option<&char> {
    i.checked_sub(1).and_then(|j| s.get(j))
}
/// Where `kw` occurs in `hay` (lowercased) with no ASCII letter or digit on either side.
fn word_at(hay: &[char], kw: &[char]) -> Option<usize> {
    (0..hay.len())
        .find(|&i| at(hay, i, kw) && !word(before(hay, i)) && !word(hay.get(i + kw.len())))
}
fn has_word(hay: &[char], kw: &[char]) -> bool {
    word_at(hay, kw).is_some()
}
/// Chinese markers match anywhere; English ones only as whole words.
fn contains(hay: &[char], kw: &[char]) -> bool {
    if kw.iter().all(char::is_ascii) {
        has_word(hay, kw)
    } else {
        includes(hay, kw)
    }
}
fn trim_start<'a>(s: &'a [char], set: &[char]) -> &'a [char] {
    let i = s.iter().position(|c| !set.contains(c)).unwrap_or(s.len());
    &s[i..]
}
fn trim_end<'a>(s: &'a [char], set: &[char]) -> &'a [char] {
    let i = s
        .iter()
        .rposition(|c| !set.contains(c))
        .map_or(0, |i| i + 1);
    &s[..i]
}
fn tidy(s: &[char]) -> Chars {
    let mut out = Chars::new();
    for &c in s {
        let blank = matches!(c, ' ' | '\t' | '\u{3000}');
        if !(blank && out.last() == Some(&' ')) {
            out.push(if blank { ' ' } else { c });
        }
    }
    let t = &rules().trim;
    trim_end(trim_start(&out, t), t).to_vec()
}
fn words(s: &[char]) -> usize {
    let mut n = 0;
    for (i, c) in s.iter().enumerate() {
        if word(Some(c)) && !word(before(s, i)) {
            n += 1;
        }
    }
    n
}
fn text_of(s: &[char]) -> String {
    s.iter().collect()
}

/// Length of a "前 / 之前" right after a time phrase at `at` ("下周二前交报告"), 0 for "前台" and the like.
fn deadline_len(raw: &[char], at: usize, r: &Rules) -> usize {
    let rest = &raw[at..];
    if r.deadline_keep
        .iter()
        .any(|k| rest.starts_with(k.as_slice()))
    {
        return 0;
    }
    r.deadline
        .iter()
        .find(|s| rest.starts_with(s.as_slice()))
        .map_or(0, |s| s.len())
}

/// Matches of `re` that do not cut through a Latin word, scanning on from a rejected match's next char.
fn find_all(re: &Regex, s: &[char], reject: &[String]) -> Vec<(usize, usize)> {
    let st = text_of(s);
    let mut byte: Vec<usize> = st.char_indices().map(|(b, _)| b).collect();
    byte.push(st.len());
    let idx = |b: usize| byte.binary_search(&b).unwrap_or(0);
    let mut out = vec![];
    let mut pos = 0;
    while pos < s.len() {
        let Some(m) = re.find_at(&st, byte[pos]) else {
            break;
        };
        let (a, b) = (idx(m.start()), idx(m.end()));
        let cuts =
            (latin(s.get(a)) && latin(before(s, a))) || (latin(before(s, b)) && latin(s.get(b)));
        if b > a && !cuts && !reject.iter().any(|r| r.as_str() == m.as_str()) {
            out.push((a, b));
            pos = b;
        } else {
            pos = a + 1;
        }
    }
    out
}

/// Rules-only fallback icon classifier using `iconsCatalog.json` longest-keyword match, and where the
/// keyword stands (a char index).
fn pick_of_rules(text: &[char]) -> (&'static str, usize) {
    let r = rules();
    let hay = low(text);
    let mut best = (r.fallback.as_str(), 0);
    let mut len = 0;
    for (id, zh, en) in &r.icons {
        for kw in zh {
            if kw.len() > len
                && let Some(i) = find(&hay, kw)
            {
                (best, len) = ((id.as_str(), i), kw.len());
            }
        }
        for kw in en {
            if kw.len() > len
                && let Some(i) = word_at(&hay, kw)
            {
                (best, len) = ((id.as_str(), i), kw.len());
            }
        }
    }
    (best.0, outside_quotes(text, best.1))
}
fn icon_of_rules(text: &[char]) -> &'static str {
    pick_of_rules(text).0
}

/// A sticker never opens up a title: inside 《…》 or “…” it moves in front of the mark.
fn outside_quotes(text: &[char], at: usize) -> usize {
    for (i, c) in text[..at].iter().enumerate() {
        if let Some(close) = closer(*c)
            && text[i..]
                .iter()
                .position(|x| *x == close)
                .is_some_and(|n| i + n >= at)
        {
            return i;
        }
    }
    at
}
fn closer(open: char) -> Option<char> {
    Some(match open {
        '《' => '》',
        '“' => '”',
        '「' => '」',
        '『' => '』',
        '〈' => '〉',
        _ => return None,
    })
}

fn rule_pick(text: &str) -> IconPick {
    let t = chars(text);
    let (icon, i) = pick_of_rules(&t);
    IconPick {
        icon,
        at: utf16_len(&t[..i]),
        stops: vec![],
    }
}
fn utf16_len(s: &[char]) -> u32 {
    s.iter().map(|c| c.len_utf16() as u32).sum()
}

/// Stickers for `texts`; keyword rules stand in when the bundled ONNX model is unavailable.
pub fn classify(texts: &[String]) -> Result<Vec<IconPick>, String> {
    if texts.len() > MAX_TEXTS {
        return Err(format!("At most {MAX_TEXTS} texts per request"));
    }
    if let Some(m) = org_net()
        && let Ok(mut net) = m.lock()
        && let Some(picks) = texts
            .iter()
            .map(|t| {
                net.pick(
                    t,
                    #[cfg(test)]
                    None,
                )
            })
            .collect::<Option<Vec<_>>>()
    {
        return Ok(picks);
    }
    Ok(texts.iter().map(|t| rule_pick(t)).collect())
}

/* ---------- layer 1 ---------- */

type Span = (usize, usize);

fn trim_span(text: &[char], (mut a, mut b): Span) -> Span {
    let sp = &rules().space;
    while a < b && sp.contains(&text[a]) {
        a += 1;
    }
    while b > a && sp.contains(&text[b - 1]) {
        b -= 1;
    }
    (a, b)
}

fn clauses(text: &[char]) -> Vec<Span> {
    let r = rules();
    let mut out = vec![];
    let mut start = 0;
    for i in 0..=text.len() {
        let end = i == text.len()
            || r.separators.contains(&text[i])
            || (text[i] == '.' && (i + 1 == text.len() || r.space.contains(&text[i + 1])));
        if !end {
            continue;
        }
        let s = trim_span(text, (start, i));
        if s.1 > s.0 {
            out.push(s);
        }
        start = i + 1;
    }
    out
}

fn up_to_connector(s: &[char]) -> &[char] {
    let r = rules();
    for j in 1..s.len() {
        if s[j - 1] != ' ' {
            continue;
        }
        let hit = |w: &Chars| at(s, j, w) && !word(s.get(j + w.len()));
        if hit(&r.and_word) || r.conn_en.iter().any(hit) {
            return &s[..j];
        }
    }
    s
}

fn connector_split(text: &[char], (a, b): Span) -> Vec<Span> {
    let r = rules();
    let s = low(&text[a..b]);
    let mut cuts = vec![0];
    let mut i = 1;
    while i < s.len() {
        let mut hit = 0;
        if !r.keep.iter().any(|k| at(&s, i, k)) {
            if let Some(zh) = r.conn_zh.iter().find(|c| at(&s, i, c)) {
                hit = zh.len();
            } else if s[i - 1] == ' ' {
                let en = r
                    .conn_en
                    .iter()
                    .find(|c| at(&s, i, c) && !word(s.get(i + c.len())));
                let and = &r.and_word;
                if let Some(en) = en {
                    hit = en.len();
                } else if at(&s, i, and)
                    && s.get(i + and.len()) == Some(&' ')
                    && words(&s[*cuts.last().unwrap_or(&0)..i]) >= r.and_min
                    && words(up_to_connector(&s[i + and.len()..])) >= r.and_min
                {
                    hit = and.len();
                }
            }
        }
        if hit > 0 {
            cuts.push(i);
            i += hit;
        } else {
            i += 1;
        }
    }
    cuts.push(s.len());
    cuts.windows(2)
        .map(|w| trim_span(text, (a + w[0], a + w[1])))
        .filter(|p| p.1 > p.0)
        .collect()
}

/// "跑步、读书、写日记" is three things, "给丽娜、小王买礼物" is one: split only when every piece has an icon.
fn list_split(text: &[char], (a, b): Span) -> Vec<Span> {
    let r = rules();
    let s = &text[a..b];
    if !s.contains(&r.list) || s.iter().any(|c| r.colon.contains(c)) {
        return vec![(a, b)];
    }
    let mut pieces = vec![];
    let mut start = a;
    for i in a..=b {
        if i < b && text[i] != r.list {
            continue;
        }
        pieces.push(trim_span(text, (start, i)));
        start = i + 1;
    }
    let real = pieces.iter().all(|&(x, y)| {
        let icon = icon_of_rules(&text[x..y]);
        y > x && icon != r.fallback && icon != "mood"
    });
    if pieces.len() >= 2 && real {
        pieces
    } else {
        vec![(a, b)]
    }
}

fn strip_lead(s: &[char], list: &[Chars]) -> (Chars, Vec<Chars>) {
    let r = rules();
    let mut hits = vec![];
    let mut cur = s;
    loop {
        cur = trim_start(cur, &r.trim);
        let l = low(cur);
        if r.keep.iter().any(|k| at(&l, 0, k)) {
            return (cur.to_vec(), hits);
        }
        let hit = list
            .iter()
            .find(|e| at(&l, 0, e) && (!word(e.last()) || !word(l.get(e.len()))));
        let Some(hit) = hit else {
            return (cur.to_vec(), hits);
        };
        hits.push(hit.clone());
        cur = &cur[hit.len()..];
    }
}

fn strip_trail(s: &[char]) -> Chars {
    let r = rules();
    let mut cur = s;
    loop {
        cur = trim_end(cur, &r.trim);
        let l = low(cur);
        if r.trail_keep.iter().any(|k| ends(&l, k)) {
            return cur.to_vec();
        }
        let hit = r.trail.iter().find(|t| {
            ends(&l, t)
                && (!word(t.first())
                    || !word((l.len() - t.len()).checked_sub(1).and_then(|j| l.get(j))))
        });
        match hit {
            Some(h) if h.len() < cur.len() => cur = &cur[..cur.len() - h.len()],
            _ => return cur.to_vec(),
        }
    }
}

fn hold_of(s: &[char]) -> Option<&'static str> {
    let r = rules();
    if !find_all(&r.wait, s, &[]).is_empty() {
        Some("wait")
    } else if !find_all(&r.pause, s, &[]).is_empty() {
        Some("pause")
    } else {
        None
    }
}

/// "买菜：西红柿、鸡蛋、牛奶" → a task with three sub-tasks.
fn subs_of(s: &[char]) -> Option<(Chars, Vec<Chars>)> {
    let r = rules();
    let i = s.iter().position(|c| r.colon.contains(c))?;
    if i == 0 {
        return None;
    }
    let head = tidy(&s[..i]);
    let subs: Vec<Chars> = s[i + 1..]
        .split(|c| *c == r.list)
        .map(tidy)
        .filter(|x| !x.is_empty())
        .collect();
    (!head.is_empty() && subs.len() >= 2).then_some((head, subs))
}

struct Pending {
    times: Vec<String>,
    first: bool,
    hold: Option<&'static str>,
    start: usize,
    end: usize,
}

/// Rules-only Layer 1 fallback, mirroring `src/core/organize.ts` (`segment`).
pub fn segment_rules(text: &str) -> Result<Vec<OrganizedItem>, String> {
    let r = rules();
    if text.encode_utf16().count() > r.max_len {
        return Err(format!("Input longer than {} characters", r.max_len));
    }
    let text = chars(text);
    let mut u16 = vec![0u32];
    for c in &text {
        u16.push(u16.last().unwrap_or(&0) + c.len_utf16() as u32);
    }
    let mut items: Vec<OrganizedItem> = vec![];
    let mut spans: Vec<Span> = vec![];
    let mut pending: Option<Pending> = None;
    let parts: Vec<Span> = clauses(&text)
        .into_iter()
        .flat_map(|c| connector_split(&text, c))
        .flat_map(|p| list_split(&text, p))
        .collect();
    for (a, b) in parts {
        let raw = &text[a..b];
        let lraw = low(raw);
        let hold = hold_of(raw);
        let times = find_all(&r.time, raw, &r.reject);
        let time_text: Vec<String> = times.iter().map(|&(x, y)| text_of(&raw[x..y])).collect();
        let mood = r.note_zh.iter().any(|k| includes(&lraw, k))
            || r.note_en.iter().any(|k| has_word(&lraw, k));
        let raw_icon = icon_of_rules(raw);
        let note = mood && hold.is_none() && (raw_icon == "mood" || raw_icon == r.fallback);

        let mut first = false;
        let mut subs = None;
        let body = if note {
            tidy(&strip_lead(raw, &r.lead_conn).0)
        } else {
            // A pause phrase says how, not what: "护照续签先放着" is the task "护照续签", on hold.
            let mut cut: Vec<(usize, usize)> = times
                .iter()
                .map(|&(x, y)| (x, y + deadline_len(raw, y, r)))
                .collect();
            if hold == Some("pause") {
                cut.extend(find_all(&r.pause, raw, &[]));
            }
            cut.sort_by_key(|p| p.0);
            let mut rest = Chars::new();
            let mut pos = 0;
            for (x, y) in cut {
                if x < pos {
                    continue;
                }
                rest.extend_from_slice(&raw[pos..x]);
                pos = y;
            }
            rest.extend_from_slice(&raw[pos..]);
            let (lead, hits) = strip_lead(&rest, &r.lead_all);
            first = hits.iter().any(|h| r.first_lead.contains(h))
                || r.first_any.iter().any(|k| contains(&lraw, k));
            let mut s = text_of(&strip_trail(&lead));
            for (from, to) in &r.squash {
                s = s.replace(from.as_str(), to);
            }
            let mut body = tidy(&chars(&s));
            if let Some((head, list)) = subs_of(&body) {
                body = head;
                subs = Some(list.iter().map(|x| text_of(x)).collect());
            }
            body
        };

        if body.is_empty() {
            // "明天，给妈妈打电话": a part that was only a time or a priority word belongs to the next thing said.
            let p = pending.take();
            pending = Some(Pending {
                times: p
                    .as_ref()
                    .map(|p| p.times.clone())
                    .unwrap_or_default()
                    .into_iter()
                    .chain(time_text)
                    .collect(),
                first: p.as_ref().is_some_and(|p| p.first) || first,
                hold: p.as_ref().and_then(|p| p.hold).or(hold),
                start: p.as_ref().map_or(a, |p| p.start),
                end: b,
            });
            continue;
        }
        let p = pending.take();
        let mut all = p.as_ref().map(|p| p.times.clone()).unwrap_or_default();
        all.extend(time_text);
        let icon = icon_of_rules(&body);
        let start = p.as_ref().map_or(a, |p| p.start);
        items.push(OrganizedItem {
            bucket: if note {
                "note"
            } else if first || p.as_ref().is_some_and(|p| p.first) {
                "first"
            } else {
                "second"
            }
            .into(),
            text: text_of(&body),
            subs,
            // A note is kept as said, so a time in it ("今天好累") is part of the wording, not a schedule.
            time_expr: (!all.is_empty() && !note).then(|| all.join(" ")),
            target_date: None,
            alarm: None,
            end_time: None,
            repeat: None,
            every: None,
            hold: hold.or(p.as_ref().and_then(|p| p.hold)).map(Into::into),
            icon: icon.into(),
            source_span: [0, 0],
            confidence: if note {
                0.5
            } else if icon != r.fallback || !all.is_empty() || first {
                0.6
            } else {
                0.4
            },
            source: "rules".into(),
        });
        spans.push((start, b));
    }
    // "交房租，每月15号": a time said last belongs to the task before it.
    if let (Some(p), Some(last), Some(span)) = (pending, items.last_mut(), spans.last_mut())
        && last.bucket != "note"
    {
        let mut times: Vec<String> = last.time_expr.take().into_iter().collect();
        times.extend(p.times);
        last.time_expr = (!times.is_empty()).then(|| times.join(" "));
        if p.first {
            last.bucket = "first".into();
        }
        if last.hold.is_none() {
            last.hold = p.hold.map(Into::into);
        }
        span.1 = p.end;
    }
    for (item, (a, b)) in items.iter_mut().zip(spans) {
        item.source_span = [u16[a], u16[b]];
    }
    Ok(items)
}

fn segment_with_mode(text: &str) -> Result<(Vec<OrganizedItem>, &'static str), String> {
    let r = rules();
    if text.encode_utf16().count() > r.max_len {
        return Err(format!("Input longer than {} characters", r.max_len));
    }
    if let Some(m) = org_net()
        && let Ok(mut net) = m.lock()
        && let Some(items) = net.segment(
            text,
            #[cfg(test)]
            None,
        )
    {
        return Ok((items, "model"));
    }
    Ok((segment_rules(text)?, "rules_only"))
}

/// Layer 1, text only. Spans are UTF-16 offsets into `text`.
/// Uses the bundled INT8 ONNX organizer when verified on disk, falling back to rules otherwise.
#[allow(dead_code)]
pub fn segment(text: &str) -> Result<Vec<OrganizedItem>, String> {
    segment_with_mode(text).map(|(items, _)| items)
}

/* ---------- ONNX organizer model ---------- */

const ORG_MANIFEST: &str = include_str!("../../resources/ml/organize/manifest.sha256");
const BASE_MANIFEST: &str = include_str!("../../resources/ml/manifest.sha256");

#[derive(Deserialize)]
struct OrgConfig {
    max_seg_len: usize,
    seg_stride: usize,
    max_icon_len: usize,
    span_labels: Vec<String>,
    role_labels: Vec<String>,
    icon_ids: Vec<String>,
    icon_kinds: Vec<String>,
    kind_cover: BTreeMap<String, String>,
    #[serde(rename = "icon_T")]
    icon_t: f64,
    icon_min: f64,
    kind_min: f64,
    pause_labels: Vec<String>,
    pause_min: f64,
    close_min: f64,
}

#[cfg(test)]
#[derive(Default)]
struct SegTrace {
    ids: Vec<Vec<u32>>,
    span_top: Vec<usize>,
    role_top: Vec<usize>,
}

#[cfg(test)]
#[derive(Default)]
struct IconTrace {
    ids: Vec<u32>,
    top: usize,
}

type TokenLogits = (usize, [f32; 7], [f32; 8]);
type RawSeg = (Vec<(usize, usize)>, Vec<[f32; 7]>, Vec<[f32; 8]>);

struct OrgNet {
    seg_tok: Tokenizer,
    icon_tok: Tokenizer,
    session: Session,
    cfg: OrgConfig,
    default_icon_idx: usize,
}

static ORG_NET: OnceLock<Option<Mutex<OrgNet>>> = OnceLock::new();

fn sha256_matches(path: &Path, expected: &str) -> bool {
    let mut h = Sha256::new();
    std::fs::File::open(path)
        .and_then(|mut f| std::io::copy(&mut f, &mut h))
        .is_ok()
        && format!("{:x}", h.finalize()) == expected
}

fn verify_organize(dir: &Path) -> bool {
    let org_dir = dir.join("organize");
    for line in ORG_MANIFEST.lines() {
        let Some((hash, name)) = line.split_once("  ") else {
            return false;
        };
        if !sha256_matches(&org_dir.join(name), hash) {
            return false;
        }
    }
    let mut checked = 0usize;
    for line in BASE_MANIFEST.lines() {
        let Some((hash, name)) = line.split_once("  ") else {
            return false;
        };
        if matches!(name, "tokenizer.json" | "libonnxruntime.dylib") {
            if !sha256_matches(&dir.join(name), hash) {
                return false;
            }
            checked += 1;
        }
    }
    checked == 2
}

fn ml_resource_dir() -> Option<PathBuf> {
    super::root_dir().cloned().or_else(|| {
        (cfg!(debug_assertions) || cfg!(test))
            .then(|| Path::new(env!("CARGO_MANIFEST_DIR")).join("resources/ml"))
    })
}

fn org_net() -> Option<&'static Mutex<OrgNet>> {
    ORG_NET
        .get_or_init(|| {
            let dir = ml_resource_dir()?;
            OrgNet::load(&dir).map(Mutex::new)
        })
        .as_ref()
}

fn canonical_icon(id: &str) -> &'static str {
    let r = rules();
    r.icons
        .iter()
        .find(|(k, _, _)| k == id)
        .map_or(r.fallback.as_str(), |(k, _, _)| k.as_str())
}

fn ascii_lower(s: &str) -> String {
    s.chars().map(|c| c.to_ascii_lowercase()).collect()
}

fn is_ascii_word_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '\''
}

fn softmax_f64(logits: &[f32], temp: f64) -> Vec<f64> {
    let mut max_v = f64::NEG_INFINITY;
    for &x in logits {
        let v = f64::from(x) / temp;
        if v > max_v {
            max_v = v;
        }
    }
    let mut exps = Vec::with_capacity(logits.len());
    let mut sum = 0.0_f64;
    for &x in logits {
        let e = (f64::from(x) / temp - max_v).exp();
        sum += e;
        exps.push(e);
    }
    for e in &mut exps {
        *e /= sum;
    }
    exps
}

fn argmax_f64(xs: &[f64]) -> usize {
    (1..xs.len()).fold(0, |best, i| if xs[i] > xs[best] { i } else { best })
}

#[cfg(test)]
fn argmax_f32(xs: &[f32]) -> usize {
    (1..xs.len()).fold(0, |best, i| if xs[i] > xs[best] { i } else { best })
}

fn tidy_str(s: &str) -> String {
    text_of(&tidy(&chars(s)))
}

fn join_runs(runs: &[&str]) -> String {
    let mut acc = String::new();
    for &r in runs {
        if r.is_empty() {
            continue;
        }
        if acc.is_empty() {
            acc.push_str(r);
            continue;
        }
        let left_clean = acc.trim_end_matches([' ', '\t', '\u{3000}']);
        let right_clean = r.trim_start_matches([' ', '\t', '\u{3000}']);
        if left_clean.is_empty() {
            acc = right_clean.to_string();
            continue;
        }
        if right_clean.is_empty() {
            continue;
        }
        let need_space = left_clean
            .chars()
            .next_back()
            .is_some_and(|c| c.is_ascii_alphanumeric())
            && right_clean
                .chars()
                .next()
                .is_some_and(|c| c.is_ascii_alphanumeric());
        let mut next = String::with_capacity(left_clean.len() + right_clean.len() + 1);
        next.push_str(left_clean);
        if need_space {
            next.push(' ');
        }
        next.push_str(right_clean);
        acc = next;
    }
    tidy_str(&acc)
}

fn byte_to_utf16_map(text: &str) -> HashMap<usize, u32> {
    let mut map = HashMap::with_capacity(text.chars().count() + 1);
    let mut u16_off = 0u32;
    for (b_off, ch) in text.char_indices() {
        map.insert(b_off, u16_off);
        u16_off += ch.len_utf16() as u32;
    }
    map.insert(text.len(), u16_off);
    map
}

fn smooth_latin_subwords(
    text: &str,
    offsets: &[(usize, usize)],
    span_logits: &[[f32; 7]],
    role_logits: &[[f32; 8]],
) -> (Vec<usize>, Vec<f64>, Vec<usize>, Vec<f64>) {
    let n = offsets.len();
    let mut span_ids = vec![0usize; n];
    let mut span_probs = vec![0.0_f64; n];
    let mut role_ids = vec![0usize; n];
    let mut role_probs = vec![0.0_f64; n];

    let is_latin_tok = |idx: usize| -> bool {
        let (a, b) = offsets[idx];
        a < b
            && text.is_char_boundary(a)
            && text.is_char_boundary(b)
            && !text[a..b].is_empty()
            && text[a..b].chars().all(is_ascii_word_char)
    };

    let mut i = 0;
    while i < n {
        let mut j = i + 1;
        if is_latin_tok(i) {
            while j < n && offsets[j].0 == offsets[j - 1].1 && is_latin_tok(j) {
                j += 1;
            }
        }
        if j - i == 1 {
            let sp = softmax_f64(&span_logits[i], 1.0);
            let si = argmax_f64(&sp);
            let rp = softmax_f64(&role_logits[i], 1.0);
            let ri = argmax_f64(&rp);
            span_ids[i] = si;
            span_probs[i] = sp[si];
            role_ids[i] = ri;
            role_probs[i] = rp[ri];
        } else {
            let sp_list: Vec<Vec<f64>> =
                (i..j).map(|k| softmax_f64(&span_logits[k], 1.0)).collect();
            let bucket_scores = [
                sp_list.iter().map(|p| p[0]).sum::<f64>(),
                sp_list.iter().map(|p| p[1] + p[2]).sum::<f64>(),
                sp_list.iter().map(|p| p[3] + p[4]).sum::<f64>(),
                sp_list.iter().map(|p| p[5] + p[6]).sum::<f64>(),
            ];
            let best_b = argmax_f64(&bucket_scores);
            let conf_s = bucket_scores[best_b] / (j - i) as f64;
            if best_b == 0 {
                for k in i..j {
                    span_ids[k] = 0;
                    span_probs[k] = conf_s;
                }
            } else {
                let b_cls = 1 + (best_b - 1) * 2;
                let i_cls = b_cls + 1;
                let first_is_b = sp_list[0][b_cls] >= sp_list[0][i_cls];
                span_ids[i] = if first_is_b { b_cls } else { i_cls };
                span_probs[i] = conf_s;
                for k in (i + 1)..j {
                    span_ids[k] = i_cls;
                    span_probs[k] = conf_s;
                }
            }

            let rp_list: Vec<Vec<f64>> =
                (i..j).map(|k| softmax_f64(&role_logits[k], 1.0)).collect();
            let role_groups = [
                rp_list.iter().map(|p| p[0]).sum::<f64>(),
                rp_list.iter().map(|p| p[1]).sum::<f64>(),
                rp_list.iter().map(|p| p[2] + p[3]).sum::<f64>(),
                rp_list.iter().map(|p| p[4] + p[5]).sum::<f64>(),
                rp_list.iter().map(|p| p[6]).sum::<f64>(),
                rp_list.iter().map(|p| p[7]).sum::<f64>(),
            ];
            let best_g = argmax_f64(&role_groups);
            let conf_r = role_groups[best_g] / (j - i) as f64;
            match best_g {
                0 => {
                    for k in i..j {
                        role_ids[k] = 0;
                        role_probs[k] = conf_r;
                    }
                }
                1 => {
                    for k in i..j {
                        role_ids[k] = 1;
                        role_probs[k] = conf_r;
                    }
                }
                2 => {
                    let first_b = rp_list[0][2] >= rp_list[0][3];
                    role_ids[i] = if first_b { 2 } else { 3 };
                    role_probs[i] = conf_r;
                    for k in (i + 1)..j {
                        role_ids[k] = 3;
                        role_probs[k] = conf_r;
                    }
                }
                3 => {
                    let first_b = rp_list[0][4] >= rp_list[0][5];
                    role_ids[i] = if first_b { 4 } else { 5 };
                    role_probs[i] = conf_r;
                    for k in (i + 1)..j {
                        role_ids[k] = 5;
                        role_probs[k] = conf_r;
                    }
                }
                4 => {
                    for k in i..j {
                        role_ids[k] = 6;
                        role_probs[k] = conf_r;
                    }
                }
                _ => {
                    for k in i..j {
                        role_ids[k] = 7;
                        role_probs[k] = conf_r;
                    }
                }
            }
        }
        i = j;
    }

    (span_ids, span_probs, role_ids, role_probs)
}

fn decode_segment(
    text: &str,
    offsets: &[(usize, usize)],
    span_logits: &[[f32; 7]],
    role_logits: &[[f32; 8]],
) -> Vec<OrganizedItem> {
    if text.trim().is_empty() || offsets.is_empty() {
        return vec![];
    }
    let b2u16 = byte_to_utf16_map(text);
    let (span_ids, span_probs, role_ids, role_probs) =
        smooth_latin_subwords(text, offsets, span_logits, role_logits);

    // Labelled spans open with a B- tag. An I- tag of another bucket only cuts after punctuation;
    // anywhere else it is a doubt about the bucket, and cutting would break a word in half.
    let kind = |k: usize| (span_ids[k] - 1) / 2;
    let mut spans: Vec<Vec<usize>> = vec![];
    let mut open = false;
    for (idx, &sid) in span_ids.iter().enumerate() {
        if sid == 0 {
            open = false;
            continue;
        }
        let cut = !open
            || matches!(sid, 1 | 3 | 5)
            || (kind(idx - 1) != kind(idx)
                && text[..offsets[idx].0]
                    .trim_end()
                    .ends_with(['，', ',', '。', '.', '；', ';', '！', '!', '？', '?', '、']));
        if cut {
            spans.push(vec![]);
            open = true;
        }
        spans.last_mut().unwrap().push(idx);
    }
    let raw_items = spans.into_iter().map(|toks| {
        let mut votes = [0usize; 3];
        for &k in &toks {
            votes[kind(k)] += 1;
        }
        let most = *votes.iter().max().unwrap();
        let opening = kind(toks[0]);
        let top = if votes[opening] == most {
            opening
        } else {
            votes.iter().position(|&n| n == most).unwrap()
        };
        (["first", "second", "note"][top], toks)
    });

    let mut out: Vec<OrganizedItem> = vec![];
    let mut pending_times: Vec<String> = vec![];
    let mut pending_first = false;
    let mut pending_hold: Option<&'static str> = None;
    let mut pending_start: Option<usize> = None;
    let mut pending_end: Option<usize> = None;

    for (bucket, toks) in raw_items {
        let mut span_a = offsets[toks[0]].0;
        let mut span_b = offsets[*toks.last().unwrap()].1;
        while span_a < span_b {
            let Some(ch) = text[span_a..span_b].chars().next() else {
                break;
            };
            if matches!(ch, ' ' | '\t' | '\r' | '\n' | '\u{3000}') {
                span_a += ch.len_utf8();
            } else {
                break;
            }
        }
        while span_b > span_a {
            let Some(ch) = text[span_a..span_b].chars().next_back() else {
                break;
            };
            if matches!(ch, ' ' | '\t' | '\r' | '\n' | '\u{3000}') {
                span_b -= ch.len_utf8();
            } else {
                break;
            }
        }
        if span_b <= span_a {
            continue;
        }

        let conf = (toks
            .iter()
            .map(|&k| span_probs[k] + role_probs[k])
            .sum::<f64>()
            / (2.0 * toks.len() as f64)
            * 1e4)
            .round() as f32
            / 1e4;

        if bucket == "note" {
            let mut first_keep: Option<usize> = None;
            let mut last_keep: Option<usize> = None;
            for &k in &toks {
                if role_ids[k] != 0 {
                    if first_keep.is_none() {
                        first_keep = Some(k);
                    }
                    last_keep = Some(k);
                }
            }
            let body_str = match (first_keep, last_keep) {
                (Some(fk), Some(lk)) => tidy_str(&text[offsets[fk].0..offsets[lk].1]),
                _ => tidy_str(&text[span_a..span_b]),
            };
            if body_str.is_empty() {
                continue;
            }
            out.push(OrganizedItem {
                bucket: "note".into(),
                text: body_str,
                subs: None,
                time_expr: None,
                target_date: None,
                alarm: None,
                end_time: None,
                repeat: None,
                every: None,
                hold: None,
                icon: rules().fallback.clone(),
                source_span: [b2u16[&span_a], b2u16[&span_b]],
                confidence: conf,
                source: "model".into(),
            });
            continue;
        }

        let mut body_runs: Vec<(usize, usize)> = vec![];
        let mut time_chunks: Vec<(usize, usize)> = vec![];
        let mut sub_chunks: Vec<(usize, usize)> = vec![];
        let mut has_wait = false;
        let mut has_pause = false;

        for (pos, &k) in toks.iter().enumerate() {
            let rid = role_ids[k];
            let (a, b) = offsets[k];
            match rid {
                1 | 6 => {
                    if rid == 6 {
                        has_wait = true;
                    }
                    let contiguous = pos > 0
                        && body_runs
                            .last()
                            .is_some_and(|last| offsets[toks[pos - 1]].1 == last.1);
                    if contiguous {
                        if let Some(last) = body_runs.last_mut() {
                            last.1 = b;
                        }
                    } else {
                        body_runs.push((a, b));
                    }
                }
                2 => time_chunks.push((a, b)),
                3 => {
                    if let Some(last) = time_chunks.last_mut() {
                        last.1 = b;
                    } else {
                        time_chunks.push((a, b));
                    }
                }
                4 => sub_chunks.push((a, b)),
                5 => {
                    if let Some(last) = sub_chunks.last_mut() {
                        last.1 = b;
                    } else {
                        sub_chunks.push((a, b));
                    }
                }
                7 => has_pause = true,
                _ => {}
            }
        }

        let run_slices: Vec<&str> = body_runs.iter().map(|&(a, b)| &text[a..b]).collect();
        let body_str = join_runs(&run_slices);
        let time_strs: Vec<String> = time_chunks
            .iter()
            .map(|&(a, b)| tidy_str(&text[a..b]))
            .filter(|s| !s.is_empty())
            .collect();
        let sub_strs: Vec<String> = sub_chunks
            .iter()
            .map(|&(a, b)| tidy_str(&text[a..b]))
            .filter(|s| !s.is_empty())
            .collect();
        let hold = if has_wait {
            Some("wait")
        } else if has_pause {
            Some("pause")
        } else {
            None
        };

        if body_str.is_empty() {
            pending_times.extend(time_strs);
            pending_first = pending_first || bucket == "first";
            pending_hold = pending_hold.or(hold);
            if pending_start.is_none() {
                pending_start = Some(span_a);
            }
            pending_end = Some(span_b);
            continue;
        }

        let mut all_times = std::mem::take(&mut pending_times);
        all_times.extend(time_strs);
        let final_bucket = if bucket == "first" || pending_first {
            "first"
        } else {
            "second"
        };
        let final_hold = hold.or(pending_hold);
        let final_start = pending_start.unwrap_or(span_a);
        pending_first = false;
        pending_hold = None;
        pending_start = None;
        pending_end = None;

        out.push(OrganizedItem {
            bucket: final_bucket.into(),
            text: body_str,
            subs: (sub_strs.len() >= 2).then_some(sub_strs),
            time_expr: (!all_times.is_empty()).then(|| all_times.join(" ")),
            target_date: None,
            alarm: None,
            end_time: None,
            repeat: None,
            every: None,
            hold: final_hold.map(Into::into),
            icon: rules().fallback.clone(),
            source_span: [b2u16[&final_start], b2u16[&span_b]],
            confidence: conf,
            source: "model".into(),
        });
    }

    if !pending_times.is_empty()
        && let Some(last) = out.last_mut()
        && last.bucket != "note"
    {
        let mut merged: Vec<String> = last.time_expr.take().into_iter().collect();
        merged.extend(pending_times);
        last.time_expr = Some(merged.join(" "));
        if pending_first {
            last.bucket = "first".into();
        }
        if last.hold.is_none() {
            last.hold = pending_hold.map(Into::into);
        }
        if let Some(pe) = pending_end {
            last.source_span[1] = b2u16[&pe];
        }
    }

    out
}

impl OrgConfig {
    /// The icon when it is likely enough, else the cover of a likely kind, else `default`.
    fn decode_icon(&self, logits: &[f32], default_idx: usize) -> &str {
        let probs = softmax_f64(logits, self.icon_t);
        let mut best = (0usize, -1.0_f64);
        let mut kinds: BTreeMap<&str, f64> = BTreeMap::new();
        for (i, &p) in probs.iter().enumerate() {
            if i == default_idx {
                continue;
            }
            if p > best.1 {
                best = (i, p);
            }
            *kinds.entry(&self.icon_kinds[i]).or_default() += p;
        }
        let def_p = probs[default_idx];
        if best.1 >= self.icon_min && best.1 > def_p {
            return &self.icon_ids[best.0];
        }
        kinds
            .into_iter()
            .max_by(|a, b| a.1.total_cmp(&b.1))
            .filter(|&(_, p)| p >= self.kind_min && p > def_p)
            .and_then(|(k, _)| self.kind_cover.get(k))
            .map_or("default", String::as_str)
    }
}

/// UTF-16 offset the sticker stands before: the best-scoring token that starts a word, never one inside
/// a title or a quotation.
fn decode_anchor(text: &str, offsets: &[(usize, usize)], scores: &[f32]) -> u32 {
    let mut best = (0usize, f32::NEG_INFINITY);
    for (&(a, b), &score) in offsets.iter().zip(scores) {
        if a >= b || !text.is_char_boundary(a) {
            continue;
        }
        let Some(c) = text[a..].chars().next() else {
            continue;
        };
        let stands = c.is_alphanumeric() || closer(c).is_some() || "#@$¥".contains(c);
        let mid_word = is_ascii_word_char(c)
            && text[..a]
                .chars()
                .next_back()
                .is_some_and(is_ascii_word_char);
        if stands && !mid_word && score > best.1 {
            best = (a, score);
        }
    }
    let t = chars(text);
    let at = outside_quotes(&t, text[..best.0].chars().count());
    utf16_len(&t[..at])
}

const PAUSE_LABELS: [&str; 4] = ["NONE", "COMMA", "ENUM", "COLON"];
const SPACES: [char; 5] = [' ', '\t', '\r', '\n', '\u{3000}'];
/// Characters that already hold the words on either side apart.
/// No pause goes after the first set or before the second: a mark stands there already, or the sign belongs to its word.
const SHUT_LEFT: &str = "，,、:：;；。.！!？?~～—-/·…（(《“「『〈&+@#$¥";
const SHUT_RIGHT: &str = "，,、:：;；。.！!？?~～—-/·…）)》”」』〉&+%";

fn is_cjk(c: char) -> bool {
    ('\u{3400}'..='\u{9fff}').contains(&c)
}
fn space_before(text: &str, a: usize) -> bool {
    text.get(..a)
        .and_then(|s| s.chars().next_back())
        .is_some_and(|c| SPACES.contains(&c))
}

/// Byte ranges inside quotation marks and brackets, where nothing is ever added.
fn quoted(text: &str) -> Vec<(usize, usize)> {
    let mut out: Vec<(usize, usize)> = vec![];
    for (i, c) in text.char_indices() {
        if out.last().is_some_and(|&(_, end)| i <= end) {
            continue;
        }
        let close = match c {
            '（' => Some('）'),
            '(' => Some(')'),
            _ => closer(c),
        };
        let from = i + c.len_utf8();
        if let Some(n) = close.and_then(|x| text[from..].find(x)) {
            out.push((i, from + n));
        }
    }
    out
}

/// Where a reader would pause. Mirrors `decode_pauses` and `punctuate` in ml/org/schema.py.
fn decode_pauses(
    text: &str,
    offsets: &[(usize, usize)],
    logits: &[f32],
    pause_min: f64,
    close_min: f64,
) -> Vec<Stop> {
    let zh = text.chars().any(is_cjk);
    let marks = if zh {
        ["", "，", "、", "："]
    } else {
        ["", ", ", ", ", ": "]
    };
    let shut = quoted(text);
    let mut out = vec![];
    for (&(a, b), row) in offsets
        .iter()
        .zip(logits.as_chunks::<{ PAUSE_LABELS.len() }>().0)
    {
        if a >= b || !text.is_char_boundary(a) || shut.iter().any(|&(i, end)| a > i && a <= end) {
            continue;
        }
        let (Some(left), Some(right)) = (
            text[..a].trim_end_matches(SPACES).chars().next_back(),
            text[a..].chars().next(),
        ) else {
            continue;
        };
        let spaced = space_before(text, a);
        if SHUT_LEFT.contains(left)
            || SHUT_RIGHT.contains(right)
            || (!spaced && left.is_ascii_alphanumeric() && right.is_ascii_alphanumeric())
        {
            continue;
        }
        let p = softmax_f64(row, 1.0);
        let mark = if 1.0 - p[0] >= pause_min {
            marks[1 + argmax_f64(&p[1..])]
        } else if spaced && is_cjk(left) && is_cjk(right) && p[0] >= close_min {
            ""
        } else {
            continue;
        };
        out.push(Stop {
            at: text[..a].encode_utf16().count() as u32,
            mark,
        });
    }
    out
}

impl OrgNet {
    fn load(dir: &Path) -> Option<Self> {
        if !verify_organize(dir) {
            return None;
        }
        let org_dir = dir.join("organize");
        let cfg: OrgConfig =
            serde_json::from_slice(&std::fs::read(org_dir.join("config.json")).ok()?).ok()?;
        if cfg.span_labels.len() != 7
            || cfg.role_labels.len() != 8
            || cfg.pause_labels != PAUSE_LABELS
            || cfg.icon_t <= 0.0
            || cfg.icon_kinds.len() != cfg.icon_ids.len()
        {
            return None;
        }
        let default_icon_idx = cfg.icon_ids.iter().position(|id| id == "default")?;

        let mut seg_tok = Tokenizer::from_file(dir.join("tokenizer.json")).ok()?;
        seg_tok.with_padding(None);
        seg_tok
            .with_truncation(Some(TruncationParams {
                max_length: cfg.max_seg_len,
                stride: cfg.seg_stride,
                ..Default::default()
            }))
            .ok()?;

        let mut icon_tok = Tokenizer::from_file(dir.join("tokenizer.json")).ok()?;
        icon_tok.with_padding(None);
        icon_tok
            .with_truncation(Some(TruncationParams {
                max_length: cfg.max_icon_len,
                stride: 0,
                ..Default::default()
            }))
            .ok()?;

        let env = super::ort_env(dir)?;
        let session = Session::builder(&env)
            .ok()?
            .with_intra_threads(2)
            .ok()?
            .commit_from_file(org_dir.join("organize.int8.onnx"))
            .ok()?;

        Some(Self {
            seg_tok,
            icon_tok,
            session,
            cfg,
            default_icon_idx,
        })
    }

    fn raw_seg(
        &mut self,
        text: &str,
        #[cfg(test)] mut trace: Option<&mut SegTrace>,
    ) -> Option<RawSeg> {
        let low = ascii_lower(text);
        let enc = self.seg_tok.encode(low.as_str(), true).ok()?;
        let mut best: BTreeMap<(usize, usize), TokenLogits> = BTreeMap::new();

        for e in std::iter::once(&enc).chain(enc.get_overflowing().iter()) {
            let n = e.len();
            #[cfg(test)]
            if let Some(tr) = trace.as_deref_mut() {
                tr.ids.push(e.get_ids().to_vec());
            }
            let ids_tensor = Tensor::from_array((
                [1, n],
                e.get_ids()
                    .iter()
                    .map(|&x| i64::from(x))
                    .collect::<Vec<_>>(),
            ))
            .ok()?;
            let mask_tensor = Tensor::from_array((
                [1, n],
                e.get_attention_mask()
                    .iter()
                    .map(|&x| i64::from(x))
                    .collect::<Vec<_>>(),
            ))
            .ok()?;
            let gap_tensor = Tensor::from_array(([1, n], vec![0i64; n])).ok()?;
            let out = self
                .session
                .run(ort::inputs!["ids" => ids_tensor, "mask" => mask_tensor, "gap" => gap_tensor])
                .ok()?;
            let sp = out["span"].try_extract_tensor::<f32>().ok()?.1;
            let rp = out["role"].try_extract_tensor::<f32>().ok()?.1;

            for (j, &(a, b)) in e.get_offsets().iter().enumerate() {
                if a >= b || !text.is_char_boundary(a) || !text.is_char_boundary(b) {
                    continue;
                }
                let depth = j.min(n - 1 - j);
                if best.get(&(a, b)).is_some_and(|v| v.0 >= depth) {
                    continue;
                }
                let s_arr: [f32; 7] = sp[j * 7..j * 7 + 7].try_into().ok()?;
                let r_arr: [f32; 8] = rp[j * 8..j * 8 + 8].try_into().ok()?;
                best.insert((a, b), (depth, s_arr, r_arr));
            }
        }

        let mut offsets = Vec::with_capacity(best.len());
        let mut span_logits = Vec::with_capacity(best.len());
        let mut role_logits = Vec::with_capacity(best.len());
        for ((a, b), (_, s, r)) in best {
            #[cfg(test)]
            if let Some(tr) = trace.as_deref_mut() {
                tr.span_top.push(argmax_f32(&s));
                tr.role_top.push(argmax_f32(&r));
            }
            offsets.push((a, b));
            span_logits.push(s);
            role_logits.push(r);
        }
        Some((offsets, span_logits, role_logits))
    }

    fn pick(&mut self, text: &str, #[cfg(test)] trace: Option<&mut IconTrace>) -> Option<IconPick> {
        if text.trim().is_empty() {
            return Some(IconPick {
                icon: canonical_icon("default"),
                at: 0,
                stops: vec![],
            });
        }
        let low = ascii_lower(text);
        let enc = self.icon_tok.encode(low.as_str(), true).ok()?;
        let n = enc.len();
        let ids_tensor = Tensor::from_array((
            [1, n],
            enc.get_ids()
                .iter()
                .map(|&x| i64::from(x))
                .collect::<Vec<_>>(),
        ))
        .ok()?;
        let mask_tensor = Tensor::from_array((
            [1, n],
            enc.get_attention_mask()
                .iter()
                .map(|&x| i64::from(x))
                .collect::<Vec<_>>(),
        ))
        .ok()?;
        // WordPiece drops spaces, and a space is the strongest hint that the writer paused.
        let gap = enc
            .get_offsets()
            .iter()
            .map(|&(a, b)| i64::from(b > a && space_before(text, a)))
            .collect::<Vec<_>>();
        let gap_tensor = Tensor::from_array(([1, n], gap)).ok()?;
        let out = self
            .session
            .run(ort::inputs!["ids" => ids_tensor, "mask" => mask_tensor, "gap" => gap_tensor])
            .ok()?;
        let logits = out["icon"].try_extract_tensor::<f32>().ok()?.1;
        if logits.len() != self.cfg.icon_ids.len() {
            return None;
        }
        #[cfg(test)]
        if let Some(tr) = trace {
            tr.ids = enc.get_ids().to_vec();
            tr.top = argmax_f32(logits);
        }
        let icon = self.cfg.decode_icon(logits, self.default_icon_idx);
        let at = if icon == "default" {
            0
        } else {
            let scores = out["anchor"].try_extract_tensor::<f32>().ok()?.1;
            decode_anchor(text, enc.get_offsets(), scores)
        };
        let pauses = out["pause"].try_extract_tensor::<f32>().ok()?.1;
        let stops = decode_pauses(
            text,
            enc.get_offsets(),
            pauses,
            self.cfg.pause_min,
            self.cfg.close_min,
        );
        Some(IconPick {
            icon: canonical_icon(icon),
            at,
            stops,
        })
    }

    fn segment(
        &mut self,
        text: &str,
        #[cfg(test)] trace: Option<&mut SegTrace>,
    ) -> Option<Vec<OrganizedItem>> {
        if text.trim().is_empty() {
            #[cfg(test)]
            if let Some(tr) = trace {
                let _ = self.raw_seg(text, Some(tr));
            }
            return Some(vec![]);
        }
        let (offsets, span_logits, role_logits) = self.raw_seg(
            text,
            #[cfg(test)]
            trace,
        )?;
        let mut items = decode_segment(text, &offsets, &span_logits, &role_logits);
        for item in &mut items {
            if let Some(p) = self.pick(
                &item.text,
                #[cfg(test)]
                None,
            ) {
                item.icon = p.icon.into();
            }
        }
        Some(items)
    }
}

/// Registered people named in `text` (longest name first, whole words for Latin names).
/// Offsets are UTF-16 units into `text`.
fn registry_entities(text: &str, reg: &Registry) -> Vec<Entity> {
    let ignored: Vec<String> = reg.ignored.iter().map(|i| i.to_lowercase()).collect();
    let mut names: Vec<Chars> = reg
        .people
        .iter()
        .flat_map(|n| std::iter::once(&n.name).chain(&n.aliases).map(|s| chars(s)))
        .filter(|n| !text_of(n).trim().is_empty() && !ignored.contains(&text_of(n).to_lowercase()))
        .collect();
    names.sort_by_key(|n| std::cmp::Reverse(n.iter().map(|c| c.len_utf16()).sum::<usize>()));
    let t = chars(text);
    let hay = low(&t);
    let mut u16 = vec![0u32];
    for c in &t {
        u16.push(u16.last().unwrap_or(&0) + c.len_utf16() as u32);
    }
    let mut out = vec![];
    let mut i = 0;
    while i < t.len() {
        let hit = names.iter().find(|n| {
            at(&hay, i, &low(n))
                && !(latin(n.first()) && latin(before(&t, i)))
                && !(latin(n.last()) && latin(t.get(i + n.len())))
        });
        if let Some(n) = hit {
            out.push(Entity {
                start: u16[i],
                end: u16[i + n.len()],
                text: text_of(&t[i..i + n.len()]),
                label: "person".into(),
                source: "user_override".into(),
                score: None,
                decision: "auto".into(),
            });
            i += n.len();
        } else {
            i += 1;
        }
    }
    out
}

fn valid_day(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return false;
    }
    let num = |r: std::ops::Range<usize>| {
        s.get(r)
            .filter(|x| x.bytes().all(|c| c.is_ascii_digit()))
            .and_then(|x| x.parse::<u32>().ok())
    };
    let (Some(y), Some(m), Some(d)) = (num(0..4), num(5..7), num(8..10)) else {
        return false;
    };
    let leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
    let days = [
        31,
        if leap { 29 } else { 28 },
        31,
        30,
        31,
        30,
        31,
        31,
        30,
        31,
        30,
        31,
    ];
    (1..=12).contains(&m) && d >= 1 && d <= days[m as usize - 1]
}

pub fn organize(req: &OrganizeRequest) -> Result<OrganizeResult, String> {
    let t0 = Instant::now();
    if !valid_day(&req.today) {
        return Err("today must be a YYYY-MM-DD date".into());
    }
    if !matches!(req.lang.as_str(), "zh" | "en") {
        return Err("lang must be zh or en".into());
    }
    let (raw_items, mode) = segment_with_mode(&req.text)?;
    let items = raw_items
        .into_iter()
        .map(|item| {
            let entities = registry_entities(&item.text, &req.registry);
            Wire { item, entities }
        })
        .collect();
    Ok(OrganizeResult {
        items,
        mode: mode.into(),
        elapsed_ms: (t0.elapsed().as_secs_f64() * 1e5).round() / 100.0,
    })
}

#[tauri::command]
pub async fn organize_input(request: OrganizeRequest) -> Result<OrganizeResult, String> {
    crate::blocking(move || organize(&request)).await
}

#[tauri::command]
pub async fn classify_icons(texts: Vec<String>) -> Result<Vec<IconPick>, String> {
    crate::blocking(move || classify(&texts)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn request(text: &str, today: &str, lang: &str) -> OrganizeRequest {
        serde_json::from_value(json!({
            "text": text,
            "today": today,
            "lang": lang,
            "registry": {"people": [{"name": "丽娜", "aliases": []}, {"name": "Sarah", "aliases": ["Sal"]}], "ignored": []}
        }))
        .unwrap()
    }

    #[test]
    fn shared_cases_match_the_typescript_rules() {
        let file: Value =
            serde_json::from_str(include_str!("../../../src/core/organize.cases.json")).unwrap();
        let cases = file["cases"].as_array().unwrap();
        assert!(cases.len() >= 20);
        for case in cases {
            let text = case["text"].as_str().unwrap();
            let got: Vec<Value> = segment_rules(text)
                .unwrap()
                .iter()
                .map(|i| {
                    let mut v = json!({
                        "bucket": i.bucket, "text": i.text, "timeExpr": i.time_expr,
                        "hold": i.hold, "icon": i.icon, "sourceSpan": i.source_span,
                    });
                    if let Some(s) = &i.subs {
                        v["subs"] = json!(s);
                    }
                    v
                })
                .collect();
            assert_eq!(Value::Array(got), case["items"], "case: {text}");
        }
    }

    #[test]
    fn organize_input_shape() {
        let out = organize(&request(
            "今天想先把幻灯片收尾，给丽娜买礼物，下午三点看牙医，晚上挺累的但还挺开心",
            "2026-12-18",
            "zh",
        ))
        .unwrap();
        let v = serde_json::to_value(&out).unwrap();
        assert_eq!(v["mode"], "model");
        let items = v["items"].as_array().unwrap();
        assert_eq!(items.len(), 4);
        assert_eq!(items[0]["bucket"], "first");
        assert_eq!(items[1]["icon"], "gift");
        assert_eq!(items[1]["entities"][0]["text"], "丽娜");
        assert_eq!(items[1]["entities"][0]["label"], "person");
        assert_eq!(items[1]["entities"][0]["start"], 1);
        assert_eq!(items[2]["timeExpr"], "下午三点");
        assert_eq!(items[2]["targetDate"], Value::Null);
        assert_eq!(items[3]["bucket"], "note");
        assert_eq!(items[0]["source"], "model");
        assert!(items[0].get("subs").is_none());
        assert!(v["elapsedMs"].as_f64().unwrap() >= 0.0);
    }

    #[test]
    fn model_solves_semantic_hard_cases() {
        let cases = [
            ("email Sarah about the budget", 1, "second", "mail"),
            ("看《海街日记》", 1, "second", "movie"),
            ("买花给妈妈", 1, "second", "gift"),
            ("昨天跑了步", 1, "note", "run"),
            ("周六上午十点去拔智齿", 1, "second", "dentist"),
            ("urgent: fix oauth redirect crash", 1, "first", "bug"),
        ];
        for (text, len, bucket, icon) in cases {
            let items = segment(text).unwrap();
            assert_eq!(items.len(), len, "case: {text}");
            assert_eq!(items[0].source, "model", "case: {text}");
            assert_eq!(items[0].bucket, bucket, "case: {text}");
            assert_eq!(items[0].icon, icon, "case: {text}");
        }
        // Run-on without punctuation splits cleanly into 4 tasks
        let runon =
            segment("今天想先改完方案然后给爸爸打个电话顺便买菜别忘了下午四点看牙医").unwrap();
        assert_eq!(runon.len(), 4);
        assert_eq!(runon[0].bucket, "first");
        assert_eq!(runon[0].text, "改完方案");
        assert_eq!(runon[1].text, "给爸爸打电话");
        assert_eq!(runon[2].text, "买菜");
        assert_eq!(runon[3].text, "看牙医");
        assert_eq!(runon[3].time_expr.as_deref(), Some("下午四点"));

        // English colon-separated subtasks
        let subs = segment("groceries: milk, eggs, bread").unwrap();
        assert_eq!(subs.len(), 1);
        assert_eq!(subs[0].text, "groceries");
        assert_eq!(
            subs[0].subs.as_deref(),
            Some(&["milk".to_string(), "eggs".to_string(), "bread".to_string()][..])
        );
    }

    #[test]
    fn an_unsure_bucket_never_cuts_a_word() {
        let decode = |text: &str, tags: &[usize]| -> Vec<String> {
            let offsets: Vec<_> = text
                .char_indices()
                .map(|(i, c)| (i, i + c.len_utf8()))
                .collect();
            let spans: Vec<[f32; 7]> = tags
                .iter()
                .map(|&t| std::array::from_fn(|i| if i == t { 9.0 } else { 0.0 }))
                .collect();
            let roles: Vec<[f32; 8]> = tags
                .iter()
                .map(|_| std::array::from_fn(|i| if i == 1 { 9.0 } else { 0.0 }))
                .collect();
            decode_segment(text, &offsets, &spans, &roles)
                .into_iter()
                .map(|it| format!("{} {}", it.bucket, it.text))
                .collect()
        };
        assert_eq!(
            decode("把床单洗了", &[3, 4, 6, 4, 6]),
            ["second 把床单洗了"]
        );
        assert_eq!(
            decode("交了，开会", &[5, 6, 6, 4, 4]),
            ["note 交了", "second 开会"]
        );
    }

    #[test]
    fn model_shared_cases_structural_contract() {
        let file: Value =
            serde_json::from_str(include_str!("../../../src/core/organize.cases.json")).unwrap();
        let cases = file["cases"].as_array().unwrap();
        let ids: Vec<&str> = rules().icons.iter().map(|(id, _, _)| id.as_str()).collect();
        for case in cases {
            let text = case["text"].as_str().unwrap();
            let expected = case["items"].as_array().unwrap();
            let got = segment(text).unwrap();
            assert_eq!(got.len(), expected.len(), "count mismatch on: {text}");
            let max_u16 = text.encode_utf16().count() as u32;
            for (g, e) in got.iter().zip(expected.iter()) {
                assert_eq!(g.source, "model");
                assert_eq!(g.bucket, e["bucket"].as_str().unwrap(), "bucket on: {text}");
                assert_eq!(
                    g.time_expr.as_deref(),
                    e["timeExpr"].as_str(),
                    "time on: {text}"
                );
                assert_eq!(g.hold.as_deref(), e["hold"].as_str(), "hold on: {text}");
                assert!(ids.contains(&g.icon.as_str()), "invalid icon on: {text}");
                assert!(g.source_span[0] <= g.source_span[1] && g.source_span[1] <= max_u16);
                let exp_subs: Option<Vec<String>> = e
                    .get("subs")
                    .and_then(|v| v.as_array())
                    .map(|a| a.iter().map(|x| x.as_str().unwrap().to_string()).collect());
                assert_eq!(g.subs, exp_subs, "subs on: {text}");
            }
        }
    }

    #[test]
    fn missing_or_tampered_model_falls_back_cleanly() {
        let tmp = tempfile::tempdir().unwrap();
        assert!(OrgNet::load(tmp.path()).is_none());

        // Copy valid files, then corrupt config.json -> verify SHA-256 rejects it cleanly.
        let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("resources/ml");
        std::fs::create_dir_all(tmp.path().join("organize")).unwrap();
        for name in ["tokenizer.json", "libonnxruntime.dylib"] {
            std::fs::copy(src.join(name), tmp.path().join(name)).unwrap();
        }
        std::fs::copy(
            src.join("organize/organize.int8.onnx"),
            tmp.path().join("organize/organize.int8.onnx"),
        )
        .unwrap();
        std::fs::write(tmp.path().join("organize/config.json"), "{}").unwrap();
        assert!(OrgNet::load(tmp.path()).is_none());
    }

    #[test]
    fn spans_and_entities_are_utf16() {
        let out = organize(&request("😀 call Sal, 跑步", "2026-12-18", "en")).unwrap();
        let v = serde_json::to_value(&out).unwrap();
        assert_eq!(v["items"][0]["sourceSpan"], json!([0, 11]));
        assert_eq!(v["items"][0]["entities"][0]["text"], "Sal");
        assert_eq!(v["items"][1]["sourceSpan"], json!([13, 15]));
    }

    #[test]
    fn empty_and_too_long_input() {
        assert!(
            organize(&request("", "2026-12-18", "zh"))
                .unwrap()
                .items
                .is_empty()
        );
        assert!(
            organize(&request(" ，。 \n", "2026-12-18", "zh"))
                .unwrap()
                .items
                .is_empty()
        );
        let max = "跑".repeat(rules().max_len);
        assert!(organize(&request(&max, "2026-12-18", "zh")).is_ok());
        let err = organize(&request(&format!("{max}步"), "2026-12-18", "zh"))
            .err()
            .unwrap();
        assert!(err.contains("longer than"));
    }

    #[test]
    fn rejects_bad_today_and_lang() {
        for day in ["2026-02-30", "2026-1-01", "tomorrow", ""] {
            assert!(organize(&request("跑步", day, "zh")).is_err(), "{day}");
        }
        assert!(organize(&request("跑步", "2024-02-29", "en")).is_ok());
        assert!(organize(&request("跑步", "2026-12-18", "fr")).is_err());
    }

    #[test]
    fn classify_icons_uses_the_catalog() {
        let texts: Vec<String> = [
            "看牙医",
            "Call mom",
            "随便想想",
            "buy groceries",
            "",
            "email Sarah about the budget",
            "看《海街日记》",
            "去拔智齿",
        ]
        .iter()
        .map(|s| s.to_string())
        .collect();
        let picks = classify(&texts).unwrap();
        assert_eq!(
            picks.iter().map(|p| p.icon).collect::<Vec<_>>(),
            [
                "dentist", "call", "default", "grocery", "default", "mail", "movie", "dentist"
            ]
        );
        let ids: Vec<&str> = rules().icons.iter().map(|(id, _, _)| id.as_str()).collect();
        assert_eq!(ids.len(), 73);
        assert!(picks.iter().all(|p| ids.contains(&p.icon)));
        assert!(classify(&vec![String::new(); MAX_TEXTS + 1]).is_err());
    }

    #[test]
    fn python_rust_parity() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../ml/org/artifacts/parity.jsonl");
        if !path.exists() {
            return;
        }
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("resources/ml");
        let mut net = OrgNet::load(&dir).expect("organizer model loads for parity test");
        let content = std::fs::read_to_string(&path).unwrap();
        let mut seg_count = 0usize;
        let mut icon_count = 0usize;
        let mut span_argmax_diffs = 0usize;
        let mut role_argmax_diffs = 0usize;
        let mut icon_argmax_diffs = 0usize;
        let mut seg_semantic_diffs = 0usize;
        let mut seg_span_diffs = 0usize;
        let mut icon_out_diffs = 0usize;
        let mut icon_at_diffs = 0usize;
        let mut pause_diffs = 0usize;

        for (line_idx, line) in content.lines().enumerate() {
            if line.trim().is_empty() {
                continue;
            }
            let row: Value = serde_json::from_str(line).unwrap();
            let text = row["text"].as_str().unwrap();
            match row["kind"].as_str().unwrap() {
                "seg" => {
                    let mut tr = SegTrace::default();
                    let items = net.segment(text, Some(&mut tr)).unwrap();
                    assert_eq!(
                        json!(tr.ids),
                        row["ids"],
                        "seg token ids mismatch row {} ({text})",
                        line_idx + 1
                    );
                    if json!(tr.span_top) != row["span_top"] {
                        span_argmax_diffs += 1;
                    }
                    if json!(tr.role_top) != row["role_top"] {
                        role_argmax_diffs += 1;
                    }
                    let got_sem: Vec<Value> = items
                        .iter()
                        .map(|it| {
                            json!({
                                "bucket": it.bucket,
                                "text": it.text,
                                "subs": it.subs,
                                "timeExpr": it.time_expr,
                                "hold": it.hold,
                                "icon": it.icon,
                            })
                        })
                        .collect();
                    let exp_sem: Vec<Value> = row["items"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .map(|it| {
                            json!({
                                "bucket": it["bucket"],
                                "text": it["text"],
                                "subs": it["subs"],
                                "timeExpr": it["timeExpr"],
                                "hold": it["hold"],
                                "icon": it["icon"],
                            })
                        })
                        .collect();
                    if got_sem != exp_sem {
                        seg_semantic_diffs += 1;
                        println!(
                            "seg semantic diff row {} ({text})
  rust={:?}
  py  ={:?}",
                            line_idx + 1,
                            got_sem,
                            exp_sem
                        );
                    }
                    let got_spans: Vec<Value> =
                        items.iter().map(|it| json!(it.source_span)).collect();
                    let exp_spans: Vec<Value> = row["items"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .map(|it| it["sourceSpan"].clone())
                        .collect();
                    if got_spans != exp_spans {
                        seg_span_diffs += 1;
                    }
                    seg_count += 1;
                }
                "icon" => {
                    let mut tr = IconTrace::default();
                    let IconPick { icon, at, stops } = net.pick(text, Some(&mut tr)).unwrap();
                    if json!(stops) != row["stops"] {
                        pause_diffs += 1;
                        println!(
                            "pause diff row {} ({text}): rust={stops:?} py={}",
                            line_idx + 1,
                            row["stops"]
                        );
                    }
                    assert_eq!(
                        json!(tr.ids),
                        row["ids"],
                        "icon token ids mismatch row {} ({text})",
                        line_idx + 1
                    );
                    if json!(tr.top) != row["top"] {
                        icon_argmax_diffs += 1;
                    }
                    if json!([icon, at]) != json!([row["icon"], row["at"]]) {
                        if json!(icon) == row["icon"] {
                            icon_at_diffs += 1;
                        } else {
                            icon_out_diffs += 1;
                        }
                        println!(
                            "icon diff row {} ({text}): rust={icon}@{at} py={}@{}",
                            line_idx + 1,
                            row["icon"],
                            row["at"]
                        );
                    }
                    icon_count += 1;
                }
                other => panic!("unknown parity kind: {other}"),
            }
        }
        println!(
            "organize parity: seg={seg_count} (semantic_diffs={seg_semantic_diffs}, span_diffs={seg_span_diffs}, span_argmax_diffs={span_argmax_diffs}, role_argmax_diffs={role_argmax_diffs}) | icon={icon_count} (out_diffs={icon_out_diffs}, at_diffs={icon_at_diffs}, argmax_diffs={icon_argmax_diffs}, pause_diffs={pause_diffs})"
        );
        assert!(seg_count >= 80 && icon_count >= 180);
        // Zero tokenizer mismatches asserted above; semantic outputs & icons match 100% (<=2% tolerance for ORT 1.23.2 vs 1.32.0 tie tokens on punctuation).
        assert_eq!(
            seg_semantic_diffs, 0,
            "seg_semantic_diffs={seg_semantic_diffs}/{seg_count}"
        );
        assert!(
            seg_span_diffs * 25 <= seg_count,
            "seg_span_diffs={seg_span_diffs}/{seg_count}"
        );
        assert_eq!(
            icon_out_diffs, 0,
            "icon_out_diffs={icon_out_diffs}/{icon_count}"
        );
        // Two equally natural places can tie, and the two ORT versions break the tie differently.
        assert!(
            icon_at_diffs * 50 <= icon_count,
            "icon_at_diffs={icon_at_diffs}/{icon_count}"
        );
        assert!(
            pause_diffs * 50 <= icon_count,
            "pause_diffs={pause_diffs}/{icon_count}"
        );
    }

    #[test]
    fn pauses_stand_only_where_a_reader_needs_them() {
        let read = |text: &str, say: &[(&str, usize)]| {
            let offsets: Vec<_> = text
                .char_indices()
                .filter(|(_, c)| !c.is_whitespace())
                .map(|(i, c)| (i, i + c.len_utf8()))
                .collect();
            let logits: Vec<f32> = offsets
                .iter()
                .flat_map(|&(a, _)| {
                    let k = say
                        .iter()
                        .find(|(w, _)| text[a..].starts_with(w))
                        .map_or(0, |x| x.1);
                    std::array::from_fn::<f32, 4, _>(|i| if i == k { 9.0 } else { 0.0 })
                })
                .collect();
            decode_pauses(text, &offsets, &logits, 0.6, 0.95)
                .into_iter()
                .map(|s| format!("{}{}", s.at, s.mark))
                .collect::<Vec<_>>()
        };
        assert_eq!(read("订机票 酒店", &[("酒店", 2)]), ["4、"]);
        assert_eq!(read("😀 跑步 吃饭", &[("吃", 1)]), ["6，"]);
        assert_eq!(read("fix it test it", &[("test", 1)]), ["7, "]);
        assert_eq!(read("看看 模型", &[]), ["3"]);
        // a percent sign and a closed title end a word like any other
        assert_eq!(read("灰度 10% 没问题", &[("没", 1)]), ["7，"]);
        assert_eq!(read("读完《海街》 写两句", &[("写", 1)]), ["7，"]);
        // nothing opens a line, a title or a bracket, doubles a mark, or splits a word or a number
        assert!(read("看《海街 日记》", &[("看", 1), ("日", 1)]).is_empty());
        assert!(read("寄快递，分两批", &[("分两", 1), ("，", 1)]).is_empty());
        assert!(read("Q3 v2", &[("3", 1), ("2", 1)]).is_empty());
    }

    #[test]
    #[ignore = "release performance only"]
    fn bench_organize_native() {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("resources/ml");
        let t0 = Instant::now();
        let mut net = OrgNet::load(&dir).expect("organizer model loads");
        let _ = net.segment("明天下午三点看牙医，顺便买菜", None).unwrap();
        let cold = t0.elapsed();

        let cases_file: Value =
            serde_json::from_str(include_str!("../../../src/core/organize.cases.json")).unwrap();
        let texts: Vec<String> = cases_file["cases"]
            .as_array()
            .unwrap()
            .iter()
            .map(|c| c["text"].as_str().unwrap().to_string())
            .filter(|s| !s.trim().is_empty())
            .collect();

        let mut durs = Vec::with_capacity(texts.len() * 4);
        for _ in 0..4 {
            for t in &texts {
                let s = Instant::now();
                std::hint::black_box(net.segment(t, None).unwrap());
                durs.push(s.elapsed());
            }
        }
        durs.sort();
        let p50 = durs[durs.len() / 2];
        let p95 = durs[durs.len() * 95 / 100];
        let rss = std::process::Command::new("ps")
            .args(["-o", "rss=", "-p", &std::process::id().to_string()])
            .output()
            .unwrap();
        println!(
            "organize native: cold={cold:?} n={} p50={p50:?} p95={p95:?} rssKiB={}",
            durs.len(),
            String::from_utf8_lossy(&rss.stdout).trim()
        );
    }
}
