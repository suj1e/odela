# 0002 桌面端采用 MyGo

- 日期：2026-11-20
- 状态：已采纳

## 背景

桌面端需要覆盖 macOS / Windows / Linux，业务逻辑用 Go，同时要支持网页界面与原生 UI，并尽量降低构建与分发成本。

## 选项

1. MyGo：Go 1.27+，不使用 cgo；webview 与原生 UI 可混合；内置菜单、托盘、更新、移动端。
2. Electron / Tauri：生态大，但业务逻辑与 Go 分离，或额外引入 Rust 工具链。
3. 纯 Go 原生窗口库：包体小，但缺少 webview、更新、移动端的一体化能力。

## 结论

选 1。桌面端就是一个 MyGo 应用；MyGo 作为依赖使用，不 fork。

文档：https://mygo.run/zh/docs

## 复审条件

- MyGo 不再满足目标平台或分发要求。
- 关键 API 长期不修，或升级阻塞发布。
- 构建产物体积持续超出预算。

## 后果

- 桌面端不使用 cgo；iOS/Android 是例外，需要 Xcode / NDK 与 cgo。
- 桌面端能力受 MyGo 插件生态约束。
- MyGo 支持混用；本项目选择纯原生 shell，browser pane 例外，见 ADR-0004。
