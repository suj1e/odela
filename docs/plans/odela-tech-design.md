# odela 技术设计（core + desktop）

状态：M1 设计已落地；需求见 [`refactor-product-requirements.md`](refactor-product-requirements.md)。

## 1. 总体结构

```txt
Desktop（Electron main + React renderer） ─┐
CLI（odela ...，apps/cli） ───────────────┤  本地 socket + JSON-RPC 2.0 + NDJSON 事件流
Agent 侧 odela MCP（odela mcp，apps/cli） ─┤
                                            ▼
                                     odela daemon（apps/core，二进制 odelad）
                                     ├─ Bot 元数据 + 消息时间线（JSONL，~/.odela/）
                                     └─ hc 官方 API（`hc connect` JSON-RPC）──> herdr-core ──> Bot 常驻终端（默认 agent：pi）
```

- **两个 Go module（仓库规范：不跨 app 引用 Go 源码）**：
  - `apps/core` → daemon 二进制 `odela daemon`（暂名 `odelad`）：socket 服务、Bot 注册表/存储、`hc` 集成。
  - `apps/cli` → `odela` CLI 与 `odela mcp`（stdio MCP bridge）：只做参数/协议转本地 socket，不含业务逻辑。
- 都只通过本地 socket JSON-RPC 2.0 + NDJSON 事件流与 daemon 交互；CLI 在 daemon 未运行时可按需拉起。
- **不依赖具体 agent**：只集成 herdr-core 的官方 `hc` API；Bot 里跑什么 agent 是启动配置，默认 pi。
- **不解析输出**：odela 不读终端屏幕、不解析 agent/herdr-core 的输出文本，不存 agent 会话。
- **契约**：方法/事件/消息行/meta 等契约以 `contracts/openrpc.json`（OpenRPC 1.3）+ `contracts/schemas/`（JSON Schema 2020-12）为单一事实源，Go 与 desktop shared 类型手工对齐并用对齐测试校验。

## 2. core

### 2.1 职责

- 管理 Bot 生命周期：创建（记录 + 目录 + `hc` 拉起终端）、删除（停终端 + 删目录 + 删记录）、启动时对账。
- 记录消息时间线：经过 odela 通道的用户消息、Bot 反馈、提问卡片及回答。
- 提供客户端 API：本地 socket JSON-RPC + 事件流。
- 提供无界面入口：CLI 与 `odela mcp`（同一套能力）。

### 2.2 API（JSON-RPC 2.0）

| 方法 | 说明 |
| --- | --- |
| `bots.list` / `bots.get` | 列出/查看 Bot（含最近消息摘要） |
| `bots.create {name?, color?}` | 新建 Bot：随机名/色缺省，建目录，`hc` 拉起终端 |
| `bots.delete {id}` | 停止并删除终端、删记录目录、删 workspace 目录 |
| `messages.list {botId, after?, limit?}` | 读某 Bot 的消息时间线 |
| `messages.sendToBot {botId, text}` | 用户/外部 agent → Bot：写时间线 + `hc send` |
| `messages.sendToUser {botId, text}` | Bot sender → 用户：写时间线 + 推送 |
| `messages.askUser {botId, text, options?}` | Bot sender → 用户提问：写 `kind=question` 消息 + 推送 |
| `messages.answer {botId, messageId, text}` | 记录 QuestionCard 回答：标 `answered`，回答作为用户消息写入并 `hc send` |
| `events.subscribe` | NDJSON 事件流：`message.created`、`bot.created`、`bot.deleted`、`bot.status`（来自 `hc` `events.subscribe` 快照/事件里的 OSC 7501 状态） |

- MCP 工具与 CLI 命令映射同一套方法：`list_bots`、`get_bot`、`create_bot`、`delete_bot`、`get_messages`、`send_to_bot`、`send_to_user`、`ask_user`。
- 传输：Unix domain socket（macOS/Linux）/ named pipe（Windows）；事件流 NDJSON。
- Bot 身份识别：`hc` 拉起 Bot 时注入 `ODELA_BOT_ID` 与 `ODELA_SOCKET`（本地 socket 路径）；Bot 侧调 `send_to_user`/`ask_user` 不传 botId 时按环境自动归属。
- **契约标准化**：`contracts/openrpc.json` 是 OpenRPC 1.3 机器可读单一事实源（12 个方法、参数/结果 schema 引用、错误码、事件扩展 `x-odela-events`）；`contracts/schemas/` 为标准 JSON Schema 2020-12（primitives/config/meta/message/messages/bot/events/jsonrpc），`contracts/meta/` 固定版本存档官方 OpenRPC / JSON Schema meta-schema；用 Ajv 8 + ajv-formats 与官方 meta 校验（`node scripts/check-contracts.mjs`）校验所有 schema 与 examples。**M1 不做代码生成**：Go 与 desktop `shared` 类型手工维护 + 对齐测试校验。

### 2.3 与 herdr-core 的集成（只用 `hc` 官方 API）

只走 herdr-core 的官方 CLI API：`hc connect` 的 JSON-RPC 2.0（schema 由 `hc schema` 给出，行分隔）；必要时也可用等价的官方 `hc` CLI 命令。**不解析 CLI 文本输出、不读终端屏幕、不直连 herdr-core 的内部 socket/数据库、不用 PowerShell 或额外 env 包装启动 agent**。

- **连接模型**：一个长驻的请求连接 + 一个独立的 `events.subscribe` 连接；不按请求 fork 进程。请求超时默认 10s（`terminal.send` 75s，因为 hc 会等草稿/就绪）；断线/失败指数退避重连。
- **拉起 Bot（`terminal.run`）**：
  - `argv` 直接是 agent（如 `["pi"]`），不包 shell/PowerShell；`cwd` = `~/odela-workspace/<bot>`；`name` = Bot 名。
  - `env` 只注入 `ODELA_BOT_ID` 与 `ODELA_SOCKET`；
  - `labels` 标记 `odela=managed` 与 `odela.bot=<bot id>`（用于 `terminal.list` 与事件过滤）；
  - `no_parent` / `outlive_parent`（脱离父进程、父死子活）、`no_notify`，`keep=false`（不由 hc 恢复）；
  - 从 `terminal.run` 结果的 `address` 写入 `meta.json.terminal_ref`。
- **送用户消息（`terminal.send`）**：文本写入时间线后调用；保留官方错误 `data.kind`（如 `blocked`、`not_found`、`finished`）；失败（含 blocked 拒收）不使 RPC 失败，而是追加并推送 `role=system, kind=text` 可见提示，结果带 `delivered=false`/`notice`，不静默。
- **状态（OSC 7501）**：只取官方 `Terminal.status.state`（`idle` / `working` / `done` / `blocked` / `error` 五态）或 `null`；无状态报告/终端不可用时为 `null` + `reason`（`no_status` / `terminal_missing`），不设第六态。来源是 `events.subscribe` 的初始快照与后续事件，**不作为定时轮询 `hc get`**；不读屏幕、不靠屏幕文本猜。
- **删除（`terminal.kill` → `terminal.rm`）**：先停并移除终端（若终端已不存在则容忍），再删 `~/.odela/bots/<id>/` 与 `~/odela-workspace/<bot>`。
- **启动对账**：确保 `odela` Bot（id 与名字均为 `odela`，目录 `~/odela-workspace/odela`，不做 default 兼容）存在；用 `terminal.list`（按 `odela=managed` labels）对账，缺失/已结束终端的 Bot 重新 `terminal.run` 并更新 `terminal_ref`；按 `events.subscribe` 初始快照校准存活状态。
- **官方事件流（`events.subscribe`）**：按 `odela=managed` 过滤订阅；初始返回 `snapshot`（`terminals`）+ 后续事件 `status` / `created` / `lost` / `restarted` / `finished` / `removed`。heartbeat 空闲超时 45s、`missed` 标记或连接退出则指数退避重连（100ms 起，上限 2s），重连后以新快照为官方对账点。只消费 odela 需要的字段，**忽略 `title` / `turn` 等其余字段**。
- **目录命名**：`~/odela-workspace/<名字>`；名字校验（禁止路径分隔符等非法字符、禁止重名，重名加后缀）；新建默认随机名。
- **测试**：unit/e2e 用 **fake hc 服务器**（`apps/core/internal/fakehc`，实现官方 `hc connect` JSON-RPC 协议与事件流）；真实 `hc` + 本机 pi 另做冒烟测试，不进入 `just check` 的默认依赖。

### 2.4 存储（JSONL，daemon 单写者）

```txt
~/.odela/
  config.json                 # 默认 agent=pi 等全局设置
  bots/<bot-id>/
    meta.json                 # id、name、color、workspace、agent、terminal_ref、created_at
    messages.jsonl            # 一行一条：{"id","ts","role","kind","text", "options"?, "answered"?}
```

- `meta.json` 原子写（临时文件 + rename）；`messages.jsonl` 追加写。
- 只有 daemon 写这两个位置；客户端不直接读写文件。
- 不存：终端屏幕、agent 会话、workspace 内容。

## 3. desktop（Electron + React）

- **进程结构**：Electron main 持有到 daemon 的本地 socket 连接；preload 经 `contextBridge` 暴露窄 IPC；renderer（React + TypeScript）不碰 Node/Electron API。
- **连接与状态**：启动拉全量（`bots.list` + 选中 Bot 的 `messages.list`），再 `events.subscribe` 增量更新；断线重连后重新拉取；写操作乐观更新、以 daemon 回执为准。
- **界面基准**：`apps/desktop`（侧栏、对话流、QuestionCard、Composer、新建/删除/设置弹窗）。
- **typing/working 指示**：由 `bot.status`（`hc` `events.subscribe` 快照/事件里的 `Terminal.status.state`，OSC 7501 五态或 `null`）驱动，不做 `hc get` 轮询、不用假定时器、不解析输出。`working` 显示 Drafting，`blocked`/`error` 在列表行尾用状态 badged。
- **附件 `+`**：M1 首版为占位；R2 按完整产品计划实装（daemon 管存储/收路径复制）。
- **窗口生命周期**：关闭窗口即退出 desktop 进程；daemon 与 Bot 终端继续运行；托盘/开机自启后续再定。
- **演示逻辑**（自动回复、内置种子 Bot、重置演示数据）不进入正式实现。
- **herdr-app 集成（可选，默认开启，#266/#269 / ADR-0028 §7）**：偏好 `showBotInHerdrApp`（`preferences.json` 第 5 字段，默认 `true`，Settings 可关闭）。main 只调用官方 `herdr-app` CLI（`execFile("herdr-app", ...)`，windowsHide、4s 超时、不 shell、不碰内部文件/socket）：`ls`、`do space.new --name "odela bots" --folder <workspaceRoot> --focus false`（不存在专用 space 且 desired 非空时创建，并清理其初始 shell tab）、`do space.select/ tab.select/ tab.close`、`do terminal.keep --terminal <ref> --place tab`、`do terminal.park --terminal <ref>`。Bot 的 `terminal_ref` 以 tab 放入专用 space `odela bots`（folder=`workspaceRoot`，按 name+规范化 folder 识别已有 space）。启用同步只 park 本会话 owned/迁移的 Bot 终端（Bot 删除/`terminal_ref` 变化时 park owned）；禁用状态启动/同步时也定位专用 `odela bots` space，仅 park 其中匹配当前 Bot `terminal_ref`/终端名或本会话 owned 的终端（保留 space）；不碰用户其它 space/tab/终端。操作前记录原 active space/tab，完成后（含失败 finally）恢复。herdr-app 未安装/未运行/超时/输出无法解析 → 状态 `unavailable`/`error`（附真实 `message`），静默降级不阻塞/不弹窗；状态 `idle/synced/disabled/unavailable/error` + `managedCount`/`lastSyncAt` 经 preload/IPC（`capabilities.herdrStatus` / `herdr-status` 事件）展示。

## 4. CLI / MCP / skill

- CLI 子命令在 `apps/cli`：`odela bots ls|new|rm`、`odela send <bot> "..."`、`odela messages <bot>`、`odela mcp`；只调 daemon API。
- `odela mcp`：stdio MCP server，用**官方 Go SDK `github.com/modelcontextprotocol/go-sdk` v1.9.1**，转调 daemon；skill 为随产品发布的 Markdown 说明（`apps/cli/skill/odela/SKILL.md`），由用户自行配置到 agent 上（odela 不注入配置）。

## 5. 明确不做

- 不解析 herdr-core / agent 输出或终端屏幕。
- 不存第二份 agent 会话，不做 harness adapter。
- 不做独立审批状态机（QuestionCard 仅为消息类型 + answered 标记）。
- 首版不做手机/relay、通知、附件、云端托管、多用户。

## 6. 外部协议评估：AG-UI（CopilotKit）

调研时间：2026-12（官网、docs.ag-ui.com 1.0 规范、GitHub README）。

### 是什么

- AG-UI（Agent–User Interaction Protocol）是 CopilotKit 主导的开放协议（MIT，1.0 规范已冻结并有 JSON Schema，TS / Python / .NET SDK 由 schema 生成），目标是标准化“面向用户的应用 ↔ agent 后端”的**运行时**连接。
- 基本模型是 **run**：应用向 agent endpoint POST `RunAgentInput`（`threadId`、`runId`、`messages`、`state`、`tools`、`context`、`forwardedProps`、`resume`），agent 流式返回事件。默认传输 HTTP + SSE，也可 HTTP + Protobuf 或自定义 transport。
- 31 种事件、8 族：lifecycle（`RUN_STARTED/FINISHED/ERROR`、`STEP_*`）、文本流（`TEXT_MESSAGE_START/CONTENT/END/CHUNK`）、工具调用、推理（`REASONING_*`）、共享状态（`STATE_SNAPSHOT/DELTA`、`MESSAGES_SNAPSHOT`）、Activity、子 agent（`SUBAGENT_*`）、passthrough（`RAW`/`CUSTOM`）。
- Human-in-the-loop：run 以 `RUN_FINISHED.outcome = {type:"interrupt", interrupts:[{id, reason, message?, toolCallId?, responseSchema?, expiresAt?}]}` 暂停，客户端下一次 `RunAgentInput.resume[]` 回答；可做共享状态快照/JSON Patch 增量、流式消息、子 agent 归属。
- 生态：CopilotKit 前端 SDK、Dojo、多 agent 框架集成；同团队另有 OpenBot（基于 AG-UI 的 Bot 工作台/meta-harness，持久电脑 per Bot、routines、proactivity），形态与 odela 相邻。

### 与 odela 是否契合

| 维度 | AG-UI | odela | 结论 |
| --- | --- | --- | --- |
| 交互模型 | 一次 run 的请求-事件流 | 本地 daemon 管多个常驻 Bot；消息由 daemon 落时间线并经 `hc send` 投递，Bot 经 odela MCP 主动回消息 | 不同层：odela 不做 run 编排、不流式转发 token/工具/推理 |
| 传输 | HTTP + SSE（默认） | 本地 socket + JSON-RPC 2.0 + NDJSON 事件流 | 不兼容；改用 AG-UI 要额外起 HTTP endpoint 且只覆盖消息子集 |
| 能力范围 | 流式文本、工具调用、共享状态、推理、子 agent、生成 UI | 只需 Bot CRUD、消息时间线、QuestionCard、事件订阅；不解析 herdr-core 输出 | AG-UI 的大部分能力用不上；它也不覆盖 Bot 注册表/持久化/本地 daemon |
| 审批（HITL） | interrupt/resume（新 run 回答） | QuestionCard：`kind=question` + `answered` 消息，回答经 `hc send` 回 leader | 语义可映射，但 M1 的消息模型更简单更贴合 |

### 结论

1. **M1 不采用 AG-UI 作为 core↔desktop 或对外协议**：odela 的核心是“本地常驻 Bot 管理 + 消息中转/存储”，不是 run 流引擎；引入 AG-UI 会强迫把每个 Bot 造成 run 生命周期并另造 Bot CRUD/存储 API，成本大于收益。
2. **借鉴逐点、不引依赖**：
   - QuestionCard 继续用现有消息模型；后续需要结构化答案/超时/多问题时，参考 AG-UI 的 `reason`、`responseSchema`、`expiresAt` 字段语义，但不改线上协议名。
   - 未来若 Bot 需要流式输出，参考 `TEXT_MESSAGE_START/CONTENT/END` 的 open–content–close 约定在 odela 事件流里扩展，仍走 JSON-RPC/NDJSON。
   - 消息/事件保留 `id`、`ts`、`threadId`（=botId）这类稳定标识；不引入 `STATE_DELTA` 等不需要的机制。
3. **影响**：不新增依赖、不改 M1 协议。若以后要把 odela Bot 暴露给 AG-UI 客户端（如 CopilotKit 前端）或增加对外 agent endpoint，再新增一个**单向适配层**（把 odela 消息/QuestionCard 映射为 AG-UI run 事件），不影响本地协议。
4. **复审条件**：需要流式 token 输出、对外 agent endpoint、或接入 AG-UI 生态前端时。

参考：<https://www.copilotkit.ai/ag-ui>、<https://docs.ag-ui.com/spec/1.0/basic>、<https://docs.ag-ui.com/concepts/interrupts>、<https://docs.ag-ui.com/openbot>、<https://github.com/ag-ui-protocol/ag-ui>。

### AG-UI ≠ UI 框架；CopilotKit 前端也不适合作为 odela 的现成 chat UI

- **AG-UI 是协议**（事件类型/schema/传输绑定），本身不带 React 组件或样式。
- **CopilotKit 才是 UI 层**（MIT，`@copilotkit/react-core` 等）：提供 `CopilotKit`/`CopilotKitProvider` 与预置组件 `CopilotChat`、`CopilotSidebar`、`CopilotPopup`、Threads Drawer，以及 headless hooks/slots/CSS 变量定制；支持 React 18+ / Angular / Vue / React Native。
- 它的运行模型是：前端 SDK → **Copilot Runtime**（Node/Express/Hono/... 请求处理器，可配内置 agent 或转发外部agent）→ 以 **AG-UI** 事件流（SSE/WebSocket）与 agent 通信；线程/持久化/记忆由可选的 CopilotKit Intelligence（商业平台，有免费层）提供。
- **接 odela 的改造成本高、不契合**：odela daemon 不是 AG-UI run endpoint，而是本地 socket JSON-RPC + NDJSON 的多 Bot 管理/消息时间线。若用 CopilotChat：要么在 Electron main 里再跑一个 Node Copilot Runtime 并把 odela 消息/QuestionCard 翻译成 AG-UI run 事件（双向适配 + 额外进程），要么放弃现有 daemon协议；多 Bot（列表/摘要/切换）也不是 CopilotKit 的现成模型（它围绕单 agent 会话），其预置样式与 odela 布局（左栏 Bot 列表+状态摘要、右栏对话、QuestionCard）相冲，且与仓库“AI Elements + shadcn/ui”红线冲突。
- **结论**：odela desktop 不引入 CopilotKit/AG-UI 依赖，不复用其 chat 组件；只借鉴其“chat UI 分 slots（messageView/input/welcome）+ provider 注入”的组件组织思路。UI 自己按第 7 节栈实现。

## 7. UI 栈与组件来源（已定：ADR-0025）

对应决策记录：[ADR-0025](../decisions/0025-desktop-ui-stack.md)。

### desktop（Electron + React）

| 层 | 选型 | 说明 |
| --- | --- | --- |
| 运行时/构建 | Electron 45 + electron-vite + Vite | 沿用仓库已验证脚手架；不用 MyGo |
| UI | React 19 + TypeScript + Tailwind CSS 4 | 不写一次性手写 CSS |
| 基础组件 | shadcn/ui（Radix，preset `radix-vega`）+ Lucide 图标 | 按 shadcn 官方 CLI 生成源码进仓库；受保护目录 hash 校验（沿用 component-policy 机制，重写到新 desktop） |
| AI 界面 | AI Elements patterns（聊天气泡、输入框、QuestionCard/确认、状态提示等）以 composition 落在 `features/` | 不手写 primitive；不做第二套组件/图标库 |
| 布局 | 按新 odela 需求与正式 `apps/desktop` 布局，用 shadcn 组合实现（Sidebar/Resizable/Dialog/...） | 颜色/间距/圆角一律用 Tailwind token 与主题变量，不写一次性魔法值 |
| 状态/连接 | 自写轻量 state 层（useSyncExternalStore/Zustand 二选一，M1 不引额外库优先原钩子）+ main socket 客户端 | renderer 不碰 Node；事件流由 main 转 IPC |
| 动效 | CSS/Tailwind + tw-animate-css（或等价），尊重 reduced-motion；PixiJS 不做 |

- 不采用 CopilotKit / AG-UI 前端（理由见第 6 节）。
- 组件来源顺序保持仓库红线：AI Elements → shadcn/ui → Lucide；缺组件先停下来讨论，不自写 primitive。
- `docs/design/component-policy.md` 为适合新 desktop 的版本（无 Pi/旧 pane 条款）；lock 口径见该页；`apps/desktop/components.lock.json` 保护 `components/ui/**`、`lib/utils.ts`、`hooks/use-mobile.ts` 等官方生成文件（当前 31 个文件，以脚本/当前 lock 为准）；`styles.css`（产品主题 token）与 `app.css`（布局/焦点中和）是非受保护 app 文件，不入 lock。
- 界面以正式 `apps/desktop` 为准；不写一次性手写 CSS，不直接拷贝任何手写 CSS 到 renderer。

### 头像 BlobAvatar（已定）

- BlobAvatar 是**产品自有视觉插画**（非 UI primitive/非手搓控件），不引入头像库；实现为确定性 SVG（名称 → FNV-1a 哈希 → 路径/旋转/眼睛参数）。
- 颜色来自 daemon：新建时 `bots.suggest` / Bot 的 `color`；形状由 Bot 名字确定性派生（同一名字始终同一形状）。
- 评审只看与 bot 数据的一致性及可读性（在列表 28–40px、聊天/预览 72px 下可辨认），不按「图标库/组件来源」约束。

### mobile（后续里程碑）

- 旧 ADR-0015（gluestack + UniWind）已随旧 mobile 代码删除失效（历史见 git）；`apps/mobile` 本轮不建工程、后续未排期（ADR-0027 暂缓）。
- 结论：mobile 后续若启动，用 **Swift + SwiftUI 原生**（用户已定），启动时再写 Swift UI 栈决策与契约，不沿用 React Native/gluestack。

## 8. 未决

- daemon 开机自启实现（各平台）与 socket 路径规范细节（`ODELA_SOCKET` 已可覆盖）。
- `messages.answer` 与 `send_to_bot` 的最终签名细节（以 `contracts/openrpc.json` 当前版本为准，变化需同 PR 更新）。
- MCP 工具参数细节与 skill 文本的后续维护归属。
- odela-relay 协议与 iOS 客户端（移出本轮，后续未排期；ADR-0027 暂缓）。
- 应用内自动更新按 ADR-0026 启用 electron-updater：github feed `suj1e/odela-releases`、`latest*.yml`/blockmap/mac zip；`autoDownload = !manualRequired`（Windows/Linux 自动静默下载；macOS ad-hoc `manual-required` 不自动下载、前往下载页）、`autoInstallOnAppQuit = false`、所有平台 `disableDifferentialDownload = true`；状态 `disabled/idle/checking/not-available/available/downloading/downloaded/manual-required/error`（开发/未打包 `disabled`）；已自 **v0.1.75** 起发布（当前 v0.1.78；`v0.1.74` tag 冻结未发布、不含 updater）。
