# Inkday 1.1 隐式实体识别（ML）交接文档

> 目标版本：1.1。范围：在日记行中，不依赖 `@`、`#`、`《》` 等显式语法，识别 person / time / activity / organization（project 仅来自用户登记）。
> 原型位置：`/Users/xiangcong.meng/codex-workspace/inkday/ml/v5/`（依赖同目录下的 `v4/`、`v3/`、`v2/`、`common.py`、`predict.py`）。
> 本文中的结构、命令和数字均已对照代码或实际运行核对；未运行的部分会明确标出。
>
> **2.0 的实际交付方式**（与下文第 4、7 节设想的 ORT/Rust 移植不同）：v5 管线用 PyInstaller 打成单文件 `inkday-recognizer`（`tools/build-recognizer.sh`，约 63 MB，仅 arm64），作为资源放进 `Inkday.app/Contents/Resources/`，由 `src-tauri/src/recognizer.rs` 以常驻子进程按行 JSON 调用。正式安装包用 `npm run release:mac`（`tools/release-mac.sh`）构建：带上识别程序、先签识别程序再签整个 app（ad-hoc）、校验后生成 universal `.dmg`。Intel Mac 和不带识别程序的 `npm run tauri build` 会自动退回规则识别。

## 1. 现状一句话

v5 是“**一个 INT8 小 BERT（三个输出头）+ 一个逻辑回归 role 打分器 + 大量词表和规则**”组成的精确率优先管线。精确率已经够用，召回的主要缺口在**时间、活动的词表覆盖**和**标注口径冲突**，不在模型容量。1.1 的主要工作是移植到 Rust、与 TS 显式 tokenizer 合并，以及补词表和规则；不需要重新训练大模型。

## 2. 模型架构与特征（已对照代码核实）

### 2.1 神经网络部分（`v4/model.py`，v5 原样复用 `v4/artifacts/model.int8.onnx`）

| 组件 | 细节 | 来源 |
|---|---|---|
| Base encoder | BERT，4 层，hidden 512，8 heads，intermediate 2048，vocab 21128（中文 BERT 词表）；权重在 `v2/trained/` | `v2/trained/config.json` |
| Head 1 `works` | `[n,13]` BIO：book/film/music/game/neutral/read_or_watch | `v2` classifier |
| Head 2 `people` | `[n,3]` BIO（O/B-person/I-person），`Linear(512,3)` | `v3/model.py` |
| Head 3 `plan` | `[n,9]` BIO：project/organization/activity/time。输入为第 2 层和最后一层 hidden 拼接（1024 维），经 `Linear(1024→192)+GELU+Dropout`，再拼接前一个、当前、后一个 token（576 维），经 `Linear(576→128)+GELU+Linear(128→9)` | `v4/model.py` |

- 训练时冻结 base 和前两个 head，只训练 plan head（`v4/train.py`：AdamW lr 1e-3，2 epochs，batch 128，max_len 48，seed 104）。
- 导出：ONNX opset 17，输入 `ids`/`mask`（int64，`[batch, seq]` 动态），输出 `works`/`people`/`plan`；使用 `quantize_dynamic` 对 Gather/MatMul 做 QInt8 量化（`v4/export.py`）。INT8 文件 24,212,594 字节。
- 推理：`tokenizer.json`，truncation 128，stride 32。overflow 窗口中每个 offset 取离窗口边缘最远的那个结果（`v4/plan.py::tags`）。
- 解码：`chunks()` 对 plan logits 用温度 `plan_T=1.348` 做 softmax，按 argmax 合并 BIO，片段分数取均值；再按类别阈值过滤：`min = {project .85, organization .95, activity .92, time .98}`。person 使用 `person_T=0.805`、`person_min=0.94`（`v5/artifacts/thresholds.json`、`v3/plan.py::people`）。

### 2.2 Role 打分器（`v5/role.py`、`v5/train.py`）

- 三分类逻辑回归，类别为 person / project / tool。**候选词本身不参与特征**（`test_isolation` 保证这一点）。
- 特征：候选左侧 10 字符（反转后）和右侧 12 字符，去空白、小写后取 1–4 gram，并加 `^` 锚定前缀和空上下文 `L!`/`R!`。保留 |coef|>0.025 的特征，最终 9,455 个，存为 `role.json`（413,783 字节）。推理时直接做稀疏点积加 softmax，不依赖 sklearn。
- 只用于两处：英文候选在 `person_ok` 中需要 `person>0.7`；`apply_roles` 中 `person>0.95` 才补 person，`project>0.95` 且有技术语境时删除 `given_name_context` 人名。

### 2.3 规则和词表层（`v5/plan.py::decide`，v5 的主要收益来自这一层）

按 flag 顺序执行，每一步都可以单独消融：
1. `unrefined`：跳过 v4 `context.refine`。
2. `negative`：person/project 候选命中 `tools.txt`、`org_alias`、`org.txt`、`negative.txt`（Simple Icons 中 3,471 个品牌名）就丢弃；在 `given.txt` 中的名字可以豁免。
3. `schedule`：丢弃模型输出的 time/activity，改用 `lex.time_re` 和 `lex.activity` 重新生成；模型输出的 activity 只有符合白名单句式（`…课/办理/复诊/培训/聚餐`、`复查` 等）且不重叠时才保留。
4. `evidence`：模型给出的 person 必须通过 `person_ok`（亲属称谓、`老/小/阿` 前缀、叠字、联系动词 `lex.contact`、社交后缀 `lex.social`、常见姓氏加短名）；另外补充 kinship 正则（`妈妈`、`张姐`、`王老师`）、英文 given name 加语境、`跟/问/叫 + 老X/小X`、拼音全名（`Amy Chen`）。
5. `role`：见 2.2。
6. `org`：丢弃模型输出的 org，改用 `institutions.txt`、`org.txt` 做最长匹配，并对拉丁缩写检查单词边界。大品牌（Apple、阿里云、微信等）**必须有 `org_context`**（客服/发票/账单/预约/投诉…）才输出。
- 最后一步，`records`/`projects`（用户登记）按长名优先匹配并覆盖，`source=user_override`，`decision=auto`；其他输出一律为 `ask`。**project 类别只来自用户登记**，模型输出的 project 会被全部丢弃。
- 《》 内的片段（`common.spans`）受保护，隐式层不会覆盖它们。

### 2.4 输出契约

每个实体输出 `{span, start, end, label, source, score, decision}`。`start`/`end` 是**整段文本内的 Python code point 偏移**（已去掉列表前缀 `prefix`；以 `：`/`:` 结尾的标题行会跳过）。注意：JS 字符串按 UTF-16 计数，带 emoji 的行偏移会不一致（`test_automatic` 中就有 `🔖`）。

### 2.5 体积与性能（REPORT 数据，latency 已复测）

- 全包 46,911,099 字节，其中 `model.int8.onnx` 24.2 MB、`kb.sqlite` 21.6 MB（作品知识库，只有 works 路径使用）、`org.txt` 241 KB、`role.json` 414 KB、`tokenizer.json` 439 KB，其余词表合计不到 50 KB。
- 本次复测（M1 Max，Python + onnxruntime CPU，4 threads）：`cold ms 55.96`，732 次单行预测 `p50 1.00 ms / p95 1.60 ms`。

## 3. 训练数据与重新生成

两类模型都**只用合成数据训练**，没有用户日记。

| 产物 | 生成脚本 | 规模 / 种子 | 命令（在 `ml/` 下） |
|---|---|---|---|
| plan head 训练集 `v4/train.jsonl`、`v4/valid.jsonl` | `v4/gen.py`：模板 × 槽位（P 项目、O 机构、A 活动、N 人名、T 时间、X 负样本） | 44,000 / 2,500 行，seed 406 | `python -m v4.gen` → `v4.train` → `v4.export` → `v4.org` → `v4.calibrate` |
| `role.json` | `v5/train.py`：3 组模板（人物 / 项目 / 工具语境）× 左右随机修饰 | 24,000 条，seed 370 | `python -m v5.train`（输出 `24000 9455`，见 `train-final.log`） |
| `negative.txt` | `v5/lex.py::build`：读取 `v5/raw/simple-icons.json` 和 `v5/raw/*.tsv` | 当前只有 Simple Icons；Wikidata TSV 因 QLever 返回 429 没有拿到（`fetch.log`） | `python -m v5.lex` |
| 机构、given name、作品知识库 | `v4/org.py`（Wikidata CC0）、`v3/lexicon.py`（SSA baby names）、`v2/build.py` | 见 `v3/SOURCES.md` | 一般不需要重建 |

注意事项：
- 上面的 `train`/`lex`/`export` 会**覆盖 artifacts**，本次没有运行。重建前先执行 `shasum -c v5/manifest.sha256`，重建后需要更新 manifest。
- `Plan()` 使用相对路径 `file:v5/artifacts/kb.sqlite`，**必须在 `ml/` 目录下运行**。
- 评测集：`eval/holdout_v5/`（313 行，**冻结**，口径见 `GUIDE.md`，每个版本结束时只跑一次）、`eval/dev_v5/{diagnose,contrast}.txt`（诊断用）、`eval/holdout_probe_v1.txt`（48 行探针，格式为 `原文|n人|p项目|o机构|a活动|t时间|f/b/m/g作品`）。

## 4. 运行训练与评测（命令均已确认存在）

```sh
cd /Users/xiangcong.meng/codex-workspace/inkday/ml
source .venv/bin/activate && export HF_HUB_OFFLINE=1
shasum -c v4/manifest.sha256 && shasum -c v5/manifest.sha256
python -m v5.eval --dev        # 诊断集 + 逐项消融，<1 s（已运行）
python -m v5.eval --latency    # 已运行
python -m unittest v5.test_v5  # 10 tests OK（已运行）
python -m v5.eval --holdout    # 冻结集：只在版本结束时运行（本次未运行，以 holdout.md 为准）
echo "和 Sophia 对 Zen 的进度" | python -m v5.plan   # 单条 CLI，stdin 读入，可选 argv[1]=records JSON
```

### 4.1 本次实际运行的结果

- `v5.eval --dev`（diagnose，61 行）：v5 all **P 100.0 / R 84.0 / F1 91.3**；8 个 FN 全是 project（不传登记时 project 必然为 0，属于设计行为）；24 行负样本误报 0。
- 探针 `holdout_probe_v1.txt`（48 行，内联脚本，严格匹配 span+label，没有写任何文件）：

| 设置 | all P | all R | person P/R | org P/R | activity P/R | time P/R | project P/R |
|---|---:|---:|---|---|---|---|---|
| 无登记 | 0.94 | 0.60 | 1.00/0.91 | 1.00/0.75 | 0.75/0.43 | 0.88/0.64 | 0/0 |
| 登记 person（Sophia/Leo/Mia） | 0.94 | 0.62 | 1.00/1.00 | 同上 | 同上 | 同上 | 0/0 |
| 再登记 project（Zen/Inkday） | 0.94 | 0.68 | 1.00/1.00 | 同上 | 同上 | 同上 | 1.00/0.38 |

  不计 project 时（登记 person）：TP 31 / FP 2 / FN 11，即 **P 0.94 / R 0.74**。这与上游给出的“0.95/0.76”接近但不完全相同，差异可能来自统计口径（是否计 project、是否计时间截止修饰）。以本表为准。
- 冻结集历史结果（`holdout.md`，没有重跑）：v5 all **P 94.04 / R 87.58 / F1 90.69**；person 94.85/96.84，org 97.06/86.84，time 97.01/100，activity 100/100，project 81.25/37.14，负样本误报 4/83。

## 5. 已知漏报的错误分析与修复建议

探针中，登记 person 后的 19 个 FN 加 2 个 FP 逐条归因如下：

| 漏报 | 根因（代码位置） | 修复建议 |
|---|---|---|
| `月底`（月底前交房租） | `lex.day` 没有月份相对词 | 在 `day` 中加入 `月底\|月初\|月中\|年底\|年初\|这个月\|下个月\|下月\|本月`，并保持 GUIDE 规则：截止修饰“前”不计入 |
| `12/20` | `lex.time_re` 只有中文日期 `\d{1,2}月\d{1,2}[日号]` | 1.1 中**由 TS 显式层覆盖**：`inline.ts` 的 `R.md` 已把 `12/20` 识别为 `date` token。Rust 隐式层不必重复实现，合并时显式层优先即可 |
| `上周`（复盘上周的事故） | `decide()` 中有意跳过 `复盘/整理/回顾/总结` 之后的时间，因为 GUIDE v5 规定“历史材料的日期不标” | **口径冲突**：探针 v1 标为 time，GUIDE v5 不标。建议 1.1 采用 GUIDE v5 口径（不作为计划时间），但可以输出为 `label=time, role=past`，供 UI 展示而不进日程 |
| `晚上 9 点后` | `time_re` 不包含尾部 `后`，输出了 `晚上 9 点`（因此同时产生 1 个 FP 和 1 个 FN） | 口径问题：GUIDE 规定 `前/后/之前/以后` 不计入，`下班后` 这类固定锚点例外。建议统一按 GUIDE，并修正探针标注；不建议改代码 |
| `搬家`、`学车`、`续签` | `lex.activity` 词表中没有这些词；`续签` 只在 `续签(签证\|护照…)` 中出现 | 扩充词表：生活事务类 `搬家/学车/驾考/科目[一二三四]/续签/年检/报税/装修/看房/签约`。单字动词组合（如续签）需要右侧边界：后面不能接名词性后缀（沿用现有 `资料/记录…` 排除表） |
| `牙科复诊`（并产生 FP `复诊`） | lexicon 的 `复诊` 先占位；模型输出的 `[一-鿿]{1,4}复诊` 因重叠被丢弃 | 规则优先级改为“同一位置取最长”：用 `(?:[牙眼皮内外骨妇儿]科\|口腔\|中医)?(?:复诊\|复查\|检查)` 前缀扩展；或者在 `replace` 中允许更长的同类片段覆盖较短片段 |
| `Mia、Leo`（无登记时漏 Leo） | 只有第一个名字前有 `和`（`lex.contact`），`、` 后的名字没有证据 | 加并列传播规则：已确认的 person 后面跟 `、/和/与/,` 再跟 given-name 或 2–3 字姓名时，继承 person（分数取前者 ×0.9）。有登记时这条已全对 |
| `阿里云`（给阿里云续费服务器） | 阿里云在大品牌名单中，要求 `org_context`，但 `续费` 不在其中 | 在 `org_context` 中加入 `续费/续订/服务器/工单/备案/开票`；云服务商另建 `cloud` 子表，命中 `续费/服务器` 即为 org |
| `Apple`（发布会回放）、`Notion`（写反馈） | 有意抑制：GUIDE v5 规定软件、品牌不算机构，`test_tools` 也断言这些不能是 person | **口径冲突**（探针 v1 标为 org）。建议 1.1 保持不标，把这两条从探针 R 的分母中去掉；如果产品需要“品牌”，另开 `brand` 标签，不要混入 org |
| project 全部漏报（Atlas/Lumen/Orchid/极光/北极星…） | 设计如此：project 只来自登记 | 1.1 不改。UI 提供“把这个词登记为项目”的快捷入口；`suggest_projects` 目前恒为空，留到 1.2 再做跨天候选 |

按上表修正口径后（去掉 Apple/Notion、上周、晚上 9 点后），再补齐词表，探针上不计 project 的召回预计可以从 0.74 提到约 0.90（估算：可修复的 FN 有 月底、搬家、学车、续签、牙科复诊、阿里云 共 6 个，12/20 由显式层覆盖）。**所有新词表只能用 dev 集和新写的探针验证，不能拿 holdout_v5 调参。**

## 6. Rust 移植方案

### 6.1 选型对比

| 方案 | 优点 | 缺点 | 结论 |
|---|---|---|---|
| A. 纯 Rust 规则 + CRF（如 `crfsuite` 绑定） | 无原生 ML 依赖，体积最小（约 1–3 MB） | 需要重新设计特征并重训，丢掉现有 person head（目前 person R 0.97 主要靠它），与 Python 无法逐项对齐 | 不推荐作为主方案 |
| B. **规则层用纯 Rust + 神经网络用 ONNX `ort` crate** | 直接复用 24 MB INT8 模型；ORT 完整支持 `DynamicQuantizeLinear/MatMulInteger`；可以与 Python 参考实现逐张量对齐（`ml/parity.py` 已有对齐思路） | 需要随包携带 onnxruntime dylib（macOS arm64 约 20–30 MB），需处理签名和公证 | **推荐** |
| C. `tract`（纯 Rust ONNX） | 无 C++ 依赖，单二进制 | 对动态量化算子的支持需要先验证；性能和数值对齐没有保证；动态 seq 需要 `with_input_fact` 处理 | 作为备选：如果 B 的体积或签名出问题，先做 spike 验证 INT8 能否加载 |

**推荐 B，理由**：(1) v5 的规则层本来就要用 Rust 重写，且占了大部分增益（消融：evidence +7.42、schedule +7.16、org +4.44 F1）；(2) 神经网络只需做一次前向，用 ORT 可以做到逐数值对齐，降低回归风险；(3) 不需要重训。并且分两步上线：**先上线规则层（不依赖模型），再通过 feature flag 打开 ORT person/org 头**。规则层单独就能解决第 5 节中的大部分问题。

### 6.2 预算（桌面 App）

- 新增安装体积 ≤ 60 MB：`model.int8.onnx` 24.2 MB + ORT dylib + 词表约 0.8 MB。**`kb.sqlite`（21.6 MB）不打包**：1.1 的作品依赖显式 `《》` 加用户登记的 kind，隐式作品识别不在 1.1 范围内。
- 延迟：单行 p95 ≤ 5 ms，整篇 200 行 ≤ 300 ms（后台线程）；冷启动 ≤ 500 ms，在第一次需要时懒加载，不阻塞打开 vault。
- 内存：常驻 ≤ 150 MB；ORT `intra_threads=2`，避免占满 CPU。

### 6.3 Rust 端结构（新增 `src-tauri/src/ml/`）

- `ml/lex.rs`：把 `lex.py` 的正则改写到 `regex` crate。Rust `regex` **不支持环视**，`(?<![A-Za-z0-9_])`、`(?=…)` 改为手动检查前后字符，或者局部使用 `fancy-regex`。
- `ml/rules.rs`：逐个 flag 移植 `decide()`，保持顺序和 `replace()` 的覆盖语义。
- `ml/role.rs`：加载 `role.json`，做稀疏点积；特征函数需与 `role.py::features` 逐字一致。
- `ml/net.rs`（feature `ml-onnx`）：`tokenizers` crate 加载 `tokenizer.json`，`ort` Session 放在 Tauri managed state 中，实现 overflow 窗口拼接和 `chunks`/`people` 解码。
- 繁简转换：`common.cc` 使用 opencc-python-reimplemented 0.1.7 t2s，只用于机构匹配；Rust 端改为**预先在构建时把词表展开成简繁两份**，避免运行时依赖 OpenCC。
- 偏移：内部使用 char 下标，**返回前转换为 UTF-16 偏移**，以便和 JS 对齐。
- 资源：放在 `tauri.conf.json` 的 `bundle.resources` 中，启动时校验 sha256（参照 `v5/manifest.sha256`）。

### 6.4 Tauri command

```rust
#[derive(Serialize)]
struct Span { start: u32, end: u32, label: &'static str, source: String, score: Option<f32> } // UTF-16 offsets

#[tauri::command]
async fn detect_entities(state: State<'_, MlState>, lines: Vec<String>, registry: Registry)
  -> Result<Vec<Vec<Span>>, String>   // 与 lines 一一对应；在 blocking 线程中执行
```

`Registry = { people: [{name, aliases}], projects: [...], ignored: [String] }`，由 TS 从 `Lexicon` 传入，不在 Rust 中持久化。命中登记的输出为 `source=user_override`。

### 6.5 TS 端合并（`src/core/inline.ts`）

1. `tokenize()` 保持纯同步，显式语法的行为**不变**。
2. 新增 `mergeImplicit(toks: Tok[], spans: Span[]): Tok[]`：只在 `t:'text'` 的 token 内部切分。根据 token 的 UTF-16 起点换算位置，**任何与显式 token（who/tag/work/proj/place/time/date/money/url/code/link…）重叠的隐式 span 直接丢弃**，因此显式语法总是优先。
3. 新增 token 类型 `{ t: 'guess'; v; label; source; score }`，UI 用弱化样式显示，并提供“确认 / 忽略”。确认后**改写 markdown**，转成显式语法（例如 `@Leo`，项目登记到 Lexicon）。忽略的词写入 `registry.ignored`。在用户确认前，guess **不进入** `mentions()`、`plainText()` 和任何持久化数据。
4. 调用侧使用防抖（约 300 ms），按行文本哈希缓存结果；仅当前可见日的行发起请求。

## 7. 隐私

- 全程在本机运行：Rust 端不引入任何网络 crate，模型和词表从 App 资源目录只读加载，ORT 只用 CPU EP。
- 日志中不写正文和 span（`tauri-plugin-log` 只记录耗时和数量）。
- `v5/fetch.py`、`v4/fetch.py` 只在开发期抓取公开数据，**不进 App**。
- 用户登记和忽略表保存在 vault 本地，与日记一起受 Git 管理，由用户自己控制。

## 8. 1.1 验收标准

| 指标 | 数据集 | 线 |
|---|---|---|
| 隐式层 + 显式层合并后，不计 project 的 P / R | 探针 v1（先按 GUIDE v5 修正口径，另存为 `holdout_probe_v1_guide5.txt`，原文件不动） | P ≥ 0.93 / R ≥ 0.88 |
| person P | holdout_v5（版本结束时跑一次） | ≥ 0.92，且 R 不低于 0.95 |
| time P / activity P / org P | holdout_v5 | ≥ 0.95 / ≥ 0.90 / ≥ 0.92 |
| 负样本行误报率 | holdout_v5 | ≤ 5% |
| Rust 与 Python 一致性（只比预测，不看 gold） | dev_v5 + probe + 合成 2,000 行 | span+label 完全一致 ≥ 99%，所有差异逐条解释 |
| 延迟 / 冷启动 / 体积 | M 系列 Mac release 构建 | p95 ≤ 5 ms/行，冷启动 ≤ 500 ms，新增 ≤ 60 MB |
| 隐私 | 代码审查 + 断网运行 | 无网络调用，日志无正文 |
| 显式优先 | TS 单测 | 任何显式 token 不被隐式 span 改变（`untokenize` 往返一致） |

## 9. 任务清单（按顺序）

1. **口径定稿**：确认第 5 节中的 3 处冲突（品牌是否算 org、历史时间、`后` 修饰），在 `GUIDE.md` 之外新建 `eval/GUIDE_1.1.md`；修正版探针另存为新文件。
2. **Python 端补规则**（`ml/v6/`，不改 v5）：月份相对词、生活活动词、`X科复诊` 最长匹配、并列人名传播、云服务 org 语境。用 `v5.eval --dev` 和新探针验证；补单测。
3. **Parity 基线导出**：写 `v6/parity_dump.py`，对 dev + probe + 合成行输出 `{tokens ids, logits 摘要, 最终 spans}` 到 JSONL，作为 Rust 的金标准。
4. **Rust 规则层**：`src-tauri/src/ml/{lex,rules,role}.rs`，暂不含神经网络；在 `tests.rs` 中跑 parity（只比规则层输出）。
5. **`detect_entities` command**：注册到 `generate_handler!`；`src/backend/tauri.ts` 增加 `detectEntities(lines, registry)`。
6. **TS 合并**：在 `inline.ts` 中实现 `mergeImplicit` 和 `guess` token；更新 `Tok.tsx` 的渲染；确认后写回为显式语法；加单测（显式优先、UTF-16 偏移、emoji 行）。
7. **ORT 接入**（feature `ml-onnx`）：先用 `ort` 加载 INT8 模型并做逐张量对齐；打包 dylib，处理签名和公证；测体积、冷启动和 p95。
8. **跑一次冻结集**：`python -m v6.eval --holdout` 与 Rust 版各一次，填入第 8 节表格；未达标时如实记录，**不得针对 holdout 调整**。
9. **设置项**：在设置中提供“隐式识别 开/关”，默认开启但只显示建议；文档更新 `docs/VAULT_FORMAT.md`，说明 guess 不落盘。
10. **发布检查**：断网冒烟测试、资源 sha256 校验、日志审计。

## 10. 风险与兼容性

- 1.0 的显式语法行为不受影响：隐式层只作用于 `text` token，并且默认不落盘。
- `ort` 动态库会增加签名和公证的工作量。如果不可行，回退到 tract（需要 spike）或只发布规则层（person 召回会下降，因为英文名主要靠模型和 given name）。
- 合成训练数据和测试集由同一作者编写，真实用户的语言习惯可能不同；50 行双人一致性检查仍未完成（`v5.agreement` 等待 `eval/review_v5.tsv`）。
- 偏移从 code point 换算到 UTF-16 是最容易出错的地方，必须用带 emoji 的行做测试。
