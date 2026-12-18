# Inkday vault format

A vault is a plain folder (usually a Git repository). Markdown is the only source of truth;
everything the app shows is derived from these files and can be rebuilt at any time.

```
<vault>/
  journal/2026-12-14.md      one file per day
  people/leo.md              one file per person (front matter + note)
  people/avatars/leo.jpg     optional avatar, 256×256
  lists/works.md             books / films / music / games you track
  lists/places.md            places you want to go
  .inkday/projects.md        registered projects (names the journal keeps repeating)
  .inkday/ignored.md         names that are not people: no suggestions, no automatic contact
```

## Day file

```markdown
# 2026-12-14

## 最重要的事
- [/] 发布 Inkday 0.3 #工作
  - [x] 整理 changelog
  - [ ] 推到 inkday/inkday
- [ ] 和 @Leo @Mia 过一遍 Q1 计划 14:00
- [ ] 跑步 5 公里 #健康 ↩12-13

## 次重要的事
- [ ] 预约牙医 周三
- [x] 买咖啡豆 ¥98

## 随记
晚上下雨，没去跑步。@Leo 推荐了《海街日记》。
```

- Section headings (case-insensitive, either language):
  - first: `最重要的事` | `Most important`
  - second: `次重要的事` | `Also`
  - notes: `随记` | `Notes`
- Task states: `[ ]` todo · `[/]` in progress · `[x]` (or `[X]`) done.
- Sub-tasks are indented by 2+ spaces (or a tab) under a task. One level only.
- Anything the parser does not understand (text before the first section, unknown `##`
  sections, non-task lines inside a task section) is preserved verbatim on save.
- A day with no tasks and no notes is not written to disk.
- New files use the app language for headings; existing files keep theirs.

## Inline syntax (explicit only, nothing is guessed)

| Write | Means |
| --- | --- |
| `@Leo` | a person (matched by name or alias in `people/`) |
| `#工作` | a tag; every tag in use is a list |
| `《海街日记》` | a work; its kind comes from `lists/works.md`, default book |
| `Zen` | a project, only if registered in `.inkday/projects.md` (word boundary, case-insensitive for Latin) |
| a place name | a place, only if listed in `lists/places.md` |
| `14:00` | a time |
| `周三` `明天` `12/16` | a date |
| `¥98` | money; a task with money is a shopping item |
| `↩12-13` | carried over from that day |
| `$e^{i\pi}+1=0$` | inline LaTeX (notes only) |

Notes also support `#`/`##`/`###` headings, `-` and `1.` lists, `- [ ]`/`- [/]`/`- [x]` checkboxes,
`>` quotes, `---`, fenced code, `**bold**`, `*italic*`, `` `code` ``, `[text](url)` and bare URLs.
The notes editor writes a blank line between paragraphs (<kbd>Enter</kbd>) and a plain newline for a line
break inside one (<kbd>Shift</kbd>+<kbd>Enter</kbd>); backslashes are never added or removed.

## People: `people/<id>.md`

Every `@name` in the journal has a contact file. When a task is saved, the notes lose focus,
the journal opens or a sync pulls changes, the app writes a file for each `@name` that has none
(one undoable step, with a short notice). Matching ignores case: `@JASON` is `jason`.

A name that differs from a contact only by spacing or punctuation (`@zhoulin`, `@zhou-lin`), or that
is one word of a multi-word contact (`@zhou` next to `zhou lin`), is not filed automatically. It is
underlined in the text and listed at the top of People, where the user picks **Same person** (the
spelling becomes an alias) or **New contact**. The journal text never changes.

Deleting a contact whose name is still written in the journal adds that name to
`.inkday/ignored.md`, so it is not filed again. Undo removes it.
```markdown
---
name: Leo
aliases: [李昂]
org: Inkday · 设计
birthday: 03-21
tags: [同事]
avatar: avatars/leo.jpg
---
喜欢是枝裕和，冬天总推荐电影。
```

## Works: `lists/works.md`

```markdown
## 书
- [/] 置身事内 · 兰小欢
- [x] 长安的荔枝 · 马伯庸
## 影
- [ ] 海街日记 · 是枝裕和 · 2015
## 歌
## 游戏
```
English headings `Books` / `Films` / `Music` / `Games` are accepted too.

## Places: `lists/places.md`

```markdown
- [ ] 良渚博物院
- [x] 西溪湿地
```

## Recognizer suggestions (nothing is guessed into the files)

On the desktop app, a local recognizer underlines person names it finds in plain
task text. Suggestions live only in the display: nothing is written to the vault,
and they never appear in the Records index or exports.

- **Confirm** writes the suggestion into the line as explicit syntax
  (`和 Sophia 吃饭` → `和 @Sophia 吃饭`); a multi-word name also becomes a
  contact file under `people/`.
- **Ignore** appends the name to `.inkday/ignored.md`:

  ```markdown
  # 不再提示的识别建议 / Suggestions to skip

  - Apple
  - Notion
  ```

  Hand-edited entries work too; matching ignores case. Deleting a line (or the
  whole file) makes the name suggestible again. Both actions can be undone.

### Carrying unfinished tasks

When a task is carried into today, the source checkbox retains its state and
ends with a reserved Markdown comment, for example
`- [/] Draft <!--inkday:forwarded=2026-12-15-->`. The date records the handoff,
even if the new task later moves. The source remains in the journal as a
read-only snapshot. Only the new task is actionable. Undo restores both days.
Older plain-text ↩ marks are preserved without guessing which entries match.
