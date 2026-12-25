<p align="center">
  <img src="design/brand/app-icon-1024.png" width="128" height="128" alt="Inkday 图标">
</p>

<h1 align="center">Inkday</h1>

<p align="center">一个安静的 macOS 日记应用。每天写下最重要的事，纯 Markdown，用 Git 同步。</p>

<p align="center"><a href="README.md">English</a></p>

![Inkday 今天页](docs/screenshots/today.png)

## 为什么

大多数待办应用希望你把一切都计划好。Inkday 每天只问一个问题：**今天最重要的事是什么？**
每天是一个 Markdown 文件，固定三部分：

- **最重要的事**：做完它们，今天就算过得好
- **次重要的事**：其他的事
- **随记**：想到什么写什么

应用里的其他东西都从这些文件里长出来：看板汇总各天进行中的事，`@` 过的人有自己的时间线，`#标签` 自动成为清单，
每做完一件最重要的事，窗外就亮一点。

你的日记就是一个装着 Markdown 的文件夹。Inkday 自动把每次改动提交到 Git；加上远端仓库后，它会替你存一份过去。
除非你设置远端，什么都不会离开你的 Mac。

## 功能

- **一天一页**，固定模板，任何编辑器都能打开
- **三种状态**：`[ ]` 待办、`[/]` 进行中、`[x]` 完成；<kbd>Tab</kbd> 建子任务；没做完的一键挪到明天
- **行内语法**：`@人`、`#标签`、`《作品》`、清单里的地点、时间、日期、`¥` 金额，都会高亮并被收集
- **看板、清单、联系人**都从日记推导，不需要额外维护
- **本机识别建议**（2.1 新增）：Mac 上的小模型找出没加 `@` 的人名，用虚线标出，点一下写成 `@名字`；选择不再提示就不会再出现。不联网、不上传，可在设置里关闭
- **随记编辑器**：类似 Typora，整篇是一个 Markdown 文档，可以跨行选中、复制、粘贴；标题、列表、复选框、引用和 LaTeX 公式（`$…$`、`$$…$$`）边写边渲染，复制出去就是纯 Markdown
- **Git 同步**：一停笔就存，再往你的仓库里放一份；断网时先存在本机，回网自己补上。电脑丢了，日记还在
- **翻回去**：每次保存是时间线上的一笔，拖着太阳走，那天的一句话就一点点变回当时的样子；可以只换回这一页，也可以整本换回
- **导出**：<kbd>⌘⇧E</kbd> 把一周、一个月、一年或全部日记写在一张挂在天空里的纸上，看着合适就存成 PDF，文字能搜；也能存成 Markdown
- **分享这一天**：<kbd>⌘⇧C</kbd> 把一天收成一句话，可以带格式复制、带 emoji 复制，或做成图片卡片（七种天空，默认是风暴）
- **默认一句话**：今天读起来是一句话，直接点就能勾掉；要逐条改时按 <kbd>L</kbd> 或点标题旁边的开关换成清单，放着不动会自己变回来
- **随手写，顺手记**：在随记里写到要做的事，下面会轻轻提一句，按 <kbd>⌘↵</kbd> 就从随记里挪到要做的事；不理它，它就只是一句话。随记放在下面还是旁边，在设置里选
- **做完有回应**：笔一口气划过去，贴纸翻成太阳，远处多亮一段灯；全部做完，雨就停了
- **窗外**：风暴里的椰树（默认）、盛夏的海、墙上的树影、雾里的水边、雪里的柿子树，天色跟着钟点从早晨走到深夜；也可以选没有照片的“留白”，或固定浅色、深色
- **一个月的窗外**：侧栏里的“全部日记”是一张月历，每一天是写它时窗外的样子，点一下就翻到那天
- **停下来**：两分钟没动，今天的事就变成窗前的一句话，清单也是，碰一下就回来；在设置里关掉，就什么都不会自己变
- **键盘优先**：<kbd>⌘K</kbd> 搜索，<kbd>J</kbd>/<kbd>K</kbd> 移动，<kbd>空格</kbd> 切换状态，<kbd>L</kbd> 切换一句话和清单，<kbd>?</kbd> 查看全部快捷键
- **中文和英文**界面

## 安装

1. 从 [最新版本](https://github.com/674019130/inkday/releases/latest) 下载 `Inkday_2.4.0_universal.dmg`。
2. 打开后把 **Inkday** 拖进 **应用程序**。
3. 应用暂未公证，第一次打开需要多一步：在“应用程序”里右键 Inkday 选 **打开**，或者运行：

   ```sh
   xattr -dr com.apple.quarantine /Applications/Inkday.app
   ```

Inkday 使用 Xcode 命令行工具自带的 `git`。如果这台 Mac 从没用过 Git，先运行一次 `xcode-select --install`。

## 开始使用

1. 打开 Inkday，选一个文件夹放日记（空文件夹也行，Inkday 会把它变成 Git 仓库），也可以先看看示例日记。
2. 写下今天最重要的事。按 <kbd>N</kbd> 新建，按 <kbd>空格</kbd> 切换状态。
3. 想在别处也留一份：建一个空的私有仓库（GitHub、Gitea 或任何支持 SSH 的 Git 服务），把 SSH 地址填到
   **设置 → 远端仓库**。Inkday 会先试一下地址通不通；如果谁都能看到这个仓库，会先提醒你。它用你 Mac 上已有的 SSH 钥匙。

## 文件格式

完整说明见 [docs/VAULT_FORMAT.md](docs/VAULT_FORMAT.md)。Inkday 不认识的内容会原样保留。

## 从源码构建

需要 Node.js 20+、Rust 1.92+ 和 Xcode 命令行工具。

```sh
git clone https://github.com/674019130/inkday.git
cd inkday
npm install
npm run tauri dev       # 运行
npm run tauri build     # 打包 Inkday.app 和 .dmg
```

`npm run release:mac` 生成 Apple Silicon 和 Intel 通用应用与磁盘映像。[原生识别引擎](docs/ML_2.1.md) 在两种芯片上都能运行，资源随应用打包。其中 ONNX Runtime 动态库不放进 Git：`npm run tauri dev` 和 `npm run tauri build` 第一次运行时会从微软官方发布页下载并校验哈希（也可以单独运行 `npm run fetch:ort`，比如在 `cargo test` 之前）。第三方声明见 [SOURCES.md](src-tauri/resources/ml/SOURCES.md)。

## 路线图

- 公证签名的安装包

## 许可

[MIT](LICENSE)。图标和贴纸为 Inkday 自绘，随项目同一许可发布；窗外和分享图里的画面由 AI 生图后修整；公式渲染使用 [KaTeX](https://katex.org)（MIT）。
