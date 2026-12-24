# 旧天空的模糊版（2026-12-23 归档）

原因：盛夏和雨后换了新照片（`src/assets/sky/summer-sea-*`、`rain-town-*`），应用背景不再用旧照片，它们的 384×256 模糊版也就没有地方用了。

旧照片的清晰版还在 `src/assets/sky/`（`summer-day.jpg`、`summer-night.jpg`、`rain-day*.jpg`、`rain-night*.jpg`），分享图和 `design/brand/social.html` 仍在用。

想换回旧背景：把这里的文件放回 `src/assets/sky/`，再把 `src/ui/Backdrop.tsx` 和 `src/styles/shell.css` 里的文件名改回来。
