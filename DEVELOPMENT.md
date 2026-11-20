# 本地开发

## 依赖

| 工具 | 版本 | 用途 |
| --- | --- | --- |
| Go | 1.27+ | 全部应用；MyGo 的最低要求 |
| just | 最新 | 唯一命令入口 |
| gh | 最新 | PR、发布、`just status` |

原生 UI 不需要 Bun、Vite 或任何前端构建。装好 MyGo CLI 后运行 `mygo doctor` 检查环境。桌面端不使用 cgo；iOS / Android 是例外：iOS 用 Xcode 的 clang 链接，Android 用 NDK 构建，两者都需要 cgo。

## 命令

| 命令 | 作用 |
| --- | --- |
| `just check` | 文档结构与链接、`AGENTS.md` 行数、源文件布局、Go module vet/test；没有 `go.mod` 时跳过 Go |
| `just status` | 当前分支、未发布提交数、开放 issue |

`dev` / `test` / `contracts` 按 `docs/milestones/m1.md` 的 Wave 顺序加入，避免空转 recipe。`website/` 是 M1 交付的一部分，但走独立的 `just site-*`，不进入 Go 的 `just check`；`just release-check` 必须包含 `site-check`。

## 平台要求

- macOS 12+：原生 UI 用 Metal；browser pane 用系统 WKWebView。
- Windows 10/11：原生 UI 用 Direct3D 11；browser pane 需要 WebView2 Runtime。
- Linux（x64/arm64）：原生 UI 需要 GTK 3 + OpenGL；browser pane 还需要 WebKitGTK 4.1。

细节以 MyGo 文档为准：https://mygo.run/zh/docs

## 多应用结构

每个 `apps/<app>` 是独立构建单元，各自有 `go.mod`；不共享 Go 包。跨端协议写在 `contracts/`，生成到各 app 的 `internal/protocol/`，不在应用之间用相对路径引源码。
