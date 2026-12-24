# 旧应用图标（2026-12-22 归档）

原因：Inkday 有了自己的品牌标志，应用图标改用新的娃娃（`design/brand/app-icon.svg`）。旧图标画了云、光束、星光、雨丝和领巾，缩到 32 像素以下时细节糊在一起，也没有能单独拿出来用的标志。

- `source/`：原 `design/icon/`，含当时用的 `inkday-sky` 和更早的 `inkday`、`inkday-dawn`、`inkday-weather`
- `generated/`：原 `src-tauri/icons/`，由 `inkday-sky-1024.png` 生成

想换回旧图标：`npm run tauri icon archive/2026-12-22-icons/source/inkday-sky-1024.png`。
