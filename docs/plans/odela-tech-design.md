# odela 技术设计（core + desktop）

状态：设计草案 v0，与用户对齐中；需求见 [`refactor-product-requirements.md`](refactor-product-requirements.md)。原型：`prototype/odela-desktop/`。

## 1. 总体结构

```txt
Desktop（Electron main + React renderer） ─┐
CLI（odela ...） ────────────────────────┤  本地 socket + JSON-RPC 2.0 + NDJSON 事件流
Agent 侧 odela MCP（odela mcp，stdio） ────┤
                                            ▼
                                     odela daemon（Go，单二进制）
                                     ├─ Bot 元数据 + 消息时间线（JSONL，~/.odela/）
                                     └─ hc CLI ──> herdr-core ──> Bot 常驻终端（默认 agent：pi）
```

- **odela daemon**：Go 单二进制，含 `odela serve`（daemon）、`odela mcp`（stdio MCP bridge）与 CLI 子命令；用户级单实例（lock 文件）。
- **不依赖具体 agent**：只集成 herdr-core 的 `hc` CLI；Bot 里跑什么 agent 是启动配置，默认 pi。
- **不解析输出**：odela 不读终端屏幕、不解析 agent/herdr-core 的输出文本，不存 agent 会话。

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
| `events.subscribe` | NDJSON 事件流：`message.created`、`bot.created`、`bot.deleted`、`bot.status`（来自 `hc get` 的 OSC 7501 状态） |

- MCP 工具与 CLI 命令映射同一套方法：`list_bots`、`get_bot`、`create_bot`、`delete_bot`、`get_messages`、`send_to_bot`、`send_to_user`、`ask_user`。
- 传输：Unix domain socket（macOS/Linux）/ named pipe（Windows）；事件流 NDJSON。
- Bot 身份识别：`hc` 拉起 Bot 时注入 `ODELA_BOT_ID` 与 `ODELA_SOCKET`（本地 socket 路径）；Bot 侧调 `send_to_user`/`ask_user` 不传 botId 时按环境自动归属。

### 2.3 与 herdr-core 的集成（只用 `hc` CLI）

- **拉起**：`hc run --bg --name <bot> --cwd ~/odela-workspace/<bot> pi`（带 `ODELA_BOT_ID` 等 env）；从 `hc` 的 JSON 输出取终端地址写入 `meta.json.terminal_ref`。
- **送用户消息**：`hc send <terminal_ref> <text>`；失败时在时间线写系统提示（可见的失败），不静默。
- **状态（可选）**：`hc get <terminal_ref>` 的 `status.state`（idle/working/done/blocked/error）用于 typing/working 指示；不读屏幕。
- **删除**：`hc kill <terminal_ref>` → `hc rm <terminal_ref>` → 删 `~/.odela/bots/<id>/` → 删 `~/odela-workspace/<bot>`。
- **启动对账**：确保 `default` Bot 存在；对每个 Bot 检查终端是否存活，不存活则重新拉起。
- **目录命名**：`~/odela-workspace/<名字>`；名字校验（禁止路径分隔符等非法字符、禁止重名，重名加后缀）；新建默认随机名。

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
- **界面基准**：`prototype/odela-desktop/`（侧栏、对话流、QuestionCard、Composer、新建/删除/设置弹窗）。
- **typing/working 指示**：由 `bot.status`（`hc get` 状态）驱动，不用假定时器、不解析输出。
- **附件 `+`**：首版占位（提示 M2），不实现上传。
- **窗口生命周期**：关闭窗口即退出 desktop 进程；daemon 与 Bot 终端继续运行；托盘/开机自启后续再定。
- **原型演示逻辑**（自动回复、内置种子 Bot、重置演示数据）只属于原型，不进入正式实现。

## 4. CLI / MCP / skill

- CLI 子命令：`odela bots ls|new|rm`、`odela send <bot> "..."`、`odela messages <bot>`、`odela mcp` 等，逻辑复用 daemon API。
- `odela mcp`：stdio MCP server，转调 daemon；skill 为随产品发布的 Markdown 说明，由用户自行配置到 agent 上（odela 不注入配置）。

## 5. 明确不做

- 不解析 herdr-core / agent 输出或终端屏幕。
- 不存第二份 agent 会话，不做 harness adapter。
- 不做独立审批状态机（QuestionCard 仅为消息类型 + answered 标记）。
- 首版不做手机/relay、通知、附件、云端托管、多用户。

## 6. 未决

- MCP 工具参数细节与 skill 文本归属/位置。
- daemon 开机自启实现（各平台）与 socket 路径规范。
- 头像 blob 的生成规则（原型为颜色 + 由名字派生的 blob 形状）是否直接沿用。
- 现有仓库资产复用（Electron 桌面、Go CLI、relay）在需求定稿后单独评估。
- odela-relay 协议与 iOS 客户端（后续里程碑）。
