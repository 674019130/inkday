# 一句话整理（Sort it）

把一段口述或随手打的话拆成待办和随记：去掉口头语，分到最重要 / 次重要 / 随记，抽出时间、提醒、重复和人，给每条配一张贴纸。全程离线。预览后按 Enter 收下、Esc 取消，收下的内容一步撤销。

入口：快速记录（⌥⌘I）的「一句话」页签；今天页“要做的事”标题旁的「加一件」；在随记里写的时候。今天页默认是一句话。要逐条勾选、改字、调顺序时，按 <kbd>L</kbd> 或点标题旁的「一句话 / 清单」（`ui.list`，不保存）。清单放着两分钟不动会回到一句话，设置里关掉“停下来时”就不会；重新打开应用总是一句话。句子视图里按 <kbd>N</kbd> 等于点「加一件」。

随记里（`src/ui/Heard.tsx`）：停笔 0.42 秒后，只读光标所在那一段里刚刚写下的部分。`asked()`（`src/core/asked.ts`）比上面的整理严格：随记里的话先当成随记，有“记得、要去、买、约”这类说法，或者有时间，才算要做的事；说过去的、转述别人的不算。听到的列在那一段下面，按 <kbd>⌘ ↵</kbd> 或点一下才会动：`cuts()` 只删对应的原文和多出来的标点，其余一字不改。<kbd>⌘ Z</kbd> 一步把待办和随记一起还原，<kbd>Esc</kbd> 收起提示。没有提示时按 <kbd>⌘ ↵</kbd> 会按宽松的标准再听一次。

## 流程

| 层 | 位置 | 做什么 |
| --- | --- | --- |
| 1. segment | `src/core/organize.ts` 与 `src-tauri/src/ml/organize.rs`（同一算法） | 只看文字：切句、去口头语、定分区、切出原始时间短语（`timeExpr`）、定图标、记 `sourceSpan`（UTF-16）。 |
| 2. finish | `src/core/organize.ts`（仅前端） | 确定性：`resolveTime`（`organizeTime.ts`）把时间短语换成日期、提醒、结束时间和重复；对上已登记的人；校验并修正模型给出的字段。 |
| 3. arrange / place | `src/core/organizePlace.ts` | 每天最多 3 条未完成的最重要；人名加 `@`；时间内联写进行尾；需要时加 plan 注释。 |
| 4. 写入 | `src/app/organize.ts` | 预览、收下、一步撤销。写入格式见 `VAULT_FORMAT.md` 的 “Sorting one sentence”。 |

桌面端调用 `organize_input`，用随应用打包的模型（`src-tauri/resources/ml/organize/`，约 30 MB）；模型加载不了时退回 Rust 规则版，命令失败或在浏览器演示时退回 TS 版 segment。两边都读同一份规则和图标词表，并用同一份用例校验。

## 接口

```ts
OrganizeRequest { text, today /* YYYY-MM-DD */, registry, lang: 'zh' | 'en' }
OrganizedItem {
  bucket: 'first' | 'second' | 'note', text, subs?, timeExpr?, targetDate?, alarm?, endTime?,
  repeat?: 'day' | 'week' | 'month' | 'year', every?, hold?: 'wait' | 'pause',
  icon /* iconsCatalog.json 的 id */, entities?, sourceSpan? /* UTF-16 */, confidence, source: 'rules' | 'model'
}
OrganizeResult { items, mode: 'rules_only' | 'model', elapsedMs }
```

Rust（`src-tauri/src/ml/organize.rs`，命令已在 `lib.rs` 注册，都在 blocking 线程运行）：

```rust
#[tauri::command] pub async fn organize_input(request: OrganizeRequest) -> Result<OrganizeResult, String>
#[tauri::command] pub async fn classify_icons(texts: Vec<String>) -> Result<Vec<IconPick>, String>
pub fn organize(req: &OrganizeRequest) -> Result<OrganizeResult, String>   // 校验 today、lang；mode = model，退回规则时是 rules_only
pub fn segment(text: &str) -> Result<Vec<OrganizedItem>, String>          // 先模型，后规则
pub fn classify(texts: &[String]) -> Result<Vec<IconPick>, String>        // 先模型，后规则；每批最多 MAX_TEXTS = 256
pub struct IconPick { icon: &'static str, at: u32, stops: Vec<Stop> }     // at：贴在第几个字前面，UTF-16 偏移
pub struct Stop { at: u32, mark: &'static str }                           // 在第 at 个字前面断一下；mark 是标点，空字符串表示只把空格收掉
```

空白输入返回空列表；超过 1024 个字符（`organizeRules.json` 的 `maxLen`）返回错误。

## 贴纸

图标 id 在界面上画成贴纸：`src/ui/Sticker.tsx`，73 个 id 各一张，另有一张 `done`（笑着的太阳），做完时替换原来的那张。
画法见 `BRAND.md` 的“贴纸”。`iconsCatalog.json` 里的 emoji 用于测试、标注，以及分享时的“Emoji”文字；界面本身不用。

每件事要回答三个问题，都由模型回答，规则版（`pickOf` / `pick_of_rules`）在模型用不了时顶上：

1. **是什么**：73 个 id 里的哪一个。
2. **属于哪一类**：拿不准具体是哪个，但十三类里的一类很明显时，用那一类的代表图。例如看得出是工作，但说不清哪种，就贴公文包。类别不在界面上显示。
3. **贴在哪**：`at` 是贴纸所指的那个词的位置，不一定是句首。

都答不上来才是 `default`（墨滴）。

贴在哪的约定（训练语料和评测都按这个写）：

- 贴在画的那个东西前面：约 🦷 牙医、去 🏦 银行换卡、老王的 🚚 搬家清单。
- 前面只有时间、人、介词或很泛的动词（去、买、约、看、准备）时，跳过它们。
- 动作本身就是画面时，贴在动作前：👟 跑步五公里、💰 报销打车费。
- 英文放在冠词后面：renew my 🪪 passport。
- 不拆开英文单词，不插进书名号和引号里；`default` 永远在句首。

模型只认识分区、时间、子任务、等待 / 搁置和这 73 个图标 id，没有“项目”这个概念。所以取消项目、换掉 emoji 都不需要重新训练；增删图标 id 才需要。

## 断句

随手记的时候常用空格代替标点，或者干脆连着写。清单里照原样显示；读成一句话、分享出去时，在该停的地方补上标点：

- `整理读书笔记 挑两张照片 周五给小林` 读作“整理读书笔记，挑两张照片，周五给小林”。
- `去超市 葱姜蒜 洗洁精 垃圾袋` 读作“去超市：葱姜蒜、洗洁精、垃圾袋”。

约定：

- 只补逗号、顿号、冒号，句末不加。字、词、大小写、顺序都不改，日记原文也不改。
- 补错比不补难看，所以拿得准才补（`pause_min`）。
- 中文之间随手打的空格，读的时候收掉（`close_min`）；中英文之间的空格保留。
- 书名号、引号、括号里面不动；已经有标点的地方不再加；英文单词不拆开。
- 由模型判断，和贴纸同一次推理，结果随 `IconPick.stops` 返回。没有规则兜底：模型用不了时按原文显示。
- 答案比文字晚到一点。今天页会提前问好；直接打开句子视图时，等答案到了再显示，最多等 0.6 秒（`Stream.tsx`）。

## 给 ML 的交接

数据文件：

- 图标词表 `src/core/iconsCatalog.json`（version 2），73 个 id，兜底 `default`，分类见下表。模型只能输出这些 id，前端会把未知 id 改回 `default`。旧的 47 个 id 都还在；原来借它们用的几样东西有了自己的贴纸，例如快递不再是信封，羽毛球不再是哑铃。
- 规则 `src/core/organizeRules.json`：连接词、口头语、优先级词、情绪词、搁置 / 等待、时间正则（不用环视，Rust 的 regex 不支持）、截止后缀 `deadline`。
- 共享用例 `src/core/organize.cases.json`：第 1 层的期望输出，TS 和 Rust 测试都跑它。规则版和模型都要通过，改用例时说明原因。

| 类 | 代表 | id |
| --- | --- | --- |
| 工作 `work` | `work` | meeting, mail, doc, write, code, bug, idea, work, feedback, search, calendar, todo, data, move, design, talk, target, test, ai, key |
| 人 `people` | `chat` | family, call, gift, birthday, chat, friend |
| 看病 `health` | `health` | dentist, health, medicine |
| 身体 `body` | `gym` | run, gym, swim, yoga, walk, bike, ball, water |
| 学 `study` | `study` | study, read, school |
| 吃喝 `food` | `food` | food, cook, coffee, grocery, drink |
| 钱 `money` | `money` | money, bill, bank |
| 买和打理 `shop` | `shop` | shop, package, haircut, beauty, phone |
| 出门 `trip` | `travel` | travel, flight, car, idcard, ticket |
| 家 `home` | `home` | home, clean, laundry, plant, pet, fix |
| 玩 `play` | `movie` | music, movie, game, photo |
| 自己 `self` | `rest` | sleep, rest, mood, alarm |
| 看不出 `none` | `default` | default |

约定：

- 时间短语原样放进 `timeExpr`，不必算日期；日期、提醒、重复全部由 `finish` 计算。
- 模型产出的条目 `source` 设为 `model`，`OrganizeResult.mode` 设为 `model`。
- 不要改 `detect_entities`、`model.int8.onnx`、根目录的 `manifest.sha256` 和 v2–v6 的训练代码；整理模型的训练在 `ml/org/`，不在 git 里；人名仍由登记表在 `finish` 里补全。

训练图标和位置（在 `ml/` 下运行）：

| 步骤 | 命令 | 说明 |
| --- | --- | --- |
| 语料 | 手写，`org/phrases/*.txt` | 每行一个 id，短语用 ` / ` 隔开，每条恰好一个 <code>&#124;</code> 标出贴纸位置，`{p}` 是人名，`{j}` 是项目名 |
| 生成 | `python -m org.gen_icons` | 填名字，加时间、动词、补充说明，位置跟着平移；和评测集相同或相近的句子会剔除。发版用 `--final`，留作校验的短语也一起学 |
| 训练 | `python -m org.train` | 分段、角色、图标、位置四个头一起训 |
| 断句语料 | `python org/pauses/gen.py topics.txt` | `原样打的` + 制表符 + `补好标点的`，每个题材 200 行，由本机 Codex CLI 生成，只发题材和规则，不发日记内容 |
| 断句预热 | `uv run … python org/web.py`（见文件开头），再 `python -m org.warm` | 公开网页句子（FineWeb、FineWeb-2，ODC-By 1.0）去掉标点再猜回来，先学会词和分句在哪里结束。约 49 万句中文、40 万句英文 |
| 断句训练 | `python -m org.pause` | 要在 `org.train` 之后跑。断句头有自己的一份顶两层，编码器和其他头冻结，已有结果不变 |
| 导出 | `python -m org.export`，再 `python -m org.package` | INT8；三个阈值 `icon_T`、`icon_min`、`kind_min` 在 `real_dev` 上选 |
| 评测 | `python -m org.eval`，最后才加 `--holdout` | `real_*` 是照真实说法写的句子，图标和位置都可以有多个正确答案 |

结果（INT8，图标 2026-12-22，断句 2026-12-23）：

| 评测集 | 看什么 | 旧模型（47 个图标） | 规则版 | 新模型 |
| --- | --- | --- | --- | --- |
| `real_dev`，106 句，用来选阈值和补语料 | 图标对 | 50 | 79 | 106 |
|  | 给成墨滴 | 38 | | 0 |
| `real_holdout`，105 句，定稿后只看一次 | 图标对 | 56 | 89 | 100 |
|  | 给成墨滴 | 40 | | 1 |
|  | 位置和标注一字不差 | 总在句首 | | 75 |
| `dev_seg` 40 句 / `hard_cases` 18 句 | 分段全对 | 38 / 18 | | 38 / 18 |
| `holdout_seg`，40 句 | 分段全对 | 34 | | 35 |

断句（同一个 INT8 模型，`pause_min` 0.75，`close_min` 0.95）：

| 评测集 | 不补时就对 | 读对 | 断错位置 | 标点不同 | 漏断 |
| --- | --- | --- | --- | --- | --- |
| 生成语料留出的 700 句，训练时没学过 | 360 | 636 | 21 | 10 | 33 |
| `pause_dev`，手写 37 句，用来选阈值和补语料 | 17 | 31 | 0 | 2 | 4 |
| `pause_holdout`，手写 36 句，不用来调参 | 15 | 29 | 2 | 2 | 3 |

第一行是同样设置、留出这 700 句时的成绩（四个种子平均后，约在阈值 0.75 处）；发版用 `--final`，这 700 句也一起学。断错的例子：“想一下生日礼物送什么”读成“想一下生日礼物、送什么”。

位置没中的多数是同样自然的另一处，例如标的是“炖｜鸡汤”，模型放在“｜炖鸡汤”。模型给墨滴时不再用规则兜底：试过，“寄挂号信”会贴成医院，错的比对的多。

`holdout_seg` 第一次看是 33，里面有词被从中间切开（“床单”成了两件事）。原因在解码：没有开头标签、只是分区在中途变了，也会切一刀。现在只在标点后面才允许这样切，分区按多数算，所以这个集合不再算完全没看过。

规则层已知难例（适合做训练或评测数据）：

| 例子 | 现状 |
| --- | --- |
| 给妈妈打电话 | family 和 call 关键词等长，按词表顺序取 family |
| email Sarah about the budget | 取最长关键词，得 money 而不是 mail |
| 买花给妈妈 | family，而不是 gift / plant |
| 看《海街日记》 | 撞上“日记”得 write，规则不知道这是电影 |
| 一点 / 两点 / at 7 | 单独“一点”不当时间；不带上下午的 1–6 点按下午；英文 at 7 靠启发式 |
| Gym every Monday at 6 | 得 18:00，可能本意是早上 |
| 每周一次、每隔两周 | “每周一次”可能误读；“隔”按天是 N+1，其他单位是 max(2, N) |
| every weekday | 按每天处理 |
| 下周二前交报告 | 已处理：日期后的“前 / 之前 / 以前”切掉，但“前台、前端、前面”等保留（见 `deadline.keep`） |
| 给丽娜、小王买礼物 | 顿号连的人名不拆，顿号连的动作才拆 |
| salt and pepper | “and” 两边都不足两个词时不拆 |
| 记得、还有 出现在随记里 | 情绪句整句保留成随记，不拆 |
| 过去式复盘（昨天跑了步） | 仍当成待办，规则不区分时态 |
| 吧 结尾 vs 酒吧 | 靠 `trailKeep` 名单 |
| 先 vs 先生、再 vs 再见 | 前缀匹配，名单外的词可能被误切 |
| 英文冒号后的逗号列表 | 不变成子任务（中文顿号才变） |
| 随记里的时间 | 原样留在文字里，不设提醒 |
| 一个人说 urgent，但当天已有 3 条最重要 | 被上限挤到次重要 |

## 反过来：把一天收成一句话

`src/core/sentence.ts` 把当天所有任务连成一句，逐条加的和一句话整理出来的都算。连接的话是固定规则，不用模型：每件事都在，不添内容，同一天每次读起来都一样。

- 读法：最重要的是“今天想做：…”，次重要的是“别忘了…”，做完的是“…已经做完”。全部做完是“…都做完了，放晴了”。过去的日子说“没顾上…”。
- 每件事去掉标签、金额和顺延标记；用空格隔开的句尾时间提到前面（`预约牙医 周三` 读作“周三预约牙医”）；`@妈妈` 两边的空格收掉；最后补上该有的标点（见“断句”）。日记原文不改。
- 短的事连成一句。某件事自己带顿号时，分隔符换大一级，读的时候不会断错。
- 有一件事带逗号（包括断句补上的），或者平均超过 11 个字宽时，改成每件事一行，不再挤在一句里（`crowded`）。
- “今天想做”“别忘了”这些话跟着内容的语言走：英文界面里写的大多是中文，也用中文说。
- 已经移到别的日子的任务不算。子任务不写进句子。

整句用在分享面板（今天页右上角，或 <kbd>⌘⇧C</kbd>）。句子视图按“想做的 / 别忘了”分段排，共用每件事的读法、换行的规则和贴纸的位置。分享有三种（`src/app/share.ts`）：

| 方式 | 剪贴板里是什么 |
| --- | --- |
| 格式 | HTML 加纯文本：最重要的加粗，做完的划掉 |
| Emoji | 纯文本：开头是天气，emoji 插在它指的那个词前，做完的最前面是 ✅ |
| 图片 | PNG，也可以保存。画法见 `BRAND.md` 的“分享图” |
