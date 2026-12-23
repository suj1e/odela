# odela M1 实施计划（桌面核心）

状态：M1 已实现；T6 自动验收通过（`just e2e-m1`）；R2/R2-U 已随 **v0.1.75** 发布（2026-12-23，<https://github.com/suj1e/odela-releases/releases/tag/v0.1.75>）、R3 自动验收通过（`e2e-m1`/`e2e-r2`/`e2e-r2-desktop` 与隐藏 smoke PASS）；旧 `v0.1.74` tag 冻结未发布（relay/iOS 不在本轮、后续未排期），剩余手测：真实模型自主调用 MCP/skill、真实平台通知/托盘/快捷键、真实 electron-updater 下载安装升级/旧版升级、macOS ad-hoc `manual-required`/前往下载页、Windows 未签名 SmartScreen、Linux AppImage 自更新、macOS/Linux 随包二进制未在本机实跑；需求见 [`refactor-product-requirements.md`](refactor-product-requirements.md)，技术设计见 [`odela-tech-design.md`](odela-tech-design.md)。

## 1. 原则与已定决策

- **原地重构，直接删旧，不做兼容/共存/shim**；旧实现历史见 git。
- **新结构按新 odela 建立**（见第 3 节）。
- 唯一门禁 `just check` 检验新产品事实。
- 已完成 T0 清理与重建；当前保持本计划与 `just check` 一致。
- AG-UI 评估：**M1 不采用**，只借鉴 interrupt/技法与消息标识；详见 [`odela-tech-design.md`](odela-tech-design.md) 第 6 节。

## 2. 删除清单与顺序（先列清单，批准后再动）

### 2.1 删除顺序

1. 确认新文档落盘（本计划 + 需求 + 技术设计），在新分支上工作。
2. 删除旧应用目录（全部替换为新结构时再建）。
3. 删除旧协议与旧脚本中不再服务的部分，重写 `justfile`。
4. 重写根文档（README/AGENTS/DEVELOPMENT）、`docs/` 中旧产品文档，清理 `docs/README.md` 索引。
5. 脚手架落地，跑通新 `just check`。

### 2.2 待删清单（保留顶层目录骨架，删旧内容后重建）

| 路径 | 处理 | 理由 |
| --- | --- | --- |
| `apps/core/` | **保留目录**，删内部旧代码（Pi adapter/session/control 实现与旧 go.mod 依赖） | 重建为新 Go daemon 模块（`cmd/odelad` + `internal/*`） |
| `apps/cli/` | **保留目录**，删内部旧代码 | 重建为新 Go CLI 模块（`cmd/odela`：CLI 子命令 + `odela mcp`） |
| `apps/desktop/` | **保留目录**，删旧实现（shell/panes/session UI 与旧 contracts 生成类型），保留/重建 Electron 脚手架 | 按新 odela 需求重建 Electron + React + TS |
| `apps/mobile/` | **保留目录**，删内部旧实现，只留 `README.md` 占位 | 本轮不建工程；后续未排期（原生 Swift） |
| `apps/relay/` | **保留目录**，删内部旧实现，只留 `README.md` 占位 | 本轮不建工程；后续未排期（odela-relay） |
| `contracts/` | **保留目录**，删旧 OpenAPI/Schema/生成类型，重建为新契约 | 新 JSON-RPC 方法、事件、消息行/meta 存储格式契约 |
| `docs/subsystems/`、`docs/milestones/`、`docs/design/` | 删或重写（M1 先删） | 描述旧产品（panes、Pi adapter、移动端、组件/pane 设计系统）；保留并重写 `docs/design/component-policy.md` 与 `docs/design/ui-ux-standard.md`（去 Pi/旧 pane/session 条款，保留组件来源、受保护目录与 hash 校验、通用 UI/UX 门禁） |
| 旧产品计划文档（Pi/旧桌面/移动旧计划） | 删 | 旧产品计划，已不服务；历史见 git |
| `docs/decisions/`（0015/0017/0023/0024 等） | 视需要保留少量仍有约束力的，其余删 | 避免旧结论误导；历史在 git |
| `docs/scope.md`、`docs/roadmap.md`、`docs/tech-design.md`、`docs/status.md` | 重写为新 odela 版本 | 旧事实全部失效 |
| `scripts/check-contracts.mjs`、`contracts.mjs`、`check-capabilities.mjs`、`check-surfaces.mjs`、`check-retired-desktop.mjs`、`check-components.mjs`、`check-doc-state.mjs` 中旧断言、`check-docs.mjs` 旧必需文件清单 | 删/重写 | 旧产品事实校验；保留/重写为新产品可机检项 |
| `build/`（若存在） | 删 | 旧构建产物 |
| `.github/` 工作流中旧 app 构建/发布步骤 | 重写 | 后续再接新版 |

### 2.3 保留/暂留

- `docs/coding-standard.md`（新结构仍遵循；去除旧 pane/harness 章节中不再适用的条目）
- `docs/design/component-policy.md`、`docs/design/ui-ux-standard.md`（重写去旧条款；保留组件来源顺序/受保护目录/hash 校验与通用 UI/UX 门禁）
- `docs/release.md`、`docs/runbooks/`（发布与回滚规则，按新结构后续更新）
- `docs/design/ui-ux-standard.md` 中通用 UI/UX 门禁（可选，按需精简）
- `LESSONS.md`、`REVIEW.md`、`CONTRIBUTING.md`（流程依据，保留）

## 3. 新结构（目标）

```txt
apps/
  core/            # Go module：daemon（cmd/odelad + internal/*）
  cli/             # Go module：odela CLI + odela mcp（cmd/odela）
  desktop/         # Electron + React + TypeScript + Tailwind/shadcn
    src/main/      # 窗口、daemon socket 客户端、IPC
    src/preload/   # contextBridge 窄接口
    src/renderer/  # React UI（按新 odela 布局）
    src/shared/    # 前后端共享类型/常量
  mobile/          # 占位 README（后续 Swift）
  relay/           # 占位 README（后续 odela-relay）
contracts/         # 新契约：contracts/openrpc.json（OpenRPC 1.3）+ schemas/（JSON Schema 2020-12）+ meta/（官方 meta 存档）+ examples/
```

- `apps/core`、`apps/cli` 各自独立 Go module（`go 1.27.4`，无 cgo），不跨 app 引用 Go 源码；交互只走本地 socket JSON-RPC。
- `apps/mobile`、`apps/relay` 本轮只保留目录与 README 占位，不建工程；relay/iOS 后续未排期（ADR-0027 暂缓）。
- `contracts/` 保留并重写为新协议/存储契约：`openrpc.json`（OpenRPC 1.3）为机器可读单一事实源，`schemas/` 为 JSON Schema 2020-12，`meta/` 存档官方 meta-schema，Ajv / `scripts/check-contracts.mjs` 校验 schema + examples；Go 与 desktop `shared` 类型手工对齐 + 对齐测试校验，M1 不做代码生成。
- desktop 按新 odela 布局重建，遵循 `docs/coding-standard.md`：renderer 不碰 Node/Electron API，经 preload 通信；main 持有 daemon socket。应用图标沿用旧 odela 图标资源。

## 4. 实施步骤与每步验收

### T0 清理与门禁

- 执行第 2 节删除清单；重写 `justfile`（保留唯一入口 `just check`，新增 `build`、`dev-daemon`、`dev-desktop`、`test`、`e2e-m1`、`smoke-desktop`）。
- 重写 `scripts/check-docs.mjs`、`check-layout.mjs`、`check-go.mjs` 到新结构（必需文件、行数、垃圾场目录、Go vet/test）；删除旧 checks。
- 更新 `docs/README.md`、根 README、AGENTS.md、DEVELOPMENT.md 到新事实。
- **验收**：`just check` 在只有文档/空结构时跑通；`just --list` 列出新 recipe。

### T1 Go 模块骨架（apps/core + apps/cli）

- `apps/core` 新 module：`cmd/odelad` daemon 入口；数据目录 `~/.odela/`（跨平台用户数据目录）、`config.json`；单实例锁；`log/slog` 日志；本地 socket 路径规范（Unix socket / Windows named pipe，可被 `ODELA_SOCKET` 覆盖）。
- `apps/cli` 新 module：`cmd/odela` 子命令入口：`bots ls/new/rm`、`send`、`messages`、`mcp`；只调本地 socket；daemon 未运行时可拉起。
- `contracts/` 初版：`openrpc.json`（OpenRPC 1.3，方法与错误码单一事实源）、`schemas/`（JSON Schema 2020-12：primitives/config/meta/message/messages/bot/events/jsonrpc）、`meta/`（官方 OpenRPC / JSON Schema meta-schema 固定存档）、`examples/`；Ajv 8 + ajv-formats 校验（`node scripts/check-contracts.mjs`）。
- **验收**：`odelad` 启动 daemon；`odela bots ls` 返回空列表 JSON；Go 单测通过；`check-contracts` 通过。

### T2 Bot 注册表 + JSONL 存储

- `meta.json`（原子写）与 `messages.jsonl`（追加）；随机名字池与配色；目录 `~/odela-workspace/<名字>` 校验与重名后缀；首启创建 `odela` Bot（id 与名字均为 `odela`，目录 `~/odela-workspace/odela`，不做 default 兼容）。
- 消息模型：`id/ts/role/kind(text|question)/text/options?/answered?`。
- **验收**：Go 单测覆盖读写、损坏文件容错、重名、问题回答；`odela bots ls` 可见 `odela` Bot。

### T3 hc 官方 API 集成 + JSON-RPC/NDJSON

- `hc` 集成只用官方 API：`hc connect` JSON-RPC 2.0（长驻请求连接 + 独立事件订阅连接，不按请求 fork，不解析 CLI 输出）：
  - `terminal.run`：`argv` 直接 agent（默认 `pi`，不包 shell/PowerShell/env 包装），`cwd` = `~/odela-workspace/<bot>`，`name` = Bot 名，`env` 只注入 `ODELA_BOT_ID` / `ODELA_SOCKET`，`labels` = `odela=managed` + `odela.bot=<id>`，`no_parent`/`outlive_parent`/`no_notify`，`keep=false`；结果 `address` 写入 `meta.json.terminal_ref`。
  - `terminal.send`：文本写入时间线后发送；保留官方错误 `data.kind`（blocked/not_found/finished 等）；失败不使 RPC 失败，追加 `role=system` 可见提示（`delivered=false`/`notice`）。
  - `terminal.list` / `terminal.get`：启动对账/查终端；`terminal.kill` + `terminal.rm`：删除 Bot 时先停再移除。
  - `events.subscribe`：按 `odela=managed` 过滤；初始快照 + 后续事件（status/created/lost/restarted/finished/removed）；heartbeat 45s、`missed`、断线指数退避重连（100ms 起、2s 上限）并以新快照对账；忽略 `title`/`turn` 等字段。
  - 状态只取 `Terminal.status.state`（OSC 7501 五态）或 `null` + `reason`（`no_status`/`terminal_missing`），不做定时轮询 `hc get`。
  - 启动对账：确保 `odela` Bot（id=name=odela，目录 `~/odela-workspace/odela`）存在，并用 `terminal.list` 对账重拉缺失终端。
- 本地 socket JSON-RPC 2.0 服务端：`config.get`、`bots.list/get/suggest/create/delete`、`messages.list/sendToBot/sendToUser/askUser/answer`、`events.subscribe`（NDJSON）；与 `contracts/openrpc.json` 一致。
- CLI 全命令对接；用 **fake hc 服务器**（`apps/core/internal/fakehc`，实现官方 `hc connect` JSON-RPC 协议与事件流）跑 e2e；真实 `hc` + 本机 pi 另做冒烟。
- **验收**：fake hc 下跑通 创建→拉起→发消息→事件→提问回答→删除；真实本机 `hc` 冒烟通过（真实 `hc` + pi 作为 T6 手测项）；`check-contracts` 通过（纳入 `just check`）。

### T4 MCP + skill

- `odela mcp`（`apps/cli`，使用官方 Go SDK `github.com/modelcontextprotocol/go-sdk` v1.9.1）：stdio MCP server，8 个工具（`list_bots`、`get_bot`、`create_bot`、`delete_bot`、`get_messages`、`send_to_bot`、`send_to_user`、`ask_user`）转调 daemon；`ODELA_BOT_ID` 自动归属 Bot。
- skill 文档（`apps/cli/skill/odela/SKILL.md`）：说明 agent 如何用 odela MCP/CLI 回报用户、提问。
- **验收**：MCP 客户端脚本调通全部工具；fake agent 闭环：发消息 → agent 调 `send_to_user`/`ask_user` → 用户回答回流。

### T5 Desktop（Electron + React + Tailwind + shadcn/ui + AI Elements）

- 脚手架：Electron main + preload + React renderer + Tailwind CSS 4；初始化 shadcn/ui（Radix，preset `radix-vega`）与 AI Elements 依赖的 shadcn 基础组件，Lucide 图标；重建 `components.lock.json` 与 hash 校验脚本；不采用 CopilotKit/AG-UI（ADR-0025）。
- main 持 daemon socket（JSON-RPC + 事件流）、断线重连；preload 暴露窄 IPC。
- UI 按新 odela 布局与交互用 shadcn/AI Elements 组合实现：侧栏（搜索、新建、Bot 列表摘要、删除、设置）、对话流（日期分隔、气泡、QuestionCard）、Composer（`+` 占位）、新建 Bot 弹窗（随机名/配色+改+目录预览）、删除确认、设置弹窗；不写一次性手写 CSS，颜色/间距/圆角走 Tailwind token；应用图标沿用旧 odela 图标资源。
- typing/working 由 `bot.status`（hc 官方事件快照/事件里的 OSC 7501 状态）驱动；不保留演示逻辑/假数据。
- 打包：产出三平台安装包版本 **0.1.74**（`just package` / `release-check`；M1 当时未启用自动更新这一临时决定已由 ADR-0026 取代）；**0.1.74 发布暂停**（`v0.1.74` tag 冻结在旧 main、未发布、不含 updater）；自 **v0.1.75** 起按 ADR-0026 启用 electron-updater 自动更新（见 `docs/release.md`）。
- **验收**：`just check` 包含 check-contracts + check-components + desktop typecheck + vitest 并全绿；`just dev-desktop` 走查；`just smoke-desktop` 以隐藏窗口方式运行（`--hidden` / `ODELA_SMOKE_HIDDEN=1`、`show:false`、子进程 `windowsHide:true`，不弹可见窗口）生成截图。

### T6 真实端到端验收（M1 出口）

逐条过需求文档 8 条验收：真实 `hc` + 本机 pi：启动 daemon → `odela` Bot 起来 → 桌面对话 → sender 经 odela MCP 回复/提问 → 回答回 leader → 新建/删除 Bot（终端/记录/目录清掉）→ 关桌面重开历史在 → CLI/MCP 无界面可用；全程 odela 不解析终端输出。
- 用 `just e2e-m1`（脚本化可跑部分）+ 一份手测清单记录真实 hc/pi 项。

## 5. 工程约束

- Go 1.27.4、无 cgo；Node 22.12+；pnpm 11；Electron 45；`just check` 唯一门禁（含 check-docs / check-layout / check-contracts / check-components / check-go / check-desktop）。
- 契约门禁：`just check-contracts` 校验 `contracts/openrpc.json`（OpenRPC 1.3 meta-schema）+ `contracts/schemas/`（JSON Schema 2020-12）+ `contracts/examples/`，已纳入 `just check`（`check: ... check-contracts ...`）。
- 测试：Go 单测 + fake hc（官方 JSON-RPC 服务器）e2e；desktop typecheck + vitest；`just check` 不依赖真实模型/真实 hc。真实 `hc` + 本机 pi 另做冒烟。
- 新增依赖须说明理由；Go 优先标准库；desktop 遵循 `docs/coding-standard.md`（Electron/React 官方能力、shadcn/ui + Radix、Tailwind token）。MCP 客户端用官方 Go SDK v1.9.1。
- 契约：`contracts/openrpc.json`（OpenRPC 1.3）+ `contracts/schemas/`（JSON Schema 2020-12）+ `contracts/meta/`（官方 meta 存档），Ajv/`check-contracts` 校验；M1 不做代码生成。
- 文件行数/垃圾场目录等布局门禁继续生效（300 行软限、500 硬限）。

## 6. 风险与未决

- **门禁/文档重写范围**：旧 `scripts/` 与 docs 已重写；后续保持 `just check` 绿。
- **真实 agent 侧约定**：sender 行为依赖用户给 agent 配好的 odela skill/MCP；M1 需提供 skill 文档与最小行为约定，否则 T6 要手工配置。
- **hc send 在 blocked 状态会拒绝**：官方 `terminal.send` 错误保留 `data.kind`，失败追加 `role=system` 可见提示（`delivered=false`/`notice`），不静默。
- **Desktop UI 基线**：已定 ADR-0025（Electron + React + TS + Tailwind 4 + shadcn/ui + AI Elements + Lucide；不用 CopilotKit；不写一次性手写 CSS）。
- **契约标准**：`contracts/openrpc.json`（OpenRPC 1.3）+ JSON Schema 2020-12 + 官方 meta 校验；M1 手工类型 + 对齐测试，不做代码生成。
- **表单/组件源**：按 `component-policy`（lock 31 文件；`styles.css`/`app.css` 非受保护 app 文件）执行。
- **头像 BlobAvatar**：已定（产品自有 SVG 插画，非 UI primitive；颜色来自 daemon，形状由名字 FNV 确定性派生；不引头像库）。
- **打包版本**：M1 产出 0.1.74（冻结未发布）；应用内自动更新已由 ADR-0026 取代，自 v0.1.75 起启用。
- 未决：daemon 开机自启各平台实现；`messages.answer` 与 `send_to_bot` 最终签名细节；desktop 签名/公证（不在 M1）。
- AG-UI：M1 不采用；复审条件见技术设计第 6 节。
