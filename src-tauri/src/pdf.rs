//! Mends the words in a PDF made by macOS. PingFang and Songti draw a radical and the character it is with one glyph, and
//! Quartz notes the radical down: 雨 is saved as U+2FAC, which looks right but cannot be searched for and pastes as the
//! wrong character. Only the tables that say which character a glyph stands for are replaced, in an update added to the
//! end of the file.

use flate2::{Compression, read::ZlibDecoder, write::ZlibEncoder};
use regex::bytes::{Captures, Regex};
use std::{collections::HashSet, io::Read, io::Write};

/// U+2F00 to U+2FD5 in order.
const KANGXI: &str = "一丨丶丿乙亅二亠人儿入八冂冖冫几凵刀力勹匕匚匸十卜卩厂厶又口囗土士夂夊夕大女子宀寸小尢尸屮山巛工己巾干幺广廴廾弋弓彐彡彳心戈戶手支攴文斗斤方无日曰月木欠止歹殳毋比毛氏气水火爪父爻爿片牙牛犬玄玉瓜瓦甘生用田疋疒癶白皮皿目矛矢石示禸禾穴立竹米糸缶网羊羽老而耒耳聿肉臣自至臼舌舛舟艮色艸虍虫血行衣襾見角言谷豆豕豸貝赤走足身車辛辰辵邑酉釆里金長門阜隶隹雨靑非面革韋韭音頁風飛食首香馬骨高髟鬥鬯鬲鬼魚鳥鹵鹿麥麻黃黍黑黹黽鼎鼓鼠鼻齊齒龍龜龠";
/// The rest that share a glyph, each before the character it is.
const PAIRS: &str = "⺃乚⺎兀⺏尣⺐尢⺒巳⺓幺⺔彑⺕彐⺙攵⺛旡⺞歺⺟母⺠民⺢氺⺤爫⺦丬⺨犭⺫罒⺯糹⺱罓⺲罒⺹耂⺺肀⺾艹⻁虎⻃覀⻄西⻅见⻆角⻉贝⻋车⻌辶⻑長⻒镸⻓长⻔门⻖阝⻘青⻙韦⻚页⻛风⻜飞⻝食⻟飠⻢马⻣骨⻤鬼⻥鱼⻦鸟⻧卤⻨麦⻩黄⻪黾⻫斉⻬齐⻭歯⻮齿⻰龙⻱龜⻲亀⻳龟";

fn plain(unit: u16, songti: bool) -> u16 {
    match unit {
        // Songti draws this one with the glyph of 口
        0x2f1c if songti => '口' as u16,
        0x2f00..=0x2fd5 => KANGXI
            .chars()
            .nth(usize::from(unit - 0x2f00))
            .map_or(unit, |c| c as u16),
        0x2e80..=0x2ef3 => {
            let mut all = PAIRS.chars();
            while let (Some(radical), Some(c)) = (all.next(), all.next()) {
                if radical as u16 == unit {
                    return c as u16;
                }
            }
            unit
        }
        _ => unit,
    }
}

/// The table with every radical written as its character, or `None` when it has none.
fn mend(table: &str, songti: bool) -> Option<String> {
    let start = table.find("beginbf")?;
    let start = table[..start].trim_end().rfind('\n')? + 1;
    let end = table.rfind("endbfrange").map(|i| i + 10);
    let end = end.max(table.rfind("endbfchar").map(|i| i + 9))?;
    let hex = |s: &str| u32::from_str_radix(s, 16).ok();
    let (mut rows, mut changed) = (Vec::new(), false);
    for line in table[start..end].lines() {
        // a character outside the first plane is written with a space in the middle: <d835 dc4e>
        let cells: Vec<String> = line
            .split('<')
            .skip(1)
            .filter_map(|c| Some(c.split_once('>')?.0.replace(' ', "")))
            .collect();
        let (from, to, chars) = match &cells[..] {
            [] => continue,
            [code, chars] => (code, code, chars),
            [from, to, chars] => (from, to, chars),
            _ => return None,
        };
        let units: Vec<u32> = (0..chars.len())
            .step_by(4)
            .map(|i| chars.get(i..i + 4).and_then(hex))
            .collect::<Option<_>>()?;
        let (a, b) = (hex(from)?, hex(to)?);
        let fixed = |step: u32| -> Vec<u16> {
            let last = units.len() - 1;
            units
                .iter()
                .enumerate()
                .map(|(i, u)| plain((u + if i == last { step } else { 0 }) as u16, songti))
                .collect()
        };
        if units.is_empty() || b < a || b - a > 0xffff {
            return None;
        }
        let same = |step: u32| {
            let now = fixed(step);
            now.iter()
                .zip(&units)
                .enumerate()
                .all(|(i, (n, u))| u32::from(*n) == u + if i == units.len() - 1 { step } else { 0 })
        };
        if (0..=b - a).all(same) {
            rows.push(format!("<{from}><{to}><{chars}>"));
            continue;
        }
        changed = true;
        for step in 0..=b - a {
            let code = format!("{:0w$x}", a + step, w = from.len());
            let to: String = fixed(step).iter().map(|u| format!("{u:04x}")).collect();
            rows.push(format!("<{code}><{code}><{to}>"));
        }
    }
    let body: Vec<String> = rows
        .chunks(100)
        .map(|c| format!("{} beginbfrange\n{}\nendbfrange", c.len(), c.join("\n")))
        .collect();
    changed.then(|| format!("{}{}{}", &table[..start], body.join("\n"), &table[end..]))
}

/// The same file with its text searchable. A file built any other way than expected comes back as it was.
pub fn readable(pdf: Vec<u8>) -> Vec<u8> {
    match update(&pdf) {
        Some(more) => [pdf, more].concat(),
        None => pdf,
    }
}

fn update(pdf: &[u8]) -> Option<Vec<u8>> {
    let re = |s: &str| Regex::new(s).unwrap();
    let number = |c: &Captures, i: usize| std::str::from_utf8(&c[i]).ok()?.parse::<usize>().ok();
    let songti: HashSet<usize> =
        re(r"(?s-u)/BaseFont\s*/\S*Songti\S*.{0,8000}?/ToUnicode\s+(\d+)\s+0\s+R")
            .captures_iter(pdf)
            .filter_map(|c| number(&c, 1))
            .collect();
    let tail = re(r"(?s-u)trailer\s*<<(.*?)>>\s*startxref\s+(\d+)\s+%%EOF\s*$").captures(pdf)?;
    if tail[1].windows(5).any(|w| w == b"/Prev") {
        return None;
    }

    let mut out = b"\n".to_vec();
    let mut index = String::from("xref\n");
    let mut found = 0;
    for c in
        re(r"(?-u)(\d+) 0 obj\s*<<\s*/Length (\d+)\s*/Filter\s*/FlateDecode\s*>>\s*stream\r?\n")
            .captures_iter(pdf)
    {
        let (Some(id), Some(len)) = (number(&c, 1), number(&c, 2)) else {
            continue;
        };
        let at = c.get(0)?.end();
        // these tables are small; pictures and pages are not worth unpacking to find that out
        let mut text = String::new();
        let Some(packed) = pdf.get(at..at + len).filter(|_| len < 65_536) else {
            continue;
        };
        if ZlibDecoder::new(packed).read_to_string(&mut text).is_err()
            || !text.contains("begincmap")
        {
            continue;
        }
        let Some(fixed) = mend(&text, songti.contains(&id)) else {
            continue;
        };
        let mut z = ZlibEncoder::new(Vec::new(), Compression::default());
        z.write_all(fixed.as_bytes()).ok()?;
        let z = z.finish().ok()?;
        index += &format!("{id} 1\n{:010} 00000 n \n", pdf.len() + out.len());
        out.extend(
            format!(
                "{id} 0 obj\n<< /Length {} /Filter /FlateDecode >>\nstream\n",
                z.len()
            )
            .into_bytes(),
        );
        out.extend(z);
        out.extend(b"\nendstream\nendobj\n");
        found += 1;
    }
    if found == 0 {
        return None;
    }
    let at = pdf.len() + out.len();
    out.extend(index.into_bytes());
    out.extend(b"trailer\n<<");
    out.extend(&tail[1]);
    out.extend(
        format!(
            "/Prev {} >>\nstartxref\n{at}\n%%EOF\n",
            std::str::from_utf8(&tail[2]).ok()?
        )
        .into_bytes(),
    );
    Some(out)
}

#[test]
fn radicals_become_characters() {
    assert_eq!(KANGXI.chars().count(), 214);
    let head = "/CMapType 2 def\n1 begincodespacerange\n<00><FF>\nendcodespacerange\n";
    let foot = "\nendcmap\n";
    let table = |rows: &str| format!("{head}{rows}{foot}");
    assert_eq!(
        mend(
            &table("3 beginbfrange\n<21><21><7b2c>\n<22><22><2eda>\n<23><24><2f00>\nendbfrange"),
            false
        ),
        Some(table(
            "4 beginbfrange\n<21><21><7b2c>\n<22><22><9875>\n<23><23><4e00>\n<24><24><4e28>\nendbfrange"
        ))
    );
    assert_eq!(
        mend(&table("1 beginbfchar\n<0021> <2f1c>\nendbfchar"), true),
        Some(table("1 beginbfrange\n<0021><0021><53e3>\nendbfrange"))
    );
    assert_eq!(
        mend(
            &table("2 beginbfchar\n<21><d835 dc4e>\n<22><2fac>\nendbfchar"),
            false
        ),
        Some(table(
            "2 beginbfrange\n<21><21><d835dc4e>\n<22><22><96e8>\nendbfrange"
        ))
    );
    assert_eq!(
        mend(&table("1 beginbfrange\n<21><25><0041>\nendbfrange"), false),
        None
    );
    assert_eq!(readable(b"not a pdf".to_vec()), b"not a pdf");
}
