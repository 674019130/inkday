# 项目页（2026-12-22 归档）

原因：Inkday 取消了“项目”这个概念。登记名字、单独一页、看板筛选、行内高亮和记录分类都一起去掉，日记里只剩人、标签、作品、地点这几种能自己写出来的东西。想把一类事归到一起，写 `#标签` 就行。

- `Project.tsx`：原 `src/ui/pages/Project.tsx`
- `project.css`：原 `src/styles/project.css`

相关的数据读写在同一次改动里从 `src/core`、`src/app` 和 `src-tauri/src/ml` 移除，可从 git 历史（`f9bdb88` 及更早）找回。

用户文件夹里已有的 `.inkday/projects.md` 不会被改写或删除。应用只从里面读名字，避免识别器把旧项目名当成人名提示。

这里的文件不参与构建。
