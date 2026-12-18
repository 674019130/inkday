use super::{Registry, Span, lex::Lex};
use regex::Regex;
use std::sync::LazyLock;
macro_rules! re {
    ($p:literal) => {{
        static RE: LazyLock<Regex> = LazyLock::new(|| Regex::new($p).unwrap());
        &*RE
    }};
}
struct Line<'a> {
    t: &'a str,
    chars: Vec<char>,
    offsets: Vec<usize>,
    marked: Vec<(usize, usize)>,
}
fn ascii(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '_'
}
fn han(c: char) -> bool {
    ('一'..='鿿').contains(&c)
}
impl<'a> Line<'a> {
    fn new(t: &'a str) -> Self {
        let mut s = Self {
            t,
            chars: t.chars().collect(),
            offsets: t.char_indices().map(|(i, _)| i).chain([t.len()]).collect(),
            marked: vec![],
        };
        s.marked = re!(r"《[^《》]+》")
            .find_iter(t)
            .map(|m| s.pos(m))
            .collect();
        s
    }
    fn sub(&self, l: usize, r: usize) -> &'a str {
        &self.t[self.offsets[l]..self.offsets[r]]
    }
    fn left(&self, l: usize) -> &'a str {
        &self.t[..self.offsets[l]]
    }
    fn right(&self, r: usize) -> &'a str {
        &self.t[self.offsets[r]..]
    }
    fn pos(&self, m: regex::Match) -> (usize, usize) {
        (
            self.offsets.binary_search(&m.start()).unwrap(),
            self.offsets.binary_search(&m.end()).unwrap(),
        )
    }
    fn boundary(&self, l: usize, r: usize) -> bool {
        !(l > 0 && ascii(self.chars[l - 1]) || self.chars.get(r).is_some_and(|&c| ascii(c)))
    }
    fn marked(&self, l: usize, r: usize) -> bool {
        self.marked.iter().any(|&(a, b)| l < b && r > a)
    }
    fn put(&self, out: &mut Vec<Span>, v: Span) {
        if self.marked(v.l, v.r)
            || out
                .iter()
                .any(|o| o.src == "user_override" && o.overlaps(v.l, v.r))
        {
            return;
        }
        out.retain(|o| !o.overlaps(v.l, v.r));
        out.push(v);
    }
}
fn regular(l: usize, r: usize, k: &str, s: &'static str) -> Span {
    Span::new(l, r, k, s, None)
}
impl Lex {
    fn person(&self, s: &Line, v: &Span) -> bool {
        let (l, r) = (v.l, v.r);
        let n = s.sub(l, r);
        if self.re["kin"].find(n).is_some_and(|m| m.as_str() == n) {
            return true;
        }
        let evidence =
            self.re["contact"].is_match(s.left(l)) || self.re["social"].is_match(s.right(r));
        if n.is_ascii() {
            return re!(r"^[A-Za-z]{2,}(?:[ -][A-Za-z]+)?$").is_match(n)
                && (self
                    .given
                    .contains(&n.split_whitespace().next().unwrap().to_lowercase())
                    || (evidence && self.role.predict(s.left(l), s.right(r))[0] > 0.7));
        }
        if !(2..=4).contains(&(r - l)) || !n.chars().all(han) || self.re["nonperson"].is_match(n) {
            return false;
        }
        let c = s.chars[l];
        let surname_context = re!(
            "问|接|唱|听|看|给|和|找|聊|请|跟|提醒|的|回|约|帮|催|等|让|吃饭|转发|签|邀请|演唱会|同事|见"
        );
        "老小阿".contains(c)
            || c == s.chars[l + 1]
            || evidence
            || (self.surnames.contains(c) && r - l <= 3 && surname_context.is_match(s.t))
    }
    fn schedule(&self, s: &Line, out: &mut Vec<Span>, raw: &[Span]) {
        for m in self.re["time"].find_iter(s.t) {
            let (l, r) = s.pos(m);
            let n = m.as_str();
            if r - l <= 1
                || n == "上午好"
                || re!("(?:复盘|整理|回顾|总结)$").is_match(s.left(l))
                || n.ends_with('点') && re!("^(水|钟方向|零|几|二|五|餐)").is_match(s.right(r))
                || l > 0
                    && s.chars[l - 1].is_ascii_digit()
                    && re!(r"^(?:[0-9一二三四五六七八九十两]+\s*[点:：])").is_match(n)
            {
                continue;
            }
            s.put(out, regular(l, r, "time", "calendar"));
        }
        for m in self.re["activity"].find_iter(s.t) {
            let (l, r) = s.pos(m);
            if self.re["suffix"].is_match(s.right(r))
                || self.re["life"].is_match(m.as_str()) && self.re["noun"].is_match(s.right(r))
            {
                continue;
            }
            s.put(out, regular(l, r, "activity", "activity"));
        }
        for v in raw {
            let model_activity = re!(
                "^(?:[一-鿿]{1,4}(?:课|办理|复诊|培训|聚餐)|复查|聚会|练口语|办证|办手续|练习|踢球|跳舞|骑行|打篮球|修车|换证|复检)$"
            );
            if v.k == "activity"
                && model_activity.is_match(s.sub(v.l, v.r))
                && !out.iter().any(|o| o.overlaps(v.l, v.r))
            {
                out.push(v.clone())
            }
        }
    }
    fn people(&self, s: &Line, out: &mut Vec<Span>) {
        out.retain(|v| {
            v.k != "person"
                || self.person(s, v)
                    && !self.tools.iter().any(|key| {
                        !key.is_ascii()
                            && key.chars().count() > v.r - v.l
                            && s.right(v.l).starts_with(key)
                    })
        });
        for m in self.re["kin"].find_iter(s.t) {
            let (l, r) = s.pos(m);
            if m.as_str().ends_with('工') && s.right(r).starts_with(['作', '商', '业', '资', '程'])
                || l > 0
                    && "大小老阿".contains(s.chars[l - 1])
                    && r - l == 2
                    && !self.family.contains(m.as_str())
            {
                continue;
            }
            s.put(out, regular(l, r, "person", "kin"));
        }
        // A reporting verb provides evidence for unregistered romanized names.
        for m in re!(r"(?i)(?:zhou|zhang|zheng|zhao|wang|huang|chen|yang|liu|li|xu|wu|sun|hu|lin|he|gao|luo|ma|guo|feng|zhu|xie|tang|song|deng|han|cao|peng|xiao|dong|shen|yuan|jiang|qin|cai|du|ye|wei|su|lu) ?(?:(?:zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?(?:ang|eng|ong|ing|ian|iao|uan|iang|uang|iong|ai|ei|ao|ou|an|en|in|un|ua|uo|ia|ie|iu|ui|ue|[aeiouv])){1,2}")
            .find_iter(s.t)
        {
            let (l, r) = s.pos(m);
            if s.boundary(l, r)
                && !self.blocked(m.as_str())
                && re!(r"^\s*(?:提出|反馈|建议|提到|指出)").is_match(s.right(r))
            {
                s.put(out, regular(l, r, "person", "pinyin"));
            }
        }
        let latin = re!("[A-Za-z][A-Za-z0-9]*")
            .find_iter(s.t)
            .map(|m| s.pos(m))
            .filter(|&(l, r)| s.boundary(l, r))
            .collect::<Vec<_>>();
        for &(l, r) in &latin {
            let n = s.sub(l, r);
            if r - l < 2
                || self.blocked(n)
                || !self.given.contains(&n.to_lowercase())
                || !n.chars().any(|c| c.is_ascii_lowercase())
                || out
                    .iter()
                    .any(|v| v.overlaps(l, r) && matches!(v.k.as_str(), "person" | "organization"))
            {
                continue;
            }
            if self.re["contact"].is_match(s.left(l))
                || self.re["social"].is_match(s.right(r))
                || s.right(r).trim_start().starts_with('的')
            {
                s.put(out, regular(l, r, "person", "given"))
            }
        }
        for c in re!("(?:跟|和|问|叫|陪|接|找|给|看望|提醒|通知|让|带|联系|请)([老小阿][一-鿿])")
            .captures_iter(s.t)
        {
            let (l, r) = s.pos(c.get(1).unwrap());
            if re!(r"^(?:\s|$|[，。、去来帮约吃开交送聊在发说到取玩带见看一参拿])")
                .is_match(s.right(r))
                && !self.re["nonperson"].is_match(&c[1])
                && !self.blocked(&c[1])
            {
                s.put(out, regular(l, r, "person", "address"))
            }
        }
        let full_name = re!(
            "([A-Z][a-z]+) (Chan|Chang|Chen|Li|Lee|Lau|Leung|Ng|Wang|Wong|Wu|Yang|Zhou|Zhang|Liu|Lam|Cheng|Tan|Tsang|Cheung|Yip|Ma|Lin|Huang|Ho|Tse|Lo|Chow)"
        );
        for c in full_name.captures_iter(s.t) {
            let (l, r) = s.pos(c.get(0).unwrap());
            if !s.left(l).ends_with(|c: char| c.is_ascii_alphabetic())
                && !s.right(r).starts_with(|c: char| c.is_ascii_alphabetic())
                && self.given.contains(&c[1].to_lowercase())
            {
                s.put(out, regular(l, r, "person", "full"))
            }
        }
        for i in 2..s.chars.len() {
            if "接找问约陪帮喊叫".contains(s.chars[i - 2])
                && s.chars[i - 1] == s.chars[i]
                && han(s.chars[i])
                && re!("^(下班|放学|回家|$|去|到|吃饭)").is_match(s.right(i + 1))
                && !self.re["nonperson"].is_match(s.sub(i - 1, i + 1))
            {
                s.put(out, regular(i - 1, i + 1, "person", "address"))
            }
        }
        let tech = self.re["tech"].is_match(s.t);
        for (l, r) in latin {
            if r - l < 3 {
                continue;
            }
            let n = s.sub(l, r);
            let [p, project, _] = self.role.predict(s.left(l), s.right(r));
            let contact = self.re["contact"].is_match(s.left(l));
            if project > 0.95 && tech && !contact {
                out.retain(|v| v.src != "given" || !v.overlaps(l, r))
            }
            if p > 0.95
                && !tech
                && !self.blocked(n)
                && re!("^[A-Z][a-z0-9]*$").is_match(n)
                && (contact || self.re["social"].is_match(s.right(r)))
                && !out.iter().any(|v| v.overlaps(l, r))
            {
                s.put(out, Span::new(l, r, "person", "role", Some(p as f32)))
            }
        }
    }
    fn orgs(&self, s: &Line, out: &mut Vec<Span>, raw: &[Span]) {
        out.retain(|v| v.k != "organization");
        let mut hits: Vec<_> = self.re["institution"]
            .find_iter(s.t)
            .map(|m| s.pos(m))
            .filter(|&(l, r)| s.boundary(l, r))
            .collect();
        let short_org = re!(
            "^(中大|中行|交行|中银|建行|农行|工行|国泰|恒生|东亚|平安|浸大|港大|友邦|花旗|科大|中电|保诚|理大|城大|汇丰|渣打|清华|北大|复旦|招行|港铁)$"
        );
        let mut end = 0;
        for (l, &c) in s.chars.iter().enumerate() {
            if l < end || !han(c) {
                continue;
            }
            for r in (l + 2..=s.chars.len().min(l + 24)).rev() {
                let n = s.sub(l, r);
                if (self.aliases.contains(n) || self.org.contains(n))
                    && !(short_org.is_match(n) && s.right(r).starts_with(['学', '会', '电', '区']))
                {
                    end = r;
                    hits.push((l, r));
                    break;
                }
            }
        }
        let brand = re!(
            "^(apple|苹果|微信|腾讯|支付宝|京东|美团|小米|百度|华为|amazon|google|microsoft|货拉拉)$"
        );
        let context = self.re["org_context"].is_match(s.t);
        for (l, r) in hits {
            let n = s.sub(l, r);
            let key = n.to_lowercase();
            if !context
                && (if self.cloud.contains(&key) {
                    !self.re["cloud_context"].is_match(s.t)
                } else {
                    self.tools.contains(&key) || brand.is_match(&key)
                })
            {
                continue;
            }
            if re!("(乘|乘坐|搭|坐|搭乘|坐上|转乘)$").is_match(s.left(l))
                || re!("^(App|app|插件|软件|客户端|发布会)").is_match(s.right(r).trim_start())
                || matches!(n, "苹果" | "小米") && !re!("^(客服|公司|售后)").is_match(s.right(r))
            {
                continue;
            }
            s.put(out, regular(l, r, "organization", "institution"))
        }
        for v in raw {
            let n = s.sub(v.l, v.r);
            let model_org =
                re!("^[一-鿿]{2,10}(航空|大学|医院|银行|保险|公司|集团|学院|事务处|管理局)$");
            let leading_verb = re!(
                "^(去|向|跟|问|给|到|找|和|查|帮|约|联系|确定|确认|预约|跟进|处理|咨询|打给|看下|申请|今天|明天|办理|提醒|等|取|发|回|叫|催|接|让|陪|通知|写|买)"
            );
            if v.k == "organization"
                && model_org.is_match(n)
                && !leading_verb.is_match(n)
                && !out.iter().any(|o| o.overlaps(v.l, v.r))
            {
                out.push(v.clone())
            }
        }
    }
    fn pairs(&self, s: &Line, out: &mut Vec<Span>) {
        let mut prior = out.clone();
        prior.sort_by_key(|v| v.l);
        for mut v in prior.into_iter().filter(|v| v.k == "person") {
            while let Some(c) = self.re["pair"].captures_at(s.t, s.offsets[v.r]) {
                if c.get(0).unwrap().start() != s.offsets[v.r] {
                    break;
                }
                let (l, mut r) = s.pos(c.get(1).unwrap());
                let n = &c[1];
                if n.is_ascii() {
                    if !self.given.contains(&n.to_lowercase())
                        || s.chars.get(r).is_some_and(|&x| ascii(x))
                    {
                        break;
                    }
                } else {
                    if !(self.surnames.contains(s.chars[l]) || "老小阿".contains(s.chars[l]))
                        || self.re["nonperson"].is_match(n)
                    {
                        break;
                    }
                    if r - l == 3 && "和与去来在对说吃要".contains(s.chars[r - 1]) {
                        r -= 1
                    }
                }
                if self.blocked(s.sub(l, r))
                    || s.marked(l, r)
                    || out.iter().any(|o| o.overlaps(l, r) && o.k != "person")
                {
                    break;
                }
                v = Span::new(l, r, "person", "pair", Some(v.score.unwrap_or(1.) * 0.9));
                s.put(out, v.clone());
            }
        }
    }
    pub fn decide(&self, t: &str, mut raw: Vec<Span>, reg: &Registry) -> Vec<Span> {
        let s = Line::new(t);
        raw.retain(|v| !s.marked(v.l, v.r));
        let mut out: Vec<_> = raw
            .iter()
            .filter(|v| v.k == "organization" || v.k == "person" && !self.blocked(s.sub(v.l, v.r)))
            .cloned()
            .collect();
        self.schedule(&s, &mut out, &raw);
        self.people(&s, &mut out);
        self.orgs(&s, &mut out, &raw);
        let mut entries = vec![];
        for (kind, items) in [("person", &reg.people), ("project", &reg.projects)] {
            for item in items {
                for n in std::iter::once(&item.name).chain(&item.aliases) {
                    let n = n.trim();
                    if !n.is_empty() {
                        entries.push((n, kind, n.chars().count()))
                    }
                }
            }
        }
        entries.sort_by_key(|e| std::cmp::Reverse(e.2));
        for (n, k, size) in entries {
            for l in 0..=s.chars.len().saturating_sub(size) {
                let r = l + size;
                if r <= s.chars.len()
                    && (!n.is_ascii() || s.boundary(l, r))
                    && s.sub(l, r).to_lowercase() == n.to_lowercase()
                {
                    s.put(&mut out, regular(l, r, k, "user_override"))
                }
            }
        }
        self.pairs(&s, &mut out);
        out.retain(|v| {
            !reg.ignored
                .iter()
                .any(|n| n.to_lowercase() == s.sub(v.l, v.r).to_lowercase())
        });
        out.sort_by_key(|v| v.l);
        out
    }
}
