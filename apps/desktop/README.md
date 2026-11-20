# desktop

MyGo 桌面应用。主界面是纯原生 UI（Go + `ui`），不写 HTML/CSS/JS；唯一 WebView 是 browser pane。

- MyGo 文档：https://mygo.run/zh/docs
- 契约：`docs/subsystems/desktop.md`
- 依赖：Go 1.27+；browser pane 在 Windows 需要 WebView2，Linux 需要 WebKitGTK
- 标识：`org.flooc.odela`；图标 `resources/icon.png`
- 界面默认中文；License Apache-2.0；遥测默认关
- CLI：`odela --skills` 暴露 pane/browser/files 命令，见 ADR-0005
- 状态：应用代码未开始；`mygo.json` 与图标已建立

创建后把 `dev` / `test` / `release` 接进根 `justfile`。
