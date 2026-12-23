# 本地开发

## 依赖

| 工具 | 版本 | 用途 |
| --- | --- | --- |
| Go | 1.27.4 | `apps/core`（`odelad`）与 `apps/cli`（`odela`） |
| Node | 22.12+ | desktop 工具链、`scripts/` 校验与 e2e/smoke 脚本 |
| pnpm | 11 | desktop 依赖、构建与测试 |
| Electron | 45（随依赖安装） | 桌面运行时；自带 Node 24，不用于本机工具链 |
| just | 最新 | 唯一命令入口 |
| gh | 最新 | PR 与发布 |
| `hc`（herdr-core） | 本机可用即可 | 真实 Bot 终端（默认 agent `pi`）；`just check` 不依赖它 |

Go 侧不使用 cgo。本机工具链用 mise 安装：`mise use -g <tool>@<ver>`，不要手放二进制进 `mise/installs/`。

## 结构

- `apps/core`：独立 Go module，`cmd/odelad` daemon（Bot 注册表/JSONL 存储、`hc connect` 官方 JSON-RPC 集成、本地 socket JSON-RPC + NDJSON 事件流）。
- `apps/cli`：独立 Go module，`cmd/odela`（CLI 子命令 + `odela mcp`，官方 Go SDK v1.9.1）；不跨 app 引用 Go 源码。skill 在 `apps/cli/skill/odela/SKILL.md`。
- `apps/desktop`：Electron 45 + electron-vite + React 19 + TS + Tailwind CSS 4 + shadcn/ui（Radix，`radix-vega`）+ AI Elements patterns；`src/{main,preload,renderer,shared}`。
- `apps/mobile`、`apps/relay`：占位 README（本轮不建工程；后续未排期：Swift / odela-relay）。
- `contracts/`：`openrpc.json`（OpenRPC 1.3.2）+ `schemas/`（JSON Schema 2020-12）+ `meta/`（官方 meta 存档）+ `examples/` + 人类可读 md；M1 不做代码生成，手工类型 + 对齐测试。
- LSP：`apps/core/go.mod`、`apps/cli/go.mod`、`apps/desktop/tsconfig.json`；不使用 `go.work`。

## 命令

| 命令 | 作用 |
| --- | --- |
| `just --list` | 查看全部 recipe |
| `just doctor` | 检查 Go、Node、pnpm、just、gh |
| `just check` | 唯一门禁：`check-docs` + `check-layout` + `check-contracts` + `check-components` + `check-go` + `check-desktop` |
| `just check-docs` | 必需文件、相对链接、`AGENTS.md` 行数、ADR 命名 |
| `just check-layout` | 文件行数上限、垃圾场目录、`package main` 位置 |
| `just check-contracts` | OpenRPC 1.3 meta-schema + JSON Schema 2020-12 + examples（Ajv 8） |
| `just check-components` | 受保护 shadcn/AI Elements 组件 lock（`apps/desktop/components.lock.json`，当前 31 文件） |
| `just check-go` | `apps/core`、`apps/cli` 的 `go vet ./...` 与 `go test ./...` |
| `just check-desktop` | desktop `typecheck` + `vitest` |
| `just fmt` | Go module 格式化 |
| `just build` | 构建 `build/bin/odelad`、`build/bin/odela` 与 `apps/desktop/out` |
| `just dev-daemon` | 运行 daemon（`go run ./cmd/odelad serve`） |
| `just dev-desktop` | Electron 开发模式（daemon 未运行会自动拉起） |
| `just test` | Go 单测 + desktop 单测 |
| `just e2e-m1` | M1 真实端到端回归（真实 `odelad` + `hc` + 本机 `pi` + CLI/MCP，隔离临时目录） |
| `just e2e-r2` | R3：R2 core/CLI 真实 hc+pi + 真实 desktop↔daemon 隐藏 smoke（隔离临时目录） |
| `just e2e-r2-desktop` | R3：真实 desktop↔真实 daemon 隐藏 smoke（`--hidden`/`show:false`，不弹可见窗口） |
| `just smoke-desktop` | desktop mock daemon 隐藏窗口冒烟与截图（`--hidden`/`ODELA_SMOKE_HIDDEN=1`，不弹可见窗口；输出 `apps/desktop/out/smoke/`） |
| `just package -- --platform <p>` | 三平台打包（windows/amd64、darwin/arm64、linux/amd64）；不发布，生成 updater feed 资产（`latest*.yml`/blockmap/mac zip，见 `docs/release.md`） |
| `just release-check -- --platform <p>` | 校验版本、产物、updater 资产（`latest*.yml`/blockmap/zip/`app-update.yml`，按 ADR-0026）、校验值与 SHA256SUMS |
| `just status` | 当前分支与 HEAD |

状态：M1 已落盘；R2/R2-U **实现已完成、待发布**（core 数据面/契约 #251、CLI #253、release updater feed/发布脚本 #252、desktop R2/updater UI #255、e2e #256、desktop 小修 #257、core/hc flake 修复 #258、文档 #250/#254 已合并）。`just check` 全绿；R3 自动验收通过（`just e2e-m1` / `just e2e-r2` / `just e2e-r2-desktop` 与隐藏 smoke PASS）。0.1.74 发布暂停（`v0.1.74` tag 冻结在旧 main、未发布、不含 updater）；下一次发布按流程升 **v0.1.75**（含 updater feed，按 ADR-0026 启用应用内自动更新）；relay/iOS 不在本轮、后续未排期。剩余手测：真实模型自主调用 odela MCP/skill、真实平台通知/托盘/快捷键、真实 updater 下载安装/升级/三平台 CI 打包。详见 [`docs/status.md`](docs/status.md)。

## 门禁

- `just check` 是唯一门禁；没跑的检查在 PR 里写成「未跑」。
- `check-docs`：必需文件、Markdown 相对链接、`AGENTS.md` 行数、`docs/decisions/NNNN-title.md`。
- `check-layout`：源文件行数（300 软限 / 500 硬限）、`utils`/`common`/`helpers`/`misc` 垃圾场目录、`package main` 只允许 `apps/<app>/cmd/`、desktop 不出现 Go 源码。
- `check-contracts`：`contracts/openrpc.json` 对官方 OpenRPC 1.3 meta-schema，`contracts/schemas/*` 对 JSON Schema 2020-12，`contracts/examples/*` 全量校验。
- `check-components`：受保护文件与 `components.lock.json` sha256 一致；只允许官方 shadcn/AI Elements CLI 更新后重建 lock（`node scripts/check-components.mjs --write`）。
- `check-go`：只允许 `apps/core`、`apps/cli` 两个 Go module；校验 module 名并跑 `go vet ./...` 与 `go test ./...`（`GOWORK=off`）。
- `check-desktop`：`pnpm --dir apps/desktop typecheck` 与 `vitest run`。
- 真实 `hc`+pi 与隐藏 smoke 验收（`just e2e-m1` / `just e2e-r2` / `just e2e-r2-desktop` / `just smoke-desktop`）与打包验收不在 `just check` 内，单独记录证据；本地面板见 [`docs/runbooks/local-acceptance.md`](docs/runbooks/local-acceptance.md)。

## 平台要求

- macOS 12+、Windows 10/11、Linux（x64/arm64）。
- daemon 使用本地 socket（Unix domain socket / Windows named pipe），可用 `ODELA_SOCKET` 覆盖；数据目录默认 `~/.odela`（`ODELA_HOME` 可覆盖），workspace 默认 `~/odela-workspace`（`ODELA_WORKSPACE_ROOT` 可覆盖）。
- desktop 通过 Electron 45 提供 Chromium 与 Node 运行时；隐藏 smoke 需要可用的 Electron 依赖。
- 发布/回滚见 [`docs/release.md`](docs/release.md) 与 [`docs/runbooks/`](docs/runbooks/README.md)。
