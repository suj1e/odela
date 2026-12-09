# 本地开发

## 依赖

| 工具 | 版本 | 用途 |
| --- | --- | --- |
| Go | 1.27.4 | `apps/core` 与 `apps/cli`；`.mise.toml` 已固定 |
| Node | 22.12+ | electron-vite、Vite、`scripts/` 的文档/契约/布局校验 |
| pnpm | 11 | desktop 依赖、构建与测试；配置见下 |
| Electron | 45（随依赖安装） | 桌面运行时；自带 Node 24，不用于本机工具链 |
| just | 最新 | 唯一命令入口 |
| gh | 最新 | PR、发布、`just status` |

桌面端不需要全局 Electron 或 `electron` CLI；`pnpm --dir apps/desktop <script>` 即可。Go 侧不使用 cgo。终端 pane 用 `node-pty`，原生构建由 pnpm 的 `onlyBuiltDependencies` 放行。

## 本机工具链

- 一律用 mise 装：`mise use -g <tool>@<ver>`。不要手放二进制进 `mise/installs/<tool>/<ver>/bin`，升级即丢；Go / Node / gopls 都走这里。
- desktop 的 pnpm 设置写在 `apps/desktop/pnpm-workspace.yaml`：`nodeLinker: hoisted`，`onlyBuiltDependencies` / `allowBuilds` 列出需要原生构建的包（electron、electron-winstaller、node-pty）。不要另建 `.npmrc`。
- `just doctor` 检查 Go、Node、pnpm、just、gh 与平台依赖。
- LSP：Go 用 `gopls`，TS 用仓库的 `tsconfig.json`。本地 agent 的 LSP 解析按 cwd 找 `rootMarkers`；仓库内的 LSP 配置指向 `apps/core/go.mod`、`apps/cli/go.mod` 与 `apps/desktop/tsconfig.json`（本仓库不用 `go.work`，见 `scripts/contracts.mjs`）。改完跑 `lsp reload`，再用 `lsp definition` 验跨文件命中。
- 浏览器：本地 agent 自带无头引擎可直接驱动；要驱动本机 Chrome，使用现有的 relay 扩展并在 `chrome://extensions` 打开开发者模式加载一次。

## 命令

| 命令 | 作用 |
| --- | --- |
| `just doctor` | 检查 Go、Node、pnpm、just、gh 与平台依赖 |
| `just fmt` | 格式化 Go module；renderer 格式化由后续 formatter recipe 接管 |
| `just check` | 唯一门禁：文档/布局/受保护组件 hash/状态断言 → 契约 drift → Go vet/test → desktop typecheck/test → 退役名称扫描 |
| `just check-docs` | 检查必需文件、相对链接、ADR 命名、`AGENTS.md` 行数 |
| `just check-layout` | 机检文件行数、垃圾场目录、`package main` 位置 |
| `just check-components` | 校验受保护的 shadcn/AI Elements 组件与 `apps/desktop/components.lock.json` 的 sha256 一致 |
| `just check-doc-state` | 状态表与代码事实、文档命令与 justfile、control 命令数一致 |
| `just contracts` | 生成 `contracts/` 的 Go 与 TypeScript 类型 |
| `just check-go` | 各 Go module 的 vet/test |
| `just check-desktop` | desktop 的 typecheck 与单测 |
| `just test` | Go 单测 + Electron 单测；不依赖真实模型 |
| `just build` | 编译 core + CLI + desktop（本机平台） |
| `just package` | 三平台安装包 + SHA256SUMS（macOS ad-hoc 签名，未公证）；不发布 |
| `just release-check` | 校验版本、产物、校验值；不发布 |
| `just e2e` | core + fake harness 的脚本化端到端 |
| `just support` | 生成本地支持包；不含令牌、transcript、native session |
| `just dev` | 启动 desktop（当前是 `dev-desktop` 的别名） |
| `just dev-core` | 运行 core |
| `just dev-desktop` | 用 electron-vite 热重载运行 desktop |
| `just status` | 当前分支、未发布提交数、开放 issue |

desktop 内部脚本：`pnpm --dir apps/desktop dev`、`typecheck`、`test`、`build`、`package`。`just dev` 当前只启动 desktop（`dev-desktop` 别名）；core 另用 `just dev-core` 起。网站是独立仓库 `suj1e/odela-website`，不在本仓库的 justfile 里。

## 平台要求

- macOS 12+、Windows 10/11、Linux（x64/arm64）：Electron 45 自带 Chromium 与 Node；browser pane 不需要系统 WebView2 / WebKitGTK。
- Linux 需要 GTK 3 与常见桌面库；终端 pane 需要可用的 PTY。
- macOS 安装包为 ad-hoc 签名、未公证，首次打开需在「系统设置 → 隐私与安全性」放行；Windows 安装包未签名，SmartScreen 会警告。

细节以 Electron 官方文档为准：https://www.electronjs.org/docs/latest/

## Windows 开发身份

- dev 运行使用 AUMID `org.flooc.odela.dev`，安装版使用 `org.flooc.odela`。不要把 dev 窗口固定到开始菜单或任务栏。
- 如果任务栏把安装版显示成 “Electron” 或 Electron 图标，删除 `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Electron.lnk` 后重启 Explorer；这是 dev 快捷方式与生产 AUMID 冲突导致的。

## 多应用结构

`apps/desktop` 是 pnpm 工程（Electron 主进程 / preload / renderer / utility / shared）；`apps/core` 与 `apps/cli` 各自有 `go.mod`，不共享 Go 包。跨端协议写在 `contracts/`，TS 生成到 `apps/desktop/src/shared/protocol`，Go 生成到各 module 的 `internal/protocol`，不在应用之间用相对路径引源码。
