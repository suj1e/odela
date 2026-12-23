# 本地开发

## 依赖

| 工具 | 版本 | 用途 |
| --- | --- | --- |
| Go | 1.27.4 | `apps/core` 与 `apps/cli`；`.mise.toml` 已固定 |
| Node | 22.12+ | `scripts/` 的文档/布局/Go 校验；T5 后用于 desktop 工具链 |
| pnpm | 11 | desktop 依赖、构建与测试（T5 接入） |
| Electron | 45（随依赖安装） | 桌面运行时；自带 Node 24，不用于本机工具链 |
| just | 最新 | 唯一命令入口 |
| gh | 最新 | PR 与发布 |

Go 侧不使用 cgo。本机工具链一律用 mise 安装：`mise use -g <tool>@<ver>`，不要手放二进制进 `mise/installs/`。

## 结构

- `apps/core`：独立 Go module，`cmd/odelad` + `internal/*`（T1 重建）。
- `apps/cli`：独立 Go module，`cmd/odela`（T1 重建）；不跨 app 引用 Go 源码。
- `apps/desktop`：Electron + pnpm 工程（T5 重建）；`src/{main,preload,renderer,shared}`。
- `apps/mobile`、`apps/relay`：占位 README（后续里程碑）。
- `contracts/`：JSON-RPC、事件、消息行/meta 存储格式契约（T1 重建）；M1 不做代码生成，手工类型 + 对齐测试。
- `prototype/odela-desktop/`：仅视觉/交互参考，不进产品包。

LSP 配置指向 `apps/core/go.mod`、`apps/cli/go.mod`（T1 落地后生效）与 `apps/desktop/tsconfig.json`（T5 落地后生效）；不使用 `go.work`。

## 命令

| 命令 | 作用 |
| --- | --- |
| `just --list` | 查看全部 recipe |
| `just doctor` | 检查 Go、Node、pnpm、just、gh |
| `just check` | 唯一门禁：`check-docs` + `check-layout` + `check-go` |
| `just check-docs` | 必需文件、相对链接、`AGENTS.md` 行数、ADR 命名 |
| `just check-layout` | 文件行数上限、垃圾场目录、`package main` 位置 |
| `just check-go` | 各 Go module 的 vet/test；module 未初始化时跳过并报告 |
| `just fmt` | 格式化 Go module（T1 后生效） |
| `just build` | 构建 daemon + CLI + desktop（占位，T1/T5 接入） |
| `just dev-daemon` | 运行 odela daemon（占位，T1 接入） |
| `just dev-desktop` | 启动 desktop 开发模式（占位，T5 接入） |
| `just test` | Go 单测 + desktop 单测（占位，T1/T5 接入） |
| `just e2e-m1` | M1 端到端验收（占位，T6 接入） |
| `just smoke-desktop` | desktop 打包冒烟与截图（占位，T5 接入） |
| `just status` | 当前分支与 HEAD |

当前处于 T0：只有文档与空目录骨架，`build` / `dev-*` / `test` / `e2e-m1` / `smoke-desktop` 会打印清晰提示而不会失败；`just check` 必须保持绿色。T5 后 desktop 内部脚本按 `apps/desktop/README.md` 接入（`pnpm --dir apps/desktop dev|typecheck|test|build`）。

## 平台要求

- macOS 12+、Windows 10/11、Linux（x64/arm64）。
- T1 起 daemon 使用本地 socket（Unix domain socket / Windows named pipe），可用 `ODELA_SOCKET` 覆盖。
- T5 起 desktop 通过 Electron 45 提供 Chromium 与 Node 运行时。

## 门禁

- `just check` 是唯一门禁；没跑的检查在 PR 里写成「未跑」。
- `check-docs`：必需文件、Markdown 相对链接、`AGENTS.md` 行数、`docs/decisions/NNNN-title.md`。
- `check-layout`：源文件行数（300 软限 / 500 硬限）、`utils`/`common`/`helpers`/`misc` 垃圾场目录、`package main` 只允许 `apps/<app>/cmd/`、desktop 不出现 Go 源码。
- `check-go`：只允许 `apps/core`、`apps/cli` 两个 Go module；存在时校验 module 名并跑 `go vet ./...` 与 `go test ./...`（`GOWORK=off`）。
