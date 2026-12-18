<p align="center">
  <img src="design/icon/inkday-sky-1024.png" width="128" height="128" alt="Inkday 图标">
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
做完最重要的事，页面的天气会变好。

你的日记就是一个装着 Markdown 的文件夹。Inkday 自动把每次改动提交到 Git；加上远端仓库后，它会替你拉取和推送。
除非你设置远端，什么都不会离开你的 Mac。

## 功能

- **一天一页**，固定模板，任何编辑器都能打开
- **三种状态**：`[ ]` 待办、`[/]` 进行中、`[x]` 完成；<kbd>Tab</kbd> 建子任务；没做完的一键挪到明天
- **行内语法**：`@人`、`#标签`、`《作品》`、时间、日期、`¥` 金额、登记过的项目名，都会高亮并被收集
- **看板、清单、联系人、项目**都从日记推导，不需要额外维护
- **本机识别建议**（2.1 新增）：Mac 上的小模型找出没加 `@` 的人名，用虚线标出，点一下写成 `@名字`；选择不再提示就不会再出现。不联网、不上传，可在设置里关闭
- **随记编辑器**：类似 Typora，整篇是一个 Markdown 文档，可以跨行选中、复制、粘贴；标题、列表、复选框、引用和 LaTeX 公式（`$…$`、`$$…$$`）边写边渲染，复制出去就是纯 Markdown
- **Git 同步**：自动提交，离线可用；两台 Mac 改了同一天时，让你选保留哪边
- **历史**：浏览过去的提交，恢复任意版本
- **天气主题**：默认、盛夏、雨后，各有浅色和深色
- **键盘优先**：<kbd>⌘K</kbd> 搜索，<kbd>J</kbd>/<kbd>K</kbd> 移动，<kbd>空格</kbd> 切换状态，<kbd>?</kbd> 查看全部快捷键
- **中文和英文**界面

## 安装

1. 从 [最新版本](https://github.com/674019130/inkday/releases/latest) 下载 `Inkday_2.2.2_universal.dmg`。
2. 打开后把 **Inkday** 拖进 **应用程序**。
3. 应用暂未公证，第一次打开需要多一步：在“应用程序”里右键 Inkday 选 **打开**，或者运行：

   ```sh
   xattr -dr com.apple.quarantine /Applications/Inkday.app
   ```

Inkday 使用 Xcode 命令行工具自带的 `git`。如果这台 Mac 从没用过 Git，先运行一次 `xcode-select --install`。

## 开始使用

1. 打开 Inkday，选一个文件夹放日记（空文件夹也行，Inkday 会把它变成 Git 仓库），也可以先看看示例日记。
2. 写下今天最重要的事。按 <kbd>N</kbd> 新建，按 <kbd>空格</kbd> 切换状态。
3. 想在多台 Mac 间同步：建一个空的私有仓库（GitHub、Gitea 或任何支持 SSH 的 Git 服务），把 SSH 地址填到
   **设置 → 远端仓库**。Inkday 用你 Mac 上已有的 SSH 钥匙。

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

[MIT](LICENSE)。图标为 Inkday 自绘，随项目同一许可发布；公式渲染使用 [KaTeX](https://katex.org)（MIT）。
