# odela

**个人电脑上的常驻 Bot。**

odela 让你在自己电脑上养几个一直在线的 AI Bot：给它们一个目标，它们在后台用 herdr-core（`hc`）派 worker 干活，做完、卡住或需要你拍板时回来找你。

## 是什么

- **Bot**：一个有名字、头像/颜色和工作空间（`~/odela-workspace/<bot>`）的常驻 agent（默认 `pi`）。
- **本地优先**：本机 Go daemon（`odelad`）管理 Bot 与消息；关掉桌面端，daemon 和 Bot 终端继续运行。
- **薄封装**：真正干活的是 herdr-core 终端里的 agent；odela 不解析终端输出、不存第二份 agent 会话。Bot 的回复与提问只走 odela 自己的 MCP / skill 通道。
- **审批即消息**：需要你决定时，Bot 发一条问题消息（QuestionCard），你的回答作为消息回到 Bot。
- **本地存储**：Bot 元数据与消息时间线在 `~/.odela/`（JSON/JSONL），每个 Bot 的工作空间在 `~/odela-workspace/`。

```txt
桌面（Electron + React） ─┐
CLI（odela） ────────────┤ 本地 socket + JSON-RPC 2.0 + NDJSON 事件流
MCP（odela mcp）+ skill ─┤
                         ▼
                  odelad（Go daemon，~/.odela/）
                         │ hc 官方 API（hc connect JSON-RPC）
                         ▼
               herdr-core → Bot 常驻终端（默认 agent：pi）
```

## 主要能力

- **多 Bot 列表与切换**：左栏显示 Bot 头像/颜色、名字与最近一条消息摘要；右栏是与选中 Bot 的对话流。
- **真实对话与 QuestionCard**：用户消息进入 Bot 的 leader；Bot 的回复与提问经 odela MCP 发回，在对话流中展示；回答 QuestionCard 会标记已回答并送返 Bot。
- **真实状态与断线重连**：状态来自 herdr-core 官方 `events.subscribe` 快照与事件中的 OSC 7501 五态（`idle` / `working` / `done` / `blocked` / `error`，或 `null`）；`working` 显示 Drafting，`blocked`/`error` 在列表行标出。断线后自动重连并重新拉取，不伪造状态。
- **新建 / 删除 Bot**：新建默认随机名字与配色，可改，工作空间为 `~/odela-workspace/<名字>`；删除会停止并移除 `hc` 终端、删除记录与工作空间目录。首启自带默认 Bot `odela`（id 与名字均为 `odela`）。
- **Settings**：显示 daemon 的真实配置（默认 agent、工作空间路径、版本信息），含通知/托盘/快捷键/自动检查更新等桌面偏好。
- **桌面体验补齐（R2）**：未读/已读与系统通知；托盘/关窗默认最小化到托盘/全局快捷键/单实例；附件（≤20MB/文件、≤10/消息）；头像选择（8 色 + 5 blob 图案）与 Bot 编辑（改名仅显示名）；全局搜索（Bot + 消息）；错误重试。
- **应用内自动更新（R2-U / ADR-0026）**：electron-updater 对接 `suj1e/odela-releases`（github feed，`latest*.yml`/blockmap/mac zip、随包 `app-update.yml`）；Windows/Linux 运行期 `disableDifferentialDownload=true`；macOS ad-hoc 签名下进入 `manual-required` 提示前往下载页；版本从 **v0.1.75** 起。
- **无界面使用**：CLI 与 MCP 共用同一套 daemon 能力；`odela mcp` 提供 8 个工具（`list_bots`、`get_bot`、`create_bot`、`delete_bot`、`get_messages`、`send_to_bot`、`send_to_user`、`ask_user`），配套 skill 见 [`apps/cli/skill/odela/SKILL.md`](apps/cli/skill/odela/SKILL.md)。

> R2 体验补齐与 R2-U 自动更新已实现、待发布；`v0.1.74` tag 冻结未发布、不含 updater；下一次发布按流程升 **v0.1.75**（含 updater feed），剩余手测见 [`docs/status.md`](docs/status.md)。

## 入口

| 入口 | 说明 |
| --- | --- |
| **桌面端** | Electron 45 + React 19 + TypeScript + Tailwind CSS 4 + shadcn/ui + AI Elements；沿用 odela 图标资源 |
| **CLI** | `odela`：`bots ls\|new\|edit\|suggest\|rm`、`send [--attach]`、`messages`、`read`、`search`、`config`、`mcp` |
| **MCP + skill** | `odela mcp`（stdio，基于官方 Go SDK `github.com/modelcontextprotocol/go-sdk` v1.9.1）；skill 由用户配置到自己的 agent 上，odela 不注入配置 |

## 快速开始

### 下载安装

从 `suj1e/odela-releases` 获取安装包（Windows x64 NSIS、macOS arm64 dmg、Linux x64 AppImage，附 `SHA256SUMS`）：

- 发布页：<https://github.com/suj1e/odela-releases/releases>（**0.1.74 发布暂停**：`v0.1.74` tag 已冻结在旧 main、未发布、不含 updater；下一次发布按流程升 **v0.1.75**（含 updater feed）；relay/iOS 不在本轮）
- 版本、打包产物、校验与应用内自动更新（electron-updater、github feed、`latest*.yml`/blockmap/zip）的说明见 [`docs/release.md`](docs/release.md)

前置条件：本机 `PATH` 中有 herdr-core 的 `hc` 与默认 agent `pi`（预览/开发时可用 `ODELA_HC` 指定 `hc` 路径）。

### 配置 MCP 与 skill

把 `odela mcp` 配到你的 agent 的 MCP 配置里：

```json
{
  "mcpServers": {
    "odela": {
      "command": "odela",
      "args": ["mcp"]
    }
  }
}
```

再把 [`apps/cli/skill/odela/SKILL.md`](apps/cli/skill/odela/SKILL.md) 交给 agent。odela 拉起 Bot 时会注入 `ODELA_BOT_ID` 与 `ODELA_SOCKET`，Bot 内调用 `send_to_user` / `ask_user` 可省略 `bot`。

### 本地构建与验证

需要 Go 1.27.4、Node 22.12+、pnpm 11、just；真实冒烟另需本机 `hc` 与 `pi`。

```bash
just check          # 唯一门禁：docs/layout/contracts/components/Go/desktop(typecheck+vitest)
just build          # 构建 odelad、odela 与 desktop（apps/desktop/out）
just e2e-m1         # M1 真实 hc+pi 端到端回归（隔离临时目录）
just e2e-r2         # R3：R2 core/CLI 真实 hc+pi + 真实 desktop↔daemon 隐藏 smoke（隔离临时目录）
just e2e-r2-desktop # R3：真实 desktop↔真实 daemon 隐藏 smoke（--hidden，不弹可见窗口）
just smoke-desktop  # mock daemon 隐藏窗口 smoke 截图（不弹可见窗口）
just package -- --platform windows/amd64     # 三平台打包（不发布）
just release-check -- --platform windows/amd64
```

日常开发可用 `just dev-daemon` 与 `just dev-desktop`；完整命令与门禁见 [`DEVELOPMENT.md`](DEVELOPMENT.md)。

## 项目结构

| 路径 | 内容 |
| --- | --- |
| `apps/core` | Go module：`cmd/odelad` 本地 daemon（Bot 注册表、JSONL 时间线、`hc connect` 官方 JSON-RPC 集成、本地 socket 服务端） |
| `apps/cli` | Go module：`cmd/odela` CLI 与 `odela mcp`；skill 在 `apps/cli/skill/odela/` |
| `apps/desktop` | Electron + React/TS 桌面客户端（main / preload / renderer / shared） |
| `apps/mobile`、`apps/relay` | 后续未排期占位（本轮不建工程：原生 Swift / odela-relay） |
| `contracts/` | 单一契约源：`openrpc.json`（OpenRPC 1.3.2）、`schemas/`（JSON Schema 2020-12）、`meta/`、`examples/` |
| `scripts/` | 门禁与打包脚本：check-docs / check-layout / check-contracts / check-components / check-go / package / release-check 等 |
| `docs/` | 产品需求、架构、设计、决策、计划、发布与运行手册 |

## 文档导航

- 文档地图：[`docs/README.md`](docs/README.md)
- 产品范围：[`docs/scope.md`](docs/scope.md) · 需求：[`docs/plans/refactor-product-requirements.md`](docs/plans/refactor-product-requirements.md)
- 架构：[`docs/tech-design.md`](docs/tech-design.md) · 技术设计：[`docs/plans/odela-tech-design.md`](docs/plans/odela-tech-design.md)
- 路线与进度：[`docs/roadmap.md`](docs/roadmap.md) · [`docs/status.md`](docs/status.md)
- 桌面 UI 栈决策：[`docs/decisions/0025-desktop-ui-stack.md`](docs/decisions/0025-desktop-ui-stack.md)
- 本地开发：[`DEVELOPMENT.md`](DEVELOPMENT.md) · 评审：[`REVIEW.md`](REVIEW.md) · 贡献：[`CONTRIBUTING.md`](CONTRIBUTING.md)
- 发布、回滚与事故：[`docs/release.md`](docs/release.md) · [`docs/runbooks/`](docs/runbooks/README.md)
- 契约：[`contracts/README.md`](contracts/README.md) · 各应用：[`apps/README.md`](apps/README.md)

## 边界

- 不实现 agent 循环、模型推理、工具运行时；不做 harness adapter 层。
- 不解析 herdr-core 输出或终端屏幕，不存第二份 agent 会话。
- 不做云端托管 Bot、多用户、团队权限。
- QuestionCard 是消息模型（`kind=question` + `answered`），不是独立审批系统。
- 不做 UI mods / 第三方 UI 扩展；不保留旧 odela 运行时、旧配置或兼容 shim。

## 本轮计划与后续

- **本轮（R2 体验补齐 + R2-U 自动更新 + R3 验收固化）**：已实现（core #251、CLI #253、release #252、desktop #255、e2e #256、小修 #257/#258 已合并），R3 自动验收通过（`just e2e-m1` / `just e2e-r2` / `just e2e-r2-desktop` 与隐藏 smoke PASS），待发布；剩余手测：真实模型自主调用 MCP/skill、真实平台通知/托盘/快捷键、真实 updater 下载安装/升级/三平台 CI 打包。详情见 [`docs/plans/odela-full-product-plan.md`](docs/plans/odela-full-product-plan.md)。
- **后续未排期**：odela-relay + 原生 Swift iOS App；`apps/relay`、`apps/mobile` 保持 README 占位，本轮不建工程（ADR-0027 暂缓）。

## 贡献与许可

欢迎提 issue 与 PR：先读 [`CONTRIBUTING.md`](CONTRIBUTING.md)、[`REVIEW.md`](REVIEW.md) 与 [`AGENTS.md`](AGENTS.md)。许可证 Apache-2.0，见 [`LICENSE`](LICENSE)。
