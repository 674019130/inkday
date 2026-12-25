<p align="center">
  <img src="design/brand/app-icon-1024.png" width="128" height="128" alt="Inkday icon">
</p>

<h1 align="center">Inkday</h1>

<p align="center">
  A calm daily journal for macOS. Write down what matters most today, in plain Markdown, synced with Git.
</p>

<p align="center">
  <a href="https://github.com/674019130/inkday/releases/latest"><img alt="Release" src="https://img.shields.io/github/v/release/674019130/inkday?color=2f6bdf"></a>
  <a href="https://github.com/674019130/inkday/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/674019130/inkday/ci.yml?branch=main&label=CI"></a>
  <img alt="macOS 13+" src="https://img.shields.io/badge/macOS-13%2B-black?logo=apple">
  <img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-24c8db?logo=tauri&logoColor=white">
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-green"></a>
</p>

<p align="center"><a href="README.zh-CN.md">中文说明</a></p>

![Inkday, today page](docs/screenshots/today.png)

## Why

Most to-do apps want you to plan everything. Inkday asks one question each morning: *what matters most today?*
Every day is one Markdown file with the same three parts:

- **Most important**: the one to three things that make today a good day
- **Also**: everything else
- **Notes**: whatever is on your mind

The rest of the app is built from those files. A board shows what is in progress across days, people you `@mention` get
a timeline, `#tags` become lists, and each most important thing you finish brings a little more light outside the window.

Your journal is a folder of Markdown files. Inkday commits every change to Git and, if you add a remote, keeps
a copy there for you. Nothing leaves your Mac unless you point it at a remote.

## Features

- **One page per day** with a fixed template, written in Markdown you can open in any editor
- **Three task states**: `[ ]` to do, `[/]` doing, `[x]` done; sub-tasks with <kbd>Tab</kbd>; carry unfinished tasks to tomorrow
- **Inline syntax**: `@people`, `#tags`, `《works》`, listed places, times, dates and `¥` amounts are highlighted and collected
- **Board, lists and people** are all derived from the journal, so there is nothing extra to maintain
- **On-device suggestions** (new in 2.1): a small model on your Mac finds names you wrote without `@`, underlines them, and turns one into `@name` with a click. Skip a name and it stays quiet. Nothing is sent anywhere, and Settings turns it off
- **Notes editor** in the spirit of Typora: one Markdown document you can select, copy and paste across freely; headings, lists, checkboxes, quotes and LaTeX math (`$…$`, `$$…$$`) render as you type, and copying out gives plain Markdown
- **Git sync** that saves when you pause and puts a copy in your own repository. Offline, it waits on your Mac and catches up by itself. Lose the Mac, keep the journal
- **Going back**: every save is a stroke on a line of days. Drag the sun along it and the sentence of that day turns back into what it was. Bring back that page or the whole journal
- **Export**: <kbd>⌘⇧E</kbd> writes a week, a month, a year or everything on a sheet of paper hanging in the sky. Save it as a PDF with text you can search, or as Markdown
- **Share a day**: <kbd>⌘⇧C</kbd> turns the whole day into one sentence and copies it as formatted text, with emoji, or as a picture card with seven skies, a storm by default
- **A sentence by default**: today reads as one sentence, and clicking a part of it ticks it off. Press <kbd>L</kbd>, or use the switch beside the heading, for a list when you want to edit line by line; left alone, it turns back
- **Write first, sort later**: mention something to do in a note and a quiet hint appears below it. <kbd>⌘↵</kbd> moves it out of the note and into the things to do; ignore it and it stays a sentence. Notes go below or beside, as you choose in Settings
- **Finishing answers back**: the pen crosses the words in one stroke, the sticker turns into a sun and more lights come on across the water. Finish everything and the rain stops
- **A view outside**: palms in a storm (the default), a midsummer sea, leaf shadows on a wall, a misty lakeside and a persimmon tree in the snow, each with light that follows the clock from morning to deep night. A plain theme without photos, and a fixed light or dark look, are there too
- **A month of windows**: All days is a calendar where each day shows what was outside while you wrote it. Click one to open it
- **Pausing**: after two still minutes, today becomes one sentence by the window, and so does a list. Touch anything to come back. Turn it off in Settings and nothing changes by itself
- **Keyboard first**: <kbd>⌘K</kbd> search, <kbd>J</kbd>/<kbd>K</kbd> to move, <kbd>Space</kbd> to change state, <kbd>L</kbd> for sentence or list, <kbd>?</kbd> for every shortcut
- **Chinese and English** interface

<table>
  <tr>
    <td><img src="docs/screenshots/board.png" alt="Board"></td>
    <td><img src="docs/screenshots/people.png" alt="People"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/sync.png" alt="Sync and history"></td>
    <td><img src="docs/screenshots/dark.png" alt="Dark mode"></td>
  </tr>
</table>

## Install

1. Download `Inkday_2.4.0_universal.dmg` from the [latest release](https://github.com/674019130/inkday/releases/latest).
2. Open it and drag **Inkday** into **Applications**.
3. The app is not notarized yet, so the first launch needs one extra step. Either right-click Inkday in Applications and
   choose **Open**, or run:

   ```sh
   xattr -dr com.apple.quarantine /Applications/Inkday.app
   ```

Inkday uses the `git` that ships with the Xcode Command Line Tools. If you have never used Git on this Mac, run
`xcode-select --install` once.

## Getting started

1. Launch Inkday and choose a folder for your journal. An empty folder is fine; Inkday turns it into a Git repository.
   You can also look at a sample journal first.
2. Write today's most important things. Press <kbd>N</kbd> to add a task and <kbd>Space</kbd> to move it through its states.
3. To keep a copy elsewhere, create an empty private repository (GitHub, Gitea, anything that speaks Git over SSH) and paste
   its SSH URL into **Settings → Remote**. Inkday tries the address first, and warns you if anyone could read it. It uses
   the SSH keys already set up on your Mac.

## Your files

A journal folder looks like this:

```
journal/2026-12-14.md     one file per day
people/leo.md             one file per person
lists/works.md            books, films, music, games
lists/places.md           places you want to go
```

And a day looks like this:

```markdown
# 2026-12-14

## Most important
- [/] Ship Inkday 1.0 #work
  - [x] Write the changelog
- [ ] Plan Q1 with @Leo 14:00

## Also
- [x] Coffee beans ¥98

## Notes
Rain in the evening. @Leo recommended 《Our Little Sister》.
```

The full format is in [docs/VAULT_FORMAT.md](docs/VAULT_FORMAT.md). Inkday keeps anything it does not understand exactly
as you wrote it.

## Build from source

You need Node.js 20+, Rust 1.92+ and the Xcode Command Line Tools.

```sh
git clone https://github.com/674019130/inkday.git
cd inkday
npm install
npm run tauri dev       # run the app
npm run tauri build     # build Inkday.app and a .dmg
```

Run `npm run release:mac` for the universal macOS app and disk image. The [native entity engine](docs/ML_2.1.md) runs on both Apple Silicon and Intel with resources bundled in the app. Its ONNX Runtime library is not kept in Git: `npm run tauri dev` and `npm run tauri build` fetch Microsoft's official release on first use and check its hash (`npm run fetch:ort` does it on its own, for example before `cargo test`). Third-party notices are in [SOURCES.md](src-tauri/resources/ml/SOURCES.md).

`npm run dev` starts only the web UI on http://localhost:5199 with an in-memory sample journal, which is handy for UI work.

Checks:

```sh
npm run typecheck && npm run lint && npm test
cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
```

### Project layout

```
src/core        Markdown parsing, inline syntax, derived views (pure TypeScript, unit tested)
src/app         app state, actions, undo, Git sync scheduling
src/ui          React components and pages
src/backend     the bridge to the Rust side, plus an in-memory backend for the browser
src-tauri       Rust: vault files, file watching, Git, the on-device entity engine (src/ml)
design/brand    logo, wordmark, app icon and social card (rules in docs/BRAND.md)
```

## Roadmap

- Notarized builds

## License

[MIT](LICENSE). Icons and stickers are drawn for Inkday and ship under the same license. The views outside
and on picture cards were made with an AI image model and edited for the app. Math rendering by
[KaTeX](https://katex.org) (MIT).
