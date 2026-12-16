# Inkday 2.1 原生实体识别

随 Inkday 2.1.0 发布。资源出处与许可见 [SOURCES.md](../src-tauri/resources/ml/SOURCES.md)：底座 BGE 为 MIT，三个输出头只用项目内模板生成的合成句训练，填槽素材来自 Wikidata 与 SSA 名字表（均为 CC0），两份手写词表由项目维护。

## 接口与兼容性

| 变更 | 相对 2.0 的影响 |
| --- | --- |
| 原生引擎 | 旧的 recognize IPC 已移出。两个架构均在应用进程内计算。引擎与前端须成对升级。 |
| detect_entities(lines, registry) | 每批最多 64 个原始单行字符串，保序返回二维数组。保留列表、勾选和标题前缀的 UTF-16 长度。空行和以中英文冒号结尾的行返回空数组。超出批次上限会返回错误。 |
| 登记与建议 | people、projects 均为含 name 和 aliases 的对象数组。按长度优先匹配，等长同名优先人物。ignored 使用原始命中文本、忽略大小写，优先于登记。别名要分别忽略。登记命中为 user_override 和 auto，其余为 model 或 rule 和 ask。score 可空。 |
| 作品与项目 | 不读取作品库，跳过书名号区域，作品头只供测试比较。未登记的项目不输出。显式语法冲突、设置开关、写回和撤销由前端负责。 |
| 新识别范围 | 月份相对词、生活事务、常见科室长词、并列姓名、云服务语境扩大召回。新词可能增加建议，不能直接据此写入日记。历史复盘时间、截止前后缀和纯品牌语境依照 GUIDE v5。并列姓名按前一项分数乘 0.9，无分数时以 1 为基准。 |
| 启动和故障 | 启动后在后台校验 SHA-256。entity_status 无需等待推理锁。首次 detect_entities 或 entity_warmup 在 blocking 线程加载模型。idle → loading → ready。网络模型或运行库缺失、损坏或加载失败进入 rules_only，可能漏人名。基础规则数据损坏进入 error。替换资源后重启。 |
| 资源和构建 | 资源目录纳入 Git，唯独 libonnxruntime.dylib 不进 Git，由 tools/fetch-ort.sh 在 tauri dev/build 前从微软官方发布页下载、校验压缩包哈希，保留微软的 Developer ID 签名不改动，再对照 manifest.sha256。根目录 ml/ 仍为本地研究区，普通构建无需研究目录。两个旧评测客户端、旧配置、子进程及发布脚本快照在 archive/2.0-recognizer/。 |

识别只读取随包资源，不写入日记。不要从前端把段落拼成一行。JS 可用 line.slice(start, end) 校验 text。用户更改登记或忽略内容后需使缓存失效。若只要关闭建议，应停止发送识别请求，也无需预热。用状态字段区分纯规则与模型模式。

## 实现

- src-tauri/src/ml/mod.rs 管理一次性校验、引擎状态和命令。词表由 lex.rs 载入，role.rs 按左 10、右 12 字符构造去重的 1–4 gram，使用 role.json 的三分类系数。rules.rs 负责候选替换、证据、边界与登记。正则不使用环视。机构词表预先展开简繁，未引入运行时转换。混写、异体字、罕见科室和罕见姓名仍有覆盖边界。
- net.rs 使用 tokenizers 0.22.2 和 ort 2.0.0-rc.15 的 load-dynamic、api-23、CPU 默认执行器，关闭遥测，intra_threads=2。每个窗口独立推理，长度 128、stride 32，重复 offset 留距两端更远者，同深保留较早窗口。按 BIO 温度 softmax 取 token 概率均值，person_T 约 0.805、person_min 0.94、plan_T 约 1.348。project、organization、activity、time 阈值分别为 0.85、0.95、0.92、0.98，精确值来自 thresholds.json。内部按字符计数，最后映射回原行 UTF-16。
- ort-sys 此版本的 dist.tsv 只列出 arm64 Darwin 预编译包。采用微软发布清单中可获得的 universal2 1.23.2，Python 基线为 1.32.0。动态库保留微软签名（ad-hoc 重签在不同 macOS 版本上产出的字节不同，会让其他机器上的清单校验失败），先复核清单，再不带 --deep 地给应用 ad-hoc 签名。2.1.0 发布包里的动态库仍是旧做法的 ad-hoc 签名版本，功能相同。改用 Developer ID 签名时不要重签动态库，否则需先更新清单再编译，不然校验会降级。未公证。
- 运行文件包括 model.int8.onnx、tokenizer.json、labels.json、thresholds.json、role.json、rules.json、given.txt、org.txt、institutions.txt、tools.txt、negative.txt、libonnxruntime.dylib。manifest.sha256 的内容编入二进制。签名时不要直接信任构建目录中临时生成的哈希。测试命令 --entity-smoke 不打开用户日记或联网。

## 构建与验证

从项目根目录执行。安装 Xcode 工具、Node 和两个 Rust target 后，普通构建和验收命令如下。

```sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin
npm ci
npm run typecheck && npm run lint && npm test
(cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test)
(cd src-tauri && cargo build --target x86_64-apple-darwin && cargo test --target x86_64-apple-darwin)
npm run release:mac
app=src-tauri/target/universal-apple-darwin/release/bundle/macos/Inkday.app
codesign --verify --deep --strict "$app"
lipo -info "$app/Contents/MacOS/inkday"
lipo -info "$app/Contents/Resources/ml/libonnxruntime.dylib"
for cpu in arm64 x86_64; do
  sandbox-exec -p '(version 1)(allow default)(deny network*)' /usr/bin/arch -"$cpu" "$app/Contents/MacOS/inkday" --entity-smoke
done
```

以下只在具备本地研究目录的维护者机器上执行。v6/resources.py 用于有意更新资源，正常打包无需执行。将官方 onnxruntime-osx-universal2-1.23.2.tgz 按 SOURCES.md 校验后解压到 ml/v6/build/，如需重建则从 ml 执行 python -m v6.resources。重建会刷新发布资源和签名，不写 v5。

```sh
cd ml
source .venv/bin/activate
export HF_HUB_OFFLINE=1
shasum -c v4/manifest.sha256 && shasum -c v5/manifest.sha256
python -m unittest v5.test_v5 v6.test_v6
python -m v6.eval --dev
python -m v6.eval --probe
python -m v6.parity_dump
cd ../src-tauri
cargo test --release --target aarch64-apple-darwin --lib ml::tests::parity -- --ignored --nocapture
cargo test --release --target aarch64-apple-darwin --lib ml::tests::bench_native -- --ignored --nocapture
```

冻结集只在版本封板时一次性运行。当前轮次已用，不要为复核本文重跑。将 INKDAY_REFERENCE_BIN 指向以上 release 单测可执行文件的绝对路径，从 ml 执行 python -m v6.eval --holdout。Python 只读取一次，通过内存管道给 reference_stream 比较 Rust，不写逐行结果。评测只统计 person、organization、activity、time，按 v5 的文本和类别多重集计数，负样本严格使用原始 gold 为空的行。一致性另按位置和类别计算。

## 本轮验收记录（2026-12-16）

尚未验证 Intel 真机（只在 Rosetta 下验证）和 Developer ID 公证。负样本指标距离上限只有 0.18 个百分点。下面的体积和 DMG 哈希是后端交付时的验证包，正式 2.1.0 的数字见发布说明。

### 识别质量

- 校验 v4、v5 清单分别通过 13、27 项。dev 107 行，同口径 v5 和 v6 均为 TP 59、FP 0、FN 0。两次对照 Rust 分别在 dev 和探针有 0 行差异。
- GUIDE5 探针 48 行，TP 38、FP 0、FN 1，P 100%、R 97.44%。去掉 Apple、Notion 与复盘中的上周，时间去掉后缀「后」，另补标科目二。若只做前四处修正，按计数回推 P 和 R 都为 37/38。漏掉的 12/20 留给显式层。这是隐式层实测。
- 冻结集仅一次，313 行，Rust 差异 0。负样本 4/83 误报，4.82%。未据此调整。

|类别|TP|FP|FN|P %|R %|F1 %|
|---|---|---|---|---|---|---|
|person|91|6|4|93.81|95.79|94.79|
|organization|33|2|5|94.29|86.84|90.41|
|activity|42|3|0|93.33|100|96.55|
|time|65|3|0|95.59|100|97.74|
|合计|231|14|9|94.29|96.25|95.26|

### 一致性

107 行 dev、48 行探针与 2000 行固定种子合成句。arm64 release 与 Rosetta x86_64 debug 各跑纯规则和完整管线，四组均 2155/2155 完全一致，无最终 span 或类别差异。完整管线 token ids 差异 0。以下为 full.jsonl 从 1 起算的中间 argmax 不同行号。works 不参与决策，people 与 plan 在阈值、解码和规则合并后没有改变最终输出。两端 ORT 版本和 CPU 实现不同，未隔离出各行数值变化的具体原因。

- arm64 works（6 行） 31、359、1055、1530、1692、1865
- arm64 people（12 行） 428、525、643、970、1155、1246、1381、1568、1739、1760、2023、2043
- arm64 plan（18 行） 255、355、445、552、555、827、945、955、1055、1197、1255、1256、1355、1507、1667、1730、1935、2076
- x86_64 works（6 行） 31、359、1053、1055、1530、1692
- x86_64 people（13 行） 428、525、643、970、1140、1155、1246、1381、1460、1568、1739、1760、2023
- x86_64 plan（19 行） 255、355、445、552、660、827、945、955、1055、1197、1255、1617、1667、1730、1755、1935、1959、2076、2107

### 性能与构建

M1 Max，release 单测进程，冷启动包括校验和首次推理。每轮单行计时 2155 次，批量取前 200 行。RSS 不含 WebView。并发编译时另一次观察到 p95 10.12 ms、200 行 942 ms，高负载下可能超过目标。

|轮次|冷启动 ms|单行 p95 ms|200 行 ms|RSS KiB|
|---|---|---|---|---|
|1|379.25|1.638|209.23|109952|
|2|372.45|1.735|230.01|110208|
|3|398.48|1.562|218.17|99984|

- cargo fmt --check、cargo check、cargo clippy --all-targets -- -D warnings、cargo build --target x86_64-apple-darwin 通过。cargo test 原生与 Rosetta 各 25 通过、3 默认忽略，另行运行 parity、bench_native、reference_stream。前端快照类型、lint 和 173 项测试通过。
- npm run release:mac 成功。lipo -info 确认主程序和 ORT 都有 x86_64、arm64。codesign --verify --deep --strict 通过。sandbox-exec 禁网后两个架构的 --entity-smoke 均通过，明天下午三点为 time，Sophia 为 person。hdiutil verify 通过。无旧识别器和 kb.sqlite。
- 2.0 universal 对比本轮，按字节统计，跳过符号链接。主程序 34,139,440 → 43,265,648，app 98,891,827 → 145,308,468（增加 46.42 MB），DMG 83,806,610 → 63,234,968（减少 20.57 MB）。新包中 ORT 74,632,992 字节，模型 24,212,594 字节。
- 本地验证 DMG SHA256 为 0f7bc6ae8a604039ec0725e1e4e60218c207f9df4cd57a59f3c0d0a2bdbc5684。此包使用临时签名，不能作为正式 2.1 发布。
