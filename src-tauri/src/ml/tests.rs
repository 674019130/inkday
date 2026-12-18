use super::*;
use std::time::Instant;
fn dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("resources/ml")
}
fn registry() -> Registry {
    serde_json::from_str(r#"{"people":[{"name":"Sophia","aliases":["小菲"]}],"projects":[{"name":"Zen","aliases":["北极星"]}],"ignored":[]}"#).unwrap()
}
#[test]
fn rules_without_model() {
    let tmp = tempfile::tempdir().unwrap();
    for n in [
        "tools.txt",
        "negative.txt",
        "institutions.txt",
        "given.txt",
        "org.txt",
        "rules.json",
        "role.json",
    ] {
        std::fs::copy(dir().join(n), tmp.path().join(n)).unwrap();
    }
    let mut e = Engine::load(tmp.path(), verify(tmp.path()));
    assert_eq!(e.state(), 3);
    let mut reg = registry();
    for t in ["", "  ", "- 会议：", "1. Sophia:  "] {
        assert!(e.line(t, &reg, None).is_empty())
    }
    for t in [
        "🔖 和 Sophia 对 Zen 的进度",
        "- [ ] 和 Sophia 对 Zen 的进度",
        "1. 和小菲对北极星的进度",
    ] {
        let result = e.line(t, &reg, None);
        let units = t.encode_utf16().collect::<Vec<_>>();
        assert_eq!(result.len(), 2);
        for v in &result {
            assert_eq!(
                v.text,
                String::from_utf16(&units[v.start as usize..v.end as usize]).unwrap()
            );
            assert_eq!(v.decision, "auto");
            assert_eq!(v.source, "user_override")
        }
        assert_eq!(result[0].label, "person");
        assert_eq!(result[1].label, "project");
    }
    assert!(
        e.line("联系中國銀行", &reg, None)
            .iter()
            .any(|v| v.label == "organization" && v.text == "中國銀行")
    );
    let pair = e.line("1. 小菲、Leo", &reg, None);
    assert_eq!(pair.len(), 2);
    assert_eq!(pair[1].score, Some(0.9));
    let visit = e.line("皮肤科复诊", &reg, None);
    assert_eq!(visit.len(), 1);
    assert_eq!(visit[0].text, "皮肤科复诊");
    assert!(e.line("《Sophia》", &reg, None).is_empty());
    assert!(e.line("Zenith", &reg, None).is_empty());
    reg.ignored = vec!["sophia".into(), "Zen".into(), "明天".into()];
    assert!(e.line("明天和 Sophia 对 Zen", &reg, None).is_empty());
    assert!(
        e.line("Zen 的项目", &Registry::default(), None)
            .iter()
            .all(|v| v.label != "project")
    );
}
#[test]
fn smoke() {
    let path = dir();
    let mut e = Engine::load(&path, verify(&path));
    assert_eq!(e.state(), 2);
    check_pinyin_feedback(&mut e);
    let r = e.line("明天下午三点和 Sophia 开会", &Registry::default(), None);
    for (n, k) in [("Sophia", "person"), ("明天下午三点", "time")] {
        assert!(
            r.iter()
                .any(|v| v.text == n && v.label == k && v.decision == "ask")
        )
    }
}
#[test]
#[ignore = "requires local v6 parity export"]
fn parity() {
    let mut e = Engine::load(&dir(), verify(&dir()));
    assert_eq!(e.state(), 2);
    for mode in ["full", "rules"] {
        if mode == "rules" {
            e.net = None
        }
        let mut bad = 0;
        let mut n = 0;
        let mut token_errors = 0;
        let mut tops = [0; 3];
        let mut max_delta = [0.0_f64; 3];
        let path = dir().join(format!("../../../ml/v6/build/{mode}.jsonl"));
        for (i, line) in std::fs::read_to_string(path).unwrap().lines().enumerate() {
            let d: serde_json::Value = serde_json::from_str(line).unwrap();
            let t = d["line"].as_str().unwrap();
            let mut trace = net::Trace::default();
            let rows = e.line(t, &Registry::default(), Some(&mut trace));
            let offset = |pos: u32| char::decode_utf16(t.encode_utf16().take(pos as usize)).count();
            let actual = serde_json::json!(
                rows.iter()
                    .map(|v| (offset(v.start), offset(v.end), &v.label))
                    .collect::<Vec<_>>()
            );
            if actual != d["spans"] {
                bad += 1;
                println!("{mode} mismatch row {}", i + 1)
            }
            if mode == "full" && !trace.ids.is_empty() {
                token_errors += usize::from(serde_json::json!(trace.ids) != d["ids"]);
                for h in 0..3 {
                    let expected = &d["logits"][h];
                    if serde_json::json!(trace.top[h]) != expected["top"] {
                        tops[h] += 1;
                        println!("head {h} argmax row {}", i + 1);
                    }
                    max_delta[h] = max_delta[h]
                        .max((expected["total"].as_f64().unwrap() - trace.totals[h]).abs());
                }
            }
            n += 1;
        }
        println!(
            "{mode}: {bad}/{n} differences, ids={token_errors} argmax={tops:?} max_abs_sum={max_delta:?}"
        );
        assert_eq!(token_errors, 0);
        assert!(n >= 2155 && bad * 100 <= n);
    }
}
#[test]
#[ignore = "release performance only"]
fn bench_native() {
    let start = Instant::now();
    let mut e = Engine::load(&dir(), verify(&dir()));
    let reg = Registry::default();
    let run = |e: &mut Engine, t: &str| {
        std::hint::black_box(e.line(t, &reg, None));
    };
    run(&mut e, "明天下午三点和 Sophia 开会");
    assert_eq!(e.state(), 2);
    let cold = start.elapsed();
    let corpus = std::fs::read_to_string(dir().join("../../../ml/v6/build/full.jsonl"))
        .unwrap()
        .lines()
        .map(|v| {
            serde_json::from_str::<serde_json::Value>(v).unwrap()["line"]
                .as_str()
                .unwrap()
                .to_owned()
        })
        .collect::<Vec<_>>();
    let mut durations = vec![];
    for t in &corpus {
        let start = Instant::now();
        run(&mut e, t);
        durations.push(start.elapsed());
    }
    durations.sort();
    let start = Instant::now();
    for t in &corpus[..200] {
        run(&mut e, t)
    }
    let batch = start.elapsed();
    let rss = std::process::Command::new("ps")
        .args(["-o", "rss=", "-p", &std::process::id().to_string()])
        .output()
        .unwrap();
    println!(
        "cold={cold:?} n={} median={:?} p95={:?} batch={batch:?} rssKiB={}",
        durations.len(),
        durations[durations.len() / 2],
        durations[durations.len() * 95 / 100],
        String::from_utf8_lossy(&rss.stdout).trim()
    );
}

// Test-only stdin bridge: the frozen corpus stays outside the repository and logs.
#[test]
#[ignore = "single-pass reference evaluation via v6.eval"]
fn reference_stream() {
    use std::io::BufRead;
    let mut e = Engine::load(&dir(), verify(&dir()));
    assert_eq!(e.state(), 2);
    let mut stats = [[0_usize; 3]; 4];
    let labels = ["person", "organization", "activity", "time"];
    let (mut total, mut differs, mut negatives, mut fp) = (0, 0, 0, 0);
    for line in std::io::stdin().lock().lines() {
        let row: serde_json::Value = serde_json::from_str(&line.unwrap()).unwrap();
        let t = row["text"].as_str().unwrap();
        let hits = e.line(t, &Registry::default(), None);
        let mut gold = row["gold"].as_array().unwrap().clone();
        let offsets = |pos: u32| char::decode_utf16(t.encode_utf16().take(pos as usize)).count();
        let result = serde_json::json!(
            hits.iter()
                .map(|v| (offsets(v.start), offsets(v.end), &v.label))
                .collect::<Vec<_>>()
        );
        total += 1;
        differs += usize::from(row["reference"] != result);
        if row["negative"] == true {
            negatives += 1;
            fp += usize::from(!hits.is_empty());
        }
        for (i, k) in labels.iter().enumerate() {
            for hit in hits.iter().filter(|v| v.label == *k) {
                if let Some(j) = gold
                    .iter()
                    .position(|pair| pair[0] == hit.text && pair[1] == *k)
                {
                    stats[i][0] += 1;
                    gold.swap_remove(j);
                } else {
                    stats[i][1] += 1;
                }
            }
            stats[i][2] += gold.iter().filter(|pair| pair[1] == *k).count();
        }
    }
    assert!(total > 0);
    println!(
        "native counts {total} differences {differs} by category {stats:?} negative {fp}/{negatives}"
    );
}

#[test]
fn pinyin_feedback_without_model() {
    let mut e = Engine::load(&dir(), (true, false));
    assert_eq!(e.state(), 3);
    check_pinyin_feedback(&mut e);
}

fn check_pinyin_feedback(e: &mut Engine) {
    for name in ["zhou lin", "zhoulin", "Wang Lei"] {
        let line = format!("{name} 提出的对 homepage 的反馈，颜色和间距上的");
        let result = e.line(&line, &registry(), None);
        assert!(
            result
                .iter()
                .any(|v| v.label == "person" && v.text == name && v.decision == "ask"),
            "{name}"
        );
        assert!(
            result
                .iter()
                .any(|v| v.label == "project" && v.text == "zen")
        );
    }
}
