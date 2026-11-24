# 本地开发

## 依赖

| 工具 | 版本 | 用途 |
| --- | --- | --- |
| Go | 1.27.4 | 全部应用；`.mise.toml` 已固定，MyGo v0.10.0 要求 1.27.3+ |
| MyGo CLI | 0.10.0 | 开发、构建、打包；`go tool mygo`（`apps/desktop/go.mod` 的 tool 指令，无需全局安装） |
| Node | 22+ | `scripts/` 的文档、契约与布局校验 |
| just | 最新 | 唯一命令入口 |
| gh | 最新 | PR、发布、`just status` |

原生 UI 不需要 Bun、Vite 或任何前端构建。`mise exec -- just doctor` 会检查 Go、MyGo、Node、just、gh 与平台依赖。桌面端不使用 cgo；iOS / Android 是例外：iOS 用 Xcode 的 clang 链接，Android 用 NDK 构建，两者都需要 cgo。

## 本机工具链

- 一律用 mise 装：`mise use -g <tool>@<ver>`。不要手放二进制进 `mise/installs/<tool>/<ver>/bin`，升级即丢；Go / Node / bun / gopls 都走这里。
- `mygo` 不进全局 PATH，用 `go tool mygo`（`apps/desktop/go.mod` 的 tool 指令）。`just doctor` 与 `scripts/package.mjs` 已按此写。
- omp 的 LSP 解析不走 mise shim，且只按 cwd 找 `rootMarkers`：用户级 `~/.omp/agent/lsp.json` 给 `gopls` 绝对路径，仓库 `.omp/lsp.json` 指向 `apps/desktop/go.mod`、`apps/core/go.mod`（本仓库不用 `go.work`，见 `scripts/contracts.mjs`）。改完跑 `lsp reload`，再用 `lsp definition` 验跨文件命中，别只看“无报错”。
- `omp ps` 里 `exited` / `failed` 的单元没有删除命令：`taskkill /F /PID <daemon pid>` → 删 `~/.omp/run/daemon/units/<uuid>`、`services/<env>/<key>` 与 `units` 表对应行 → `omp ps` 冷启动。只删库不重启无效，daemon 会从内存回读。
- 浏览器：omp 自带无头引擎可直接驱动；要驱动本机 Chrome，需一次性在 `chrome://extensions` 打开开发者模式并加载 `~/.omp/browser-relay/extension`，之后 relay 自动同步；`omp config set browser.relay true` 才会默认用它。

## 命令

| 命令 | 作用 |
| --- | --- |
| `just doctor` | 检查 Go、MyGo CLI、Node、just、gh 与平台依赖 |
| `just fmt` | 格式化各 Go module |
| `just check` | 文档结构与链接、`AGENTS.md` 行数、源文件布局、状态断言（应用状态 / 命令数 / 已修复结论）、契约 drift、Go module vet/test |
| `just check-doc-state` | 单独跑状态断言：README 与 apps/README 应用状态、`just` recipe、control 命令数、已修复问题的残留说法 |
| `just contracts` | 生成 `contracts/` 的 Go 类型 |
| `just test` | 各 Go module 的 vet/test |
| `just build` | 编译 core + desktop（本机平台） |
| `just e2e` | core + fake harness 的脚本化端到端（含 core 重启 resume） |
| `just package` | 三平台未签名安装包 + SHA256SUMS；不发布 |
| `just release-check` | 校验版本、产物、校验值；不发布 |
| `just support` | 生成本地支持包；不含令牌、transcript、native session |
| `just dev-core` | 运行 core |
| `just dev-desktop` | 用 MyGo 热重载运行 desktop |
| `just status` | 当前分支、未发布提交数、开放 issue |

`just dev`（同时起 core + desktop）还没落地，目前用 `just dev-core` / `just dev-desktop` 分开起。网站是独立仓库 `suj1e/odela-website`，不在本仓库的 justfile 里；M1 发布检查确认 `odela.beer` 已部署。

## 平台要求

- macOS 12+：原生 UI 用 Metal；browser pane 用系统 WKWebView。
- Windows 10/11：原生 UI 用 Direct3D 11；browser pane 需要 WebView2 Runtime。
- Linux（x64/arm64）：原生 UI 需要 GTK 3 + OpenGL；browser pane 还需要 WebKitGTK 4.1。

细节以 MyGo 文档为准：https://mygo.run/zh/docs

## 多应用结构

每个 `apps/<app>` 是独立构建单元，各自有 `go.mod`；不共享 Go 包。跨端协议写在 `contracts/`，生成到各 app 的 `internal/protocol/`，不在应用之间用相对路径引源码。
