# 0022 背景材质与玻璃表面

## 背景

桌面端需要支持“桌面透光”和自定义背景图，但纯 alpha=0 会让文字压在壁纸和复杂图片上不可读；自绘玻璃、模糊或透明窗口还会偏离平台行为。

## 决策

- 背景和主题分开：light/dark 与 accent 是主题；背景来源是独立设置。
- 背景来源：`native`（系统材质）、`ambient`（内置低对比氛围）、`image`（受管理的本地图片）。
- 视觉预设：`frosted`、`cinematic`、`airy`，统一控制玻璃模糊、scrim 和表面不透明度。
- Windows 使用 Electron 的 `backgroundMaterial`（Mica/Acrylic）；macOS 使用 `vibrancy`；Linux 使用 CSS fallback。
- 玻璃表面使用 Chromium 的 `backdrop-filter` 和语义 token；不引入 Pixi、Three.js、shader 或自绘透明层。
- 自定义图片由 main 进程复制到 `userData/backgrounds/<id>/`，设置只保存 id/相对文件；renderer 通过 `odela-background://` 读取，不持有任意文件路径。
- 图片支持 PNG/JPEG、替换、删除和恢复默认；启动时图片缺失必须显式处理，不静默回退。
- 第一版只做全局背景，不做 per-project、在线 URL、轮播或动态壁纸。
- 不默认暴露纯全透明；表面不透明度到 0 是可用的高级状态，但要有可读性警告。

## 取舍

系统材质在平台间不一致，Linux/Windows 10 需要 CSS fallback；自定义图片由 app 管理会增加一次复制和清理，但不会因用户移动原图而丢失。
