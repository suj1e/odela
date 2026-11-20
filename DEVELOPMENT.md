# 本地开发

## 依赖

| 工具 | 版本 | 用途 |
| --- | --- | --- |
| Go | 1.27+ | 全部应用；MyGo 的最低要求 |
| Bun | 最新 | desktop 的 Web 前端；只用原生 UI 时不需要 |
| just | 最新 | 唯一命令入口 |
| gh | 最新 | PR、发布、`just status` |

MyGo 桌面端不使用 cgo，不需要 C 工具链。手机端是例外：iOS 用 Xcode 的 clang 链接，Android 用 NDK 构建，两者都需要 cgo。装好 MyGo CLI 后运行 `mygo doctor` 检查环境。

## 命令

| 命令 | 作用 |
| --- | --- |
| `just check` | 文档结构与链接、`AGENTS.md` 行数、源文件布局；有 Go 代码后追加 `go vet` / `go test` |
| `just status` | 当前分支、未发布提交数、开放 issue |

`dev` / `test` / `release` 在第一个应用落地时加入 justfile，避免现在出现空转命令。

## 平台要求

- macOS 12+：网页窗口用系统 WKWebView；原生 UI 用 Metal。
- Windows 10/11：网页窗口需要 WebView2 Runtime；原生 UI 用 Direct3D 11。
- Linux（x64/arm64）：网页窗口需要 GTK 3 + WebKitGTK 4.1；原生 UI 只需 GTK 3。

细节以 MyGo 文档为准：https://mygo.run/zh/docs

## 多应用结构

每个 `apps/<app>` 是独立构建单元。共享代码先提炼成独立 Go 包或写进 `contracts/`，不要在应用之间用相对路径互相引源码。
