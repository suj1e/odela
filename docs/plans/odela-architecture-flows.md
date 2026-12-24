# odela 实现链路图（架构事实）

- 状态：实现事实梳理，代码为准；截至 **v0.1.78**（`origin/main` `1067f6c`，2026-12-24；v0.1.78 已发布，v0.1.75–v0.1.78 已发布；v0.1.74 tag 冻结无 release）。
- 范围：`apps/core`（`odelad`）+ `apps/cli`（`odela` / `odela mcp`）+ `apps/desktop`（Electron）+ `contracts/` + `scripts/` + `.github/workflows/`；含 M1、R2/R2-U/R3 与 #266/#269 `herdr-app` 集成。
- 不在本轮：`odela-relay` + iOS（ADR-0027 暂缓，`apps/relay`、`apps/mobile` 仅 README 占位）；`launchAtLogin` 不做；`0.1.74` tag 冻结无 release。
- 读图：框=进程/组件/存储；箭头=数据/控制流；时序图中的「daemon」指 `odelad`。本文只描述实现，不写进度；实现改动请同步更新本页相关图。

---

## 1. 进程与组件总览

```mermaid
flowchart LR
  subgraph U["用户与外部 Agent"]
    User["用户"]
    ExtAgent["外部 coding agent / IDE"]
    Magpie["magpie / agent instructions + skill（可选，用户配置）"]
  end

  subgraph D["Desktop 进程（Electron 45）"]
    Renderer["Renderer React 19 + Tailwind 4 + shadcn/ui + AI Elements<br/>Bot 列表 / 对话 / QuestionCard / 附件 / 搜索 / 设置"]
    Preload["Preload contextBridge<br/>window.odela 窄接口"]
    Main["Main DesktopRuntime<br/>窗口 / IPC / 托盘 / 通知 / 快捷键 / 偏好 / 附件协议"]
    MainDaemon["DaemonClient<br/>RPC 连接 + events 连接 + 断线重连"]
    Updater["UpdaterController + electron-updater"],
    HerdrInt["HerdrIntegration<br/>官方 herdr-app CLI"],
    Notif["Notification / Tray / globalShortcut / shell / dialog"]
  end

  subgraph C["CLI 进程（Go module apps/cli）"]
    CLI["odela CLI<br/>bots/send/messages/read/search/config"]
    MCP["odela mcp<br/>stdio MCP server（官方 Go SDK v1.9.1）"]
    Attach["attach.ImportPaths<br/>attachments.import/discard"]
  end

  subgraph Core["Daemon 进程 odelad（Go module apps/core）"]
    Sock["本地 socket JSON-RPC 2.0 + NDJSON<br/>Unix sock / Windows named pipe"]
    RPC["rpc Server / conn<br/>每连接请求串行 + events 事件泵"]
    Svc["service<br/>Bot 生命周期 / 消息 / 未读 / 附件 / 搜索 / 状态缓存"]
    Store["store（单写者）<br/>config/meta/read/messages/attachments"]
    Hub["hub 事件扇出（每订阅缓冲 64，慢订阅断开）"]
    HCClient["hc Client<br/>持久请求连接 hc connect"]
    HCEvents["hc WatchEvents<br/>独立 hc connect events.subscribe"]
    Lock["odela.lock 单实例锁"]
  end

  subgraph Data["本机数据"]
    Home["ODELA_HOME（默认 ~/.odela）<br/>config.json / bots/&lt;id&gt;/{meta,read,messages.jsonl} / attachments / odela.lock"]
    WS["ODELA_WORKSPACE_ROOT（默认 ~/odela-workspace）<br/>&lt;bot-name&gt;/ 工作目录"]
  end

  subgraph Herdr["herdr-core（hc 官方 API）"]
    HCDaemon["herdr-core server"]
    HCReq["hc connect（请求连接）"]
    HCEv["hc connect（events 连接）"]
    Leader["Bot hc 终端：pi leader<br/>env ODELA_BOT_ID / ODELA_SOCKET<br/>labels odela=managed, odela.bot=&lt;id&gt;"]
    Workers["leader 自己用 hc 派生的 worker / bot-sender 子终端"]
  end

  subgraph HA["herdr-app 窗口（可选集成，默认开）"]
    HerdrApp["herdr-app 窗口<br/>专用 space：odela bots（folder=workspaceRoot）<br/>Bot 终端以 tab 显示；用户其它 space/tab 不动"]
  end

  subgraph GH["GitHub 公开仓库 suj1e/odela-releases"]
    Feed["Release 资产：安装包 + latest*.yml + blockmap + mac zip + SHA256SUMS<br/>electron-updater github provider"]
  end

  User --> Renderer
  Renderer --> Preload --> Main
  Main --> MainDaemon --> Sock
  Main --> Updater
  Main --> HerdrInt
  Main --> Notif
  Updater <--> Feed
  HerdrInt -->|herdr-app ls / do ...| HerdrApp
  ExtAgent -->|MCP stdio| MCP
  Magpie -.->|instructions / SKILL.md| Leader
  CLI --> Attach
  CLI --> Sock
  MCP --> Attach
  MCP --> Sock
  Attach --> Sock
  Sock --> RPC --> Svc --> Store --> Home
  Store --> WS
  Lock -.-> Home
  Svc --> Hub --> RPC
  Svc --> HCClient --> HCReq --> HCDaemon
  HCEvents --> HCEv --> HCDaemon
  HCDaemon --> Leader
  Leader -.->|hc 派生子终端| Workers
  Workers -.->|可选 MCP / CLI| MCP
  HCDaemon <-->|terminal.keep / terminal.park| HerdrApp
  HerdrInt -->|读取 Bot 列表 / config.get| MainDaemon
```

**要点**

- **客户端都不碰存储**：Desktop main、CLI、MCP 只连本地 socket；`~/.odela` 唯一写者是 `odelad`（`store` 内全局锁串行）。
- **两个独立的 herdr-core 连接**：`hc connect` 持久请求连接（id 关联、超时、退避重连）与独立 `events.subscribe` 连接（快照 + 事件 + 心跳 + 重连）；`hc` 服务端托管 Bot 终端，桌面/daemon 退出不杀终端。
- **herdr-app 集成是可选展示层**：Desktop main 只调官方 `herdr-app` CLI，把 Bot 的 `terminal_ref` 以 tab 形式放入专用 space `odela bots`，不读写 herdr-app 内部文件/socket。

---

## 2. 传输、Socket 与契约

### 2.1 Socket 与环境变量

```mermaid
flowchart TD
  A["odelad 参数 --socket"] -->|最高| S["最终 socket 路径"]
  B["环境 ODELA_SOCKET"] -->|其次| S
  C["默认路径"] -->|最低| S
  C --> C1["Unix：&lt;ODELA_HOME&gt;/odela.sock"]
  C --> C2["Windows：\\\\.\\pipe\\odela"]
  D["ODELA_HOME（默认 ~/.odela）<br/>参数 --data-dir 优先"] --> C1
  E["ODELA_WORKSPACE_ROOT（默认 ~/odela-workspace）<br/>参数 --workspace-root 优先"] --> W["Bot 工作空间根"]
  F["ODELA_HC（默认 hc）<br/>参数 --hc 优先"] --> H["hc 可执行路径"]
  G["ODELA_BOT_ID"] --> M["Bot 侧 CLI/MCP 归属：<br/>send_to_user / ask_user / get_messages 省略 bot 时"]
```

- CLI 解析优先级：`--socket` > `ODELA_SOCKET` > 默认；`--data-dir` > `ODELA_HOME` > `~/.odela`。
- Desktop main `resolveDaemonEndpoint` 读取同样的 `ODELA_SOCKET` / `ODELA_HOME` / 平台默认；自动拉起 `odelad serve` 时注入 `ODELA_SOCKET=<解析后的 endpoint>`。
- daemon 单实例锁：`<ODELA_HOME>/odela.lock`（`O_EXCL` 创建，内容 `{pid, socket}`；若已存在则拨号探测旧 socket，能连上说明已有实例→报错退出；否则视为陈旧锁清理后重试，最多 2 次）。
- `~/.odela/` 布局（`contracts/storage.md`）：

```txt
<ODELA_HOME>/
  config.json                         # {"default_agent":"pi"}（原子写）
  odela.lock                          # daemon 单实例锁
  bots/<bot-id>/
    meta.json                         # id/name/color/avatar?/workspace/agent/terminal_ref/created_at
    read.json                         # {last_read_message_id: string|null, updated_at}
    messages.jsonl                    # 一行一条 Message（可含 attachments 元数据）
    attachments/<attachment-id>/
      meta.json                       # {id,name,mime,size,sha256,kind}
      blob                            # 原始字节（不可执行；目录原子 rename）
```

### 2.2 本地 JSON-RPC / NDJSON

```mermaid
sequenceDiagram
  autonumber
  participant C as 客户端（desktop main / CLI / MCP）
  participant D as odelad socket
  participant S as service + store
  participant H as hub

  C->>D: {"jsonrpc":"2.0","id":1,"method":"bots.list","params":{}}
  D->>S: dispatch 方法
  S-->>D: result
  D-->>C: {"jsonrpc":"2.0","id":1,"result":{...}}
  Note over C,D: 每条连接一行一个 JSON；连接可连续发多个请求；响应按 id 匹配；不保证顺序
  C->>D: {"jsonrpc":"2.0","id":2,"method":"events.subscribe","params":{}}
  D-->>C: {"jsonrpc":"2.0","id":2,"result":{"subscribed":true}}
  D-->>C: {"type":"message.created", ...}（无 jsonrpc/id 信封）
  S->>H: Publish(event)
  H-->>D: 订阅 channel
  D-->>C: {"type":"bot.unread", ...} / {"type":"bot.status", ...}
  Note over C,D: 事件可能先于触发它的 RPC 响应到达；客户端按 id/消息去重；事件流断线需重连并全量拉取
```

- 事件类型（6 种，`contracts/events.md` / `x-odela-events`）：
  - `message.created`：`{type, ts, botId, message, questionId?}`（`questionId` 仅 `messages.answer` 产生的用户回答指向问题消息）。
  - `bot.created` / `bot.updated`：`{type, ts, bot}`（完整 Bot）。
  - `bot.deleted`：`{type, ts, botId}`。
  - `bot.status`：`{type, ts, botId, status: idle|working|done|blocked|error|null, reason?}`；`reason` 仅在 `null` 时为 `no_status` / `terminal_missing`。
  - `bot.unread`：`{type, ts, botId, unreadCount, lastReadMessageId}`；新 `role=bot` 消息后（`message.created` 之后）或 `messages.markRead` 改变时推。
- 方法（19 个，`contracts/openrpc.json` OpenRPC 1.3.2，参数 `by-name`）：
  - 配置：`config.get`（只读有效配置：default_agent/workspace_root/data_dir）。
  - Bot：`bots.list`、`bots.get`、`bots.suggest`（无副作用，含 avatar/name/color/workspace）、`bots.create`、`bots.update`（仅 name/color/avatar，改名不改 id/workspace/终端）、`bots.delete`。
  - 消息：`messages.list`（after/limit，默认 200，1..1000）、`messages.markRead`（省略 upToMessageId=最新，只前进、幂等）、`messages.context`（围绕 messageId 的窗口，默认 100/最大 200）、`messages.sendToBot`、`messages.sendToUser`、`messages.askUser`、`messages.answer`。
  - 搜索：`search.query`（bots 名称 + messages 文本字面子串，大小写不敏感；snippet ≤120 字符；不建索引）。
  - 附件：`attachments.import`（daemon 复制本机绝对路径，不接受远程；≤20 MiB，白名单嗅探）、`attachments.read`（分块 base64，默认 512 KiB/最大 1 MiB）、`attachments.discard`（仅未引用）。
  - 订阅：`events.subscribe`（每连接一次；先 result 后事件）。
- 错误对象：`{code, message, data:{kind}}`；判定靠 `code`/`data.kind`，不靠 message 文本。错误码（`contracts/jsonrpc.md`）：

| code | kind | 场景 |
| --- | --- | --- |
| `-32700` | `parse_error` | 非法 JSON 行 |
| `-32600` | `invalid_request` | 缺 id/非 2.0/缺 method/重复 subscribe |
| `-32601` | `method_not_found` | 未知方法 |
| `-32602` | `invalid_params` | 参数缺失/类型/空文本/limit/offset/Bot 引用非法或歧义/改名冲突/非法 avatar/重复附件 id 等 |
| `-32603` | `internal_error` | daemon 内部 I/O/序列化错误 |
| `-32001` | `bot_not_found` | Bot 不存在 |
| `-32002` | `message_not_found` | answer/markRead/context 目标消息不存在 |
| `-32003` | `invalid_bot_name` | 名字不符合 `[a-z0-9][a-z0-9_-]{0,31}` |
| `-32004` | `invalid_color` | 非 `#rrggbb` |
| `-32005` | `not_a_question` | answer 目标不是 question |
| `-32006` | `question_answered` | 问题已回答 |
| `-32007` | `hc_failed` | `bots.create` 的 `hc terminal.run` 失败（回滚目录） |
| `-32010` | `attachment_not_found` | 附件不存在/不属于该 Bot/blob 缺失或大小不符 |
| `-32011` | `unsupported_attachment_type` | 内容/MIME 不在白名单（含 SVG/HTML/JS/可执行/压缩包等） |
| `-32012` | `attachment_too_large` | 单文件 >20 MiB |
| `-32013` | `too_many_attachments` | 单消息 >10 个附件 |
| `-32014` | `attachment_in_use` | 已被消息引用，不能 discard |
| `-32015` | `attachment_invalid` | 来源路径非法/非绝对/符号链接/非普通文件/空/不可读 |

### 2.3 契约单一事实源

- `contracts/openrpc.json`：OpenRPC 1.3.2，方法/错误码/参数与结果 schema 引用、`x-odela-events`、`x-odela-storage`。
- `contracts/schemas/*.schema.json`：JSON Schema 2020-12（primitives/config/meta/message/messages/bot/events/jsonrpc/attachment/read；`$id` 为 `urn:odela:contracts:schemas:...`）。
- `contracts/examples/*`：示例（JSON/JSONL/NDJSON），由 `scripts/check-contracts.mjs` 用 Ajv 8 + ajv-formats + 官方 meta-schema 存档校验。
- Go（`apps/core/internal/model`、`apps/cli/internal/daemontest`、`apps/cli/internal/mcp`）与 desktop `shared/protocol.ts` 手工对齐；`check-contracts` + 各端对齐测试保证一致；改动接口/事件/存储必须同 PR 改 contracts 与文档。

---

## 3. 消息链路

### 3.1 用户发消息 → leader；Bot 经 MCP 回报/提问 → 客户端

```mermaid
sequenceDiagram
  autonumber
  participant U as 用户（桌面 Renderer）
  participant M as Desktop Main / DaemonClient
  participant D as odelad（rpc → service）
  participant H as hc Client（持久请求连接）
  participant HR as herdr-core（hc API）
  participant L as pi leader（Bot hc 终端）
  participant W as bot-sender / worker（leader 用 hc 派生）
  participant MCP as odela mcp（stdio，官方 Go SDK）
  participant Ev as Desktop 事件流连接

  U->>M: Composer 发送文本/附件 chips
  Note over U,M: 附件先由 main 调 attachments.import（本机 dialog 取路径 → daemon 复制归档）得 attachment id
  M->>D: RPC messages.sendToBot {botId,text,attachments?}
  D->>D: 写 messages.jsonl（role=user，含附件元数据）<br/>append + hub.Publish(message.created)
  D-->>M: 事件 message.created（可能先于响应）
  D->>H: terminal.send（文本 + 附件行）
  H->>HR: hc connect JSON-RPC terminal.send
  HR-->>L: 粘贴文本 + Enter（hc send 会等待草稿/拒绝 blocked）
  alt hc send 成功
    D-->>M: result {message, delivered:true}
  else hc send 失败/blocked/终端未运行
    D->>D: 追加 role=system,kind=text 可见提示 + 推送 message.created
    D-->>M: result {message, delivered:false, notice}
  end
  L->>W: 经 hc 派生 worker/sender；按用户配置的 MCP + SKILL/instructions 行为
  W->>MCP: tools/call send_to_user 或 ask_user（可带本机路径附件）
  MCP->>D: attachments.import（如有附件）→ messages.sendToUser / messages.askUser
  D->>D: 写入 role=bot 消息；bot 消息后计算未读并推 bot.unread
  D-->>Ev: message.created（含 attachments 元数据）+ bot.unread
  Ev-->>M: 事件转发给 main
  M-->>U: IPC 事件 → renderer 更新对话流/未读/QuestionCard
  Note over M: main 同时按窗口焦点与规则触发系统通知（role=bot；失焦/隐藏；合并 2s/最长 5s）
```

- `messages.sendToBot` / `messages.answer` 的 `hc terminal.send` 文本：原文 + 每个附件追加 `[附件] <name> → <ODELA_HOME>/bots/<id>/attachments/<attachmentId>/blob`；纯附件消息 `text` 可空（`askUser` 仍要求非空）；失败写 `role=system` 提示不静默。
- `messages.sendToUser` / `messages.askUser` 不调用 `hc`；`role=bot`（含 question），顺序 `message.created` → `bot.unread`（若未读计数变化）。
- 发送/回答 RPC 会等待 `hc terminal.send`（最长 75s；桌面/CLI 对应放宽到 120s 超时）。

### 3.2 QuestionCard 回答链路

```mermaid
sequenceDiagram
  autonumber
  participant U as 用户（QuestionCard UI）
  participant M as Desktop Main
  participant D as odelad service/store
  participant H as hc Client
  participant L as pi leader

  U->>M: 选择选项或输入回答（可带附件）
  M->>D: RPC messages.answer {botId,messageId,text,attachments?}
  D->>D: 校验消息存在/kind=question/未回答；原子重写 messages.jsonl 将 answered=true
  D->>D: 追加 role=user 回答消息（含 attachments）；推送 message.created（带 questionId）
  D->>H: terminal.send（回答文本 + 附件行）
  H->>L: hc terminal.send 送回 leader（回答不是送到 sender 子终端）
  alt 发送成功
    D-->>M: {question(answered), message, delivered:true}
  else 失败
    D->>D: 追加 role=system 提示并推送 message.created
    D-->>M: {question, message, delivered:false, notice}
  end
  M->>M: 更新本地 QuestionCard 已回答 / 追加用户气泡
  Note over D,U: 其他客户端靠 message.created 的 questionId 在本地标记已回答或重新拉取 messages.list 对账
```

- 错误：目标不存在 `-32002`、非 question `-32005`、已回答 `-32006`、`text` 与 `attachments` 同时为空 `-32602`。
- 回答由用户/外部 agent 写为 `role=user` 消息并经 `hc send` 回到 Bot 的 leader；sender 子终端不会收到，不应轮询 `get_messages` 等回答（SKILL.md 约定）。

### 3.3 附件链路

```mermaid
sequenceDiagram
  autonumber
  participant U as Renderer Composer / 消息
  participant M as Desktop Main（AttachmentsService）
  participant D as odelad service/store
  participant FS as ~/.odela/bots/<id>/attachments
  participant P as 自定义协议 odela-attachment://

  U->>M: attachments.pick(botId,maxCount)
  M->>M: Electron dialog.showOpenDialog（multiSelections）
  loop 每个路径
    M->>D: attachments.import {botId,path（绝对路径）}
    D->>D: Lstat 普通非符号文件、≤20MiB、非空、内容嗅探白名单、basename 清洗、sha256
    D->>FS: 临时目录写入 blob/meta.json → rename 到 attachments/<a_id>/
    D-->>M: Attachment {id,name,mime,size,sha256,kind}（不含路径）
    M->>D: 失败时对已导入项 attachments.discard
  end
  M-->>U: 附件 chips（Attachment 元数据 + id）
  U->>M: sendToBot / answer 携带 attachments: [ids]
  M->>D: messages.sendToBot / answer
  D->>D: 校验 id 存在/属该 bot/≤10/不重复，写入消息元数据
  D-->>M: message.created（含 attachments）
  U->>M: 点击图片/打开/在文件夹显示
  M->>P: img src=odela-attachment://<botId>/<attachmentId>
  P->>D: attachments.read 分块（≤512KiB/1MiB）
  D-->>P: {data base64, offset, size, eof, mime}
  P-->>U: Response(Content-Type, no-store)
  M->>D: attachments.read 分块 → 写 app temp（安全名）→ shell.openPath / showItemInFolder
```

- 白名单（按内容魔数/校验，不信任扩展名）：`image/png` `image/jpeg` `image/gif` `image/webp`、`application/pdf`、`text/plain`、`text/markdown`、`application/json`、`text/csv`；拒绝 SVG/HTML/JS/可执行/压缩包等（`-32011`）；`kind` 仅 `image` / `file`；wire/存储元数据不含来源路径或主机路径。
- 存储/清理：Bot 删除时随记录目录一并删除；`Init` 对每个 bot 跑 `GCBotAttachments`（清理 `.staging-*` 与超过 24h 未被消息引用的附件目录）；`attachments.discard` 只删未引用附件；`attachments.read` 按 `(botId, attachmentId)` 校验与 id 正则，防路径穿越。
- Bot 附件（MCP）：`send_to_user` / `ask_user` 的 `attachments` 接收本机路径（≤10），`odela mcp` 先调 `attachments.import` 再带 id 发消息；失败/发送失败会尽力 `discard` 清理；`get_messages` 只返回附件元数据。

---

## 4. Bot 生命周期与存储

### 4.1 状态与生命周期

```mermaid
stateDiagram-v2
  state "不存在" as Absent
  state "已记录待拉起" as Recorded
  state "运行中（hc 终端 live）" as Live
  state "状态未知（终端缺失/无报告）" as Unknown
  state "已停止（删除中）" as Stopped

  [*] --> Absent
  Absent --> Recorded: Init 首启 default odela 或 bots.create
  Recorded --> Live: hc terminal.run 成功并写 terminal_ref
  Recorded --> [*]: terminal.run 失败，create 回滚 workspace 返回 -32007
  Live --> Live: hc events status 变化
  Live --> Unknown: 终端 finished/lost/removed 或无状态
  Unknown --> Live: 新 created/status 事件或重启对账重拉
  Live --> Stopped: bots.delete 执行 terminal.kill + terminal.rm
  Unknown --> Stopped: bots.delete
  Stopped --> [*]: 删记录目录与根内 workspace 并推 bot.deleted
  Live --> Recorded: daemon 重启 Init terminal.list 发现不存活
  Recorded --> Live: 对账 terminal.run 新终端
```

- **daemon 启动 Init（`service.Init`）**：确保 workspace root；若无 `default`（id/name 均为 `odela`）则创建 `meta.json`（颜色 `#3ecf9a`、avatar 按 id 派生、workspace `<root>/odela`）并 `MkdirAll`；遍历 `ListMeta` 确保 workspace/read.json 存在、跑附件 GC；调用 `hc.List`（labels `odela=managed`）对账：
  - `terminal.list` 失败：日志告警并**跳过对账**（不把失败当成全死，保留 `terminal_ref` 供下次启动）。
  - 存活（`state=="live"`）：沿用 terminal_ref，灌入状态缓存（不发送伪事件）。
  - 不存活/缺失：尝试 `terminal.rm` 旧 ref，再 `terminal.run` 新终端并原子写 `meta.json.terminal_ref`；失败则记录告警、状态缓存 `terminal_missing`。
- **`hc terminal.run` 参数**（`LaunchSpec`）：`argv: [agent]`（默认 `pi`）、`name`（`terminalName = filepath.Base(meta.Workspace)`，空则 meta.Name；因此改名不改终端名/workspace）、`cwd: workspace`、`env: {ODELA_BOT_ID, ODELA_SOCKET}`、`labels: {odela:"managed", "odela.bot": botID}`、`no_notify:true`、`no_parent:true`、`outlive_parent:true`；不包 shell/PowerShell；返回 `address` 写 `terminal_ref`。
- **`bots.create`**：`lifecycleMu` 串行；名字 trim/校验/去重后缀（同时检查已用 name 与 workspace 目录存在）、颜色选择、avatar 校验/按新 id 派生；建 workspace；`terminal.run` 失败→删 workspace 并返回 `-32007`；成功→写 meta、确保 read.json、状态缓存、推 `bot.created`；返回含未读/头像的完整 Bot。
- **`bots.update`**：`lifecycleMu` + per-bot lock；仅改 `meta.name/color/avatar`（至少一项）；改名 trim/合法校验、与其它 bot 重名返回 `-32602`（不自动后缀）；不改 id/workspace/terminal_ref/agent；原子写 meta；推 `bot.updated`。
- **`bots.delete`**：`lifecycleMu` + per-bot lock；`hc.Kill`（失败仅告警）→ `hc.Remove`（失败仅告警）→ 删 `bots/<id>/`（含 read/attachments）→ `os.RemoveAll(workspace)`（仅 `withinRoot(workspaceRoot, workspace)`，越界跳过告警）→ 清状态缓存 → 推 `bot.deleted`。
- **并发模型**：`lifecycleMu` 串行 create/delete/init/update 的分配段；`botLocks` 按 Bot 串行消息/附件/未读/状态相关写；`statusMu` 保护状态缓存且不跨 hc 调用；`store.mu` 串行文件读写。`ListBots`/`GetBot` 读缓存状态；`hc.List`/`hc.Run`/`hc.Send` 等不占用全局锁（`Send` 持该 bot 的 per-bot lock）。

### 4.2 状态（OSC 7501 / hc 官方事件）

```mermaid
stateDiagram-v2
  state "status: null + reason" as NullStatus
  state "idle" as Idle
  state "working" as Working
  state "done" as Done
  state "blocked" as Blocked
  state "error" as Error

  [*] --> NullStatus
  NullStatus --> Idle: 快照或 status 事件 idle
  NullStatus --> Working: status=working
  NullStatus --> Done: status=done
  NullStatus --> Blocked: status=blocked
  NullStatus --> Error: status=error
  Idle --> Working: status 事件
  Idle --> Done: status 事件
  Working --> Idle: status 事件
  Working --> Done: status 事件
  Working --> Blocked: status 事件
  Working --> Error: status 事件
  Done --> Idle: status 事件
  Done --> Working: status 事件
  Blocked --> Working: status 事件
  Blocked --> Idle: status 事件
  Error --> Idle: status 事件
  Error --> Working: status 事件
  Idle --> NullStatus: state!=live 或 status=null
  Working --> NullStatus: state!=live 或 status=null
  Done --> NullStatus: state!=live 或 status=null
  Blocked --> NullStatus: state!=live 或 status=null
  Error --> NullStatus: state!=live 或 status=null
  NullStatus --> NullStatus: reason 变化 no_status/terminal_missing
```

- 状态只来自官方 `events.subscribe` 的终端快照与 `status` 通知中的 OSC 7501 `status.state`；映射仅五态 `idle/working/done/blocked/error`；其余/无报告/终端不 live 一律 `null` + `reason`（`no_status` / `terminal_missing`），无第六态。
- 事件处理（`service.OnHCEvent`）：只消费 `status`/`created`/`finished`/`removed`/`lost`（其它 hc 事实类型如 `title`/`foreground`/`turn` 等忽略）；`created` 数据解析 Terminal（`terminal.Address` 缺省用事件 `terminal` 字段），按 `botIDByTerminal(address)` 匹配 meta.terminal_ref；`status` 解析 `data.status`；`finished`/`removed`/`lost` 置 `terminal_missing`；`OnHCSnapshot` 用新快照全量替换状态缓存（重连/`missed` 后的对账点）。只有值发生变化才 `hub.Publish(bot.status)`。

### 4.3 未读 / 已读

```mermaid
flowchart LR
  A["写入 role=bot 消息<br/>（sendToUser / askUser）"] --> B["读取 read.json 游标<br/>（缺失/损坏→迁移为最后一条已读并落盘）"]
  B --> C["unreadCount：游标之后 role=bot 的消息数<br/>不含 user/system"]
  C --> D{"新旧计数变化?"}
  D -->|是| E["先推 message.created<br/>后推 bot.unread {unreadCount,lastReadMessageId}"]
  D -->|否| F["不推 bot.unread"]
  G["messages.markRead {botId,upToMessageId?}"] --> H["upTo 省略=最新一条；指定必须存在 -32002<br/>只前进不后退；幂等"]
  H --> I["原子写 read.json"]
  I --> J["返回 {botId,lastReadMessageId,unreadCount}<br/>变化时推 bot.unread"]
```

- `read.json` 缺失/损坏（初始化失败或结构/时间/消息 id 校验失败）：记警告，按当前最后一条消息 id 初始化（旧历史视为已读）并落盘；未知游标按全部已读（0）处理。
- `Bot` wire 字段：`unread_count`（≥0）、`last_read_message_id`（string|null）；`unread_count` 只数游标之后 `role=bot`（含 question，无论 answered；不含 user/system）。
- 桌面行为：renderer `AppStore` 从 `bots.list`/`bot.unread` 更新；`MarkReadScheduler` 在窗口聚焦且选中某 Bot 时防抖 200ms、单飞调用 `messages.markRead`；主进程经 `uiReportState` 收到 `{selectedBotId, unreadTotal}` 更新托盘/badge 并抑制通知。

---

## 5. hc 官方 API 集成

```mermaid
flowchart TB
  subgraph HCClient["apps/core/internal/hc"]
    Req["requestConn：持久 hc connect 子进程<br/>stdin/stdout NDJSON JSON-RPC 2.0<br/>id 关联 pending、writeMu、stderr tail 4KB<br/>默认超时 10s；terminal.send 75s<br/>子进程退出→failPending→退避重连（100ms..2s）"]
    API["typed 方法<br/>terminal.run / send / get / kill / rm / list<br/>error {code,data.kind} 1:1 映射"]
    Watch["WatchEvents：独立 hc connect 子进程<br/>events.subscribe {labels:{odela:managed}}"]
  end
  subgraph Flow["事件处理"]
    Snap["subscribe result 快照 {seq,terminals}<br/>→ OnHCSnapshot 全量校准"]
    EvLoop["逐行通知<br/>method=event → Event；method=missed → 重订阅<br/>seq<=lastSeq 忽略；seq>lastSeq+1 视为缺口→重订阅<br/>heartbeat/其它通知：复位心跳计时"]
    Guard["订阅握手超时 ≥5s；订阅后心跳超时默认 45s<br/>连接退出/错误 → OnError → 指数退避重连"]
  end
  Req --> API
  API -->|terminal.run env/labels/no_parent/outlive_parent| HC["herdr-core server"]
  HC -->|terminal facts| Watch
  Watch --> Snap --> Svc["service.OnHCSnapshot / OnHCEvent"]
  Watch --> EvLoop --> Svc
  Watch --> Guard
  Svc --> Hub["hub bot.status"]
```

- 只通过官方 `hc connect`（JSON-RPC 2.0 行协议）与 `hc` 交互；**不**调用 `hc run/get/send` 文本 CLI、不解析终端屏幕/输出、不直连 herdr-core 内部 socket/数据库；不轮询 `hc get`。
- `hc` 请求方法 odela 使用：`terminal.run`、`terminal.send`、`terminal.get`、`terminal.list`、`terminal.kill`、`terminal.rm`、`events.subscribe`；参数 schema 见 `hc schema`，错误 `data.kind`（如 `blocked`、`finished`、`not_found`）保留在 `*hc.Error`。
- 请求连接配置：`autoUpdater` 无关；`hidewindow.Apply`（`SysProcAttr.HideWindow`）避免 Windows 弹控制台；`Enable` 环境继承（不覆盖 hc 终端身份变量）；请求超时见上；`Close` 关 stdin + Kill + Wait 回收（2s 等待 done）。
- 事件连接：`WatchEvents` 循环直到 ctx 取消；订阅成功前使用握手超时（≥5s），之后心跳超时（默认 45s，可配）；`missed`、序号缺口、子进程退出都触发退避重连并重新订阅取新快照；`created/status/finished/removed/lost` 之外的 hc 事实（`title`/`foreground`/`turn`/`labels`/`size`/`doc` 等）不计入业务，仅复位心跳并推进 seq。
- 状态：只读 `Terminal.status.state` 五态（OSC 7501），或 `null`+`reason`；不解析输出。
- 投递：`terminal.send` 的 `blocked`/失败不使 RPC 失败，而是落 `role=system` 可见提示 + `delivered:false` + `notice`；`terminal.send` 超时 75s（覆盖 hc 等待草稿/就绪）。
- 真实冒烟/测试：
  - fake：`apps/core/internal/fakehc` 实现官方 `hc connect` JSON-RPC 行协议（terminal.run/send/get/list/kill/rm/events.subscribe + snapshot/event/heartbeat/missed/seq gap/drop 等），由 `apps/core/internal/daemon`、`service`、`hc` 测试作为 `ODELA_HC` 假 `hc` 可执行使用；不模拟 CLI 文本。
  - 真实：`apps/core/internal/hc/real_smoke_test.go`（`ODELA_REAL_HC_SMOKE=1` 才跑）：`terminal.run` 直传 env 探针（测试二进制写 env.txt）+ 真实 `pi` 终端（live + OSC 7501 idle/working）+ 多行/连字符 `terminal.send` + Kill/Remove 清理；不进入 `just check` 默认依赖。

---

## 6. CLI / MCP / skill 链路

```mermaid
flowchart LR
  subgraph Entry["入口"]
    CLI["odela CLI 子命令<br/>bots ls/new/edit/suggest/rm<br/>send &lt;bot&gt; [text] [--attach PATH]...<br/>messages &lt;bot&gt; [--after] [--limit]<br/>read &lt;bot&gt; [--up-to]<br/>search &lt;query&gt; [--bot] [--limit]<br/>config / mcp"]
    MCP["odela mcp（stdio MCP，官方 Go SDK v1.9.1）<br/>8 工具：list_bots/get_bot/create_bot/delete_bot/<br/>get_messages/send_to_bot/send_to_user/ask_user"]
  end
  subgraph Transport["apps/cli/internal"]
    RPC["rpc.Client：每请求一条本地连接<br/>JSON-RPC 2.0 NDJSON；普通 30s / 长操作 120s<br/>自动拉起 odelad serve（同目录/PATH）"]
    Attach["attach.ImportPaths<br/>逐个 attachments.import → ids；失败 discard 回滚"]
    Skill["apps/cli/skill/odela/SKILL.md<br/>随包 resources/skill/odela/SKILL.md"]
  end
  Agent["Bot 内 agent（leader/sender）<br/>env ODELA_BOT_ID + ODELA_SOCKET"] -->|stdio MCP| MCP
  Agent -.->|用户配置的 instructions / skill| Magpie["magpie library instructions / skill（可选）<br/>可限定 ODELA_BOT_ID 条件"]
  Magpie -.-> Agent
  CLI --> RPC
  MCP --> RPC
  CLI --> Attach --> RPC
  MCP --> Attach
  RPC --> Socket["odelad 本地 socket"]
  Skill -.-> Agent
```

- **CLI** 只做参数解析/协议转换/人类或 JSON 输出；业务判断在 daemon；`odela send` 支持 `--attach` 纯附件（无 text）；`odela read` 调 `messages.markRead`；`odela search` 调 `search.query`；`odela bots edit` 调 `bots.update`。
- **CLI/MCP 自动拉起 daemon**：`rpc.Client.dial` 连接失败且 `autostart` 时找同目录或 PATH 下 `odelad` → 以 `serve --socket <path> [--data-dir <dir>]` 启动（env 去重：替换 `ODELA_SOCKET` / `ODELA_HOME`，`hideWindow`），轮询 socket 最多 5s（100ms 间隔）；找不到/超时给出明确文案。`odela mcp` 传 `autostart=true`，因此 MCP 首次调用也会拉起 daemon。
- **MCP**：官方 SDK 负责 stdio NDJSON 帧、`initialize`/`tools/list`/`tools/call`、参数 JSON Schema 校验与 `isError` 包装；8 个工具 handler 在 `internal/mcp/tools.go` 转调 daemon；`serverInfo.version` 来自 `internal/version.Version`（与 `odela --version`/ldflags 同源）。
- **ODELA_BOT_ID 归属**：MCP `send_to_user`/`ask_user`/`get_messages` 省略 `bot` 时用 `ODELA_BOT_ID`；`create_bot` 支持可选 `avatar`；`send_to_user`/`ask_user` 支持 `attachments` 本机路径（≤10，先 import 再发）；`get_messages` 省略 `bot` 时也按环境归属；`send_to_bot` 仅 `bot`+`text`（无附件，外部 agent 走 CLI `--attach`）。
- **skill / instructions**：odela 不注入 MCP/skill 配置；用户需两步配置（① MCP server 指向 `odela mcp`；② 把 SKILL.md 或其行为指令配置为 agent 的 instructions/skill，否则 agent 只在终端回复、桌面看不到）。安装包含 `resources/skill/odela/SKILL.md`；SKILL 约定 send_to_user 回报、ask_user 提问、回答由 leader 经 hc send 接收、sender 不轮询、附件路径/错误码/CLI 等价命令；可选 magpie：instructions（`magpie library instructions set` + sync）或 library skill（`magpie library skill hand-over odela`、`skill agents ...`、sync），可条件限定仅在设置 ODELA_BOT_ID 的会话生效；不依赖 magpie（其他 agent 按其机制配置）。
- **真实外部 agent/leader 调用回流**：外部 agent 通过 MCP/CLI 调 `send_to_bot` → daemon 写时间线并 `hc terminal.send` 到 leader；leader 或 leader 派生的 sender 在 Bot 终端内调 MCP `send_to_user`/`ask_user` → daemon 写时间线 → 桌面/客户端事件流显示；回答 QuestionCard → 用户消息经 `hc send` 回 leader。

---

## 7. Desktop 内部链路

```mermaid
flowchart TB
  subgraph Main["Electron Main（desktop-runtime.ts）"]
    Life["app.whenReady → DesktopRuntime.start<br/>AUMID（打包 com.odela.desktop / dev .dev）<br/>single-instance lock（第二实例聚焦）"]
    Pref["PreferencesStore<br/>userData/preferences.json（原子写，5 字段）"]
    Tray["TrayController + buildTrayMenuTemplate<br/>打开/隐藏、未读数、设置、检查/重启更新、退出"]
    Noti["DesktopNotifier<br/>Notification.isSupported + Notification<br/>2s 防抖/5s 窗口合并；点击 navigate"]
    Short["ShortcutController<br/>CommandOrControl+Shift+O 开关/注册失败提示"]
    Win["createMainWindow + bindMainWindow<br/>close→hide/close 决策；focus/blur 更新托盘"]
    Att["AttachmentsService + odela-attachment:// 协议"]
    Upd["UpdaterRuntime（见 §8）"]
    Herdr["HerdrIntegration（见 §9）"]
    IPC["registerIpcHandlers<br/>固定窄通道 + ipcMain.on(ui-report-state)"]
    DC["DaemonClient（RPC + events + onConnectFailure）"]
  end
  subgraph Preload["Preload"]
    PB["contextBridge 暴露 window.odela<br/>固化方法/通道，无任意 invoke"]
  end
  subgraph Renderer["Renderer（React）"]
    Store["AppStore（useSyncExternalStore）<br/>daemon-slice / search-slice / desktop-settings-slice / reducer"]
    MR["MarkReadScheduler（防抖 200ms + 单飞）"]
    UI["App / BotSidebar / ChatPane / Composer / QuestionCard<br/>MessageAttachments / EditBot/NewBot/Delete 弹窗 / Search / Settings"]
  end
  Life --> Pref & Tray & Noti & Short & Win & Att & Upd & Herdr & IPC & DC
  Win --> PB --> Store
  IPC --> PB
  Store --> MR -->|messages.markRead| IPC
  Store -->|uiReportState| IPC --> Tray
  Noti -->|navigate / open-settings| IPC --> Store
  Tray -->|show/hide/open settings/check update| Win & Noti & Upd
  Store --> UI
  DC -->|RPC 请求| IPC
  DC -->|daemon 事件 → BridgeEvent| IPC
  DC -->|bot events| Noti
  DC -->|bot events| Herdr
  DC -->|listBots/config| Herdr
```

- **启动**：`index.ts` 先注册 `odela-attachment` privileged scheme；`acquireSingleInstance`；`whenReady` → `DesktopRuntime.start()`：`applyDockIcon`、AUMID、加载/创建 `preferences.json`、`desktopInfo`（产品版本）、创建并启动 updater、构造 `HerdrIntegration`、Tray、Notifier、Shortcut、IPC、绑定 daemon（连接成功时拉 `bots.list` 填 BotDirectory 并触发 herdr 同步；`onConnectFailure` → `startDaemonIfNeeded`）、创建窗口、`client.start()`、`updater.start()`、`tray.update()`。
- **DaemonClient**：`DaemonRpc` 持单条请求 socket（`id` 匹配，超时 20s；`sendToBot`/`answer`/`attachments.import` 等长操作 120s）；`DaemonEventStream` 持独立事件 socket（`events.subscribe`，500ms 起指数退避到 5s，断线重连后由 renderer 重新 `refreshAll`）；首次连接失败（`ECONNREFUSED`/`ENOENT`）触发 `onConnectFailure` → `startDaemonIfNeeded`（探活 socket → 查找 `resources/bin`→可执行同目录→PATH 的 odelad → detached spawn `serve` + `ODELA_SOCKET` → 等 socket 最多 2s，给出中文 hint）。
- **Daemon 事件流（main）**：`DaemonEvent` 严格按契约解析；`routeMainDaemonEvent`：`bot.created/updated` → BotDirectory upsert；`bot.deleted` → remove；`message.created && role=="bot"` → `notifier.notifyBotMessage`；同时 `bot.created/updated/deleted` 触发 `herdr.sync()`；所有事件经 `bridgeEvent` IPC 转发 renderer。
- **Renderer 状态**：`AppStore` 订阅 bridge；`daemon-slice` 负责 bots/messages/未读/附件/搜索/QuestionCard 等 daemon 数据与动作；`desktop-settings-slice` 负责 preferences/capabilities/updater/herdrStatus；`search-slice` 调 `search.query` + `messages.context` + `MessageScroller.scrollToMessage` 定位高亮；`MarkReadScheduler` 在焦点/选中/新 bot 消息时调度 `messages.markRead`（200ms 防抖、单飞、失败留给下次事件）；`uiReportState` 把 `{selectedBotId, unreadTotal}` 报给 main 更新托盘/应用 badge、抑制通知；`navigate`/`open-settings` 事件驱动跳转/打开设置。
- **附件协议**：main `protocol.handle('odela-attachment', ...)` 只接受 `odela-attachment://<botId>/<attachmentId>` 形式；`AttachmentsService.readForProtocol` 通过 `attachments.read` 分块取全部（≤20MiB，最多 64 轮，校验 offset/size/type/eof），返回 `Content-Type` canonical mime + `Cache-Control: no-store`；404 不泄露细节。打开/在文件夹显示则由 main 读全量写 `app temp/odela-attachments/<attachmentId>/<安全名>` 再 `shell.openPath`/`showItemInFolder`；renderer 永不接触主机路径。
- **Preferences**（`userData/preferences.json`，v1，main 单写者，原子 temp+rename，缺字段/损坏回退默认并告警）：`closeToTray:true`、`notificationsEnabled:true`、`globalShortcutEnabled:true`、`autoCheckUpdates:true`、`showBotInHerdrApp:true`。实际更新时：`onPreferencesUpdated` 应用快捷键/自动检查/herdr 同步/tray；`launchAtLogin` 不存在（leader 决定不做）。
- **窗口/托盘/通知/快捷键**：
  - 关窗决策 `decideWindowClose`：`isQuitting`→关闭；`darwin`→隐藏（Dock 可恢复，Cmd+Q 退出）；`closeToTray && trayAvailable`→隐藏；否则关闭。Linux 无托盘降级关闭；托盘不可用 capability 上报，Settings 禁用/说明。
  - 托盘菜单：显示/隐藏 odela、`未读：N`（禁用项）、设置…、检查更新/下载中/重启以更新/前往下载页（按 updater state）、退出 odela；点击托盘切换窗口；`updateTray` 由窗口可见性/未读/updater 状态驱动。
  - 通知：仅 `role=="bot"`、通知开关开、窗口未聚焦或不可见时触发；标题 Bot 名（BotDirectory 缓存，未知时查 `bots.list`）；正文折叠空白、≤120 字、question 前缀「需要你拍板：」、纯附件为「发送了附件：names」；同 Bot 2s 静默合并、最长 5s 窗口；多条合并为「{Bot 名}：N 条新消息」；点击 → 显示窗口 + `navigate {botId}`；失败/不支持显式记录 capability；不伪造成功。
  - 快捷键：`CommandOrControl+Shift+O` 注册/注销，失败为 `failed` 并提示，不阻塞启动；退出 `dispose`。
  - 单实例：`requestSingleInstanceLock`，第二实例触发 `showMainWindow`。
- **设置弹窗**：通用偏好（关窗退出=取反 closeToTray、桌面通知、全局快捷键、在 herdr-app 显示 Bot 终端）+ 更新分区（版本/自动检查/检查/下载/进度/重启安装/前往下载页/错误重试/不可用说明）+ 配置（config.get 只读）与关于；所有状态来真实 daemon/main，不展示假数据。

---

## 8. 自动更新链路（R2-U）

```mermaid
stateDiagram-v2
  [*] --> disabled: 未打包/开发态
  [*] --> idle: 打包且启用
  idle --> checking: 手动检查 / 启动延迟 5s 自动检查 / 每 6h（autoCheckUpdates=true）
  checking --> not-available: 无新版本
  checking --> available: 有新版本（可自动安装平台）
  checking --> manual-required: 有新版本（manualRequired=true：mac ad-hoc / Linux 无 APPIMAGE 或不可写）
  checking --> error: 检查失败（网络/404/校验等→固定中文文案）
  available --> downloading: 静默下载（autoDownload=true，进度 200ms 节流）
  available --> downloading: 用户点「下载更新」/download()
  downloading --> downloaded: 下载完成（percent=100）
  downloading --> error: 下载失败/校验失败
  error --> checking: 重试/再次检查
  not-available --> checking: 手动检查
  downloaded --> [*]: 用户确认「重启安装」→ onBeforeInstall(isQuitting=true) → quitAndInstall(true,true)
  manual-required --> [*]: 前往下载页（openExternal）
  disabled --> [*]
```

```mermaid
flowchart LR
  Dev["源码 tag v0.1.N（package.json 版本源）"] --> CI["ci.yml: just check + just build"]
  Dev --> Prep["prepare-release.yml（手动）<br/>读最大 v0.1.N → 下一 patch<br/>改 package.json + CHANGELOG → release/vX 分支 + PR"]
  Prep --> PR["PR 合并 main"]
  PR --> Tag["tag-release.yml（main ci 成功后）<br/>版本 > 最新 tag 且 tag 不存在→ annotated tag + push（RELEASE_TOKEN）"]
  Tag --> Rel["release.yml（tag v0.1.*）<br/>validate tag=version → check just check → package 矩阵"]
  Rel --> Pkg["package.mjs（三平台）<br/>Go 构建带版本 ldflags；electron-vite build；<br/>暂存 bin/skill；electron-builder（publish github）<br/>→ 安装包 + latest*.yml + blockmaps + mac zip + app-update.yml"]
  Pkg --> RC["release-check.mjs + updater-feed.mjs<br/>tag/version、依赖/配置、feed sha512/size/blockmap、<br/>随包 odelad/odela --version、app-update.yml、skill 一致性、<br/>asar 内容与生产依赖闭合、SHA256SUMS"]
  RC --> Pub["publish job（RELEASE_TOKEN）<br/>汇总三平台资产 + 统一 SHA256SUMS<br/>发布 suj1e/odela-releases 公开 Release（非 draft）"]
  Pub --> Feed["GitHub Releases feed<br/>latest.yml / latest-mac.yml / latest-linux.yml + assets"]
  Feed --> Upd["桌面 main electron-updater（github provider）<br/>resources/app-update.yml → suj1e/odela-releases<br/>静默下载 → 提示重启（不强制）"]
  Upd --> Win["Windows NSIS：quitAndInstall → 安装器 customCheckAppRunning<br/>按安装目录停 odela/odelad/odela-core/relay → 替换文件 → 重启桌面<br/>新桌面拉起新 odelad 对账认领 hc Bot 终端；~/.odela 保留"]
  Upd --> Mac["macOS ad-hoc：codesign 无 Developer ID → manualRequired<br/>检查到新版本→manual-required→前往下载页 release/latest"]
  Upd --> Lin["Linux AppImage：APPIMAGE 存在且目录可写→应用内更新；否则 manual-required"]
```

- 实现位置：`apps/desktop/src/main/updater/{electron-updater.ts, updater-controller.ts, platform.ts}`、`src/shared/updater.ts`、`src/renderer/src/features/settings/settings-update-section.tsx`、`apps/desktop/src/main/runtime-helpers.ts`（确认弹窗、下载页）、`scripts/package.mjs`、`scripts/release-check.mjs`、`scripts/updater-feed.mjs`、`scripts/nsis/installer.nsh`、`electron-builder.yml`、`.github/workflows/{ci,prepare-release,tag-release,release}.yml`。
- 关键参数：启动延迟 5s、自动检查间隔 6h、下载进度节流 200ms、`autoInstallOnAppQuit=false`（不强制/退出不自动安装）、`autoDownload=!manualRequired`（Win/Linux 自动静默下载；macOS manual-required 不自动下载）、`disableDifferentialDownload=true`（所有平台；blockmap 仍生成/上传供 feed 校验，运行期走完整下载）、Windows `autoUpdater.installDirectory = dirname(app.getPath('exe'))`；日志写 `userData/logs/updater.log`（不写 token/路径细节）。
- 平台判定（`isAutoInstallSupported`）：`win32` 允许；`darwin` 执行 `/usr/bin/codesign -dv --verbose=4 <exe>` 且含 `Authority=Developer ID Application` 才允许，否则 `manualRequired`（`autoDownload=false`，发现更新→`manual-required`，不调用 `downloadUpdate`/`quitAndInstall`，只 `shell.openExternal(DOWNLOAD_PAGE_URL)`）；`linux` 需 `process.env.APPIMAGE` 存在且其目录可写，否则 `manualRequired`；开发态/未打包 `disabled`。
- `electron-builder.yml`：`publish: {provider: github, owner: suj1e, repo: odela-releases, releaseType: release}`；mac `dmg` + `zip`；`nsis`（`oneClick:false`、`perMachine:false`、`include: ../../scripts/nsis/installer.nsh`）生成 `.exe.blockmap`/`latest.yml`；Linux AppImage 生成 `latest-linux.yml`（`blockMapSize`，内嵌 blockmap）；`files: out/** + package.json`（不排除生产 `node_modules`，electron-updater 生产依赖闭合进 `app.asar/node_modules`）；`extraResources`：`build/bin`→`bin`、`build/skill`→`skill`、CHANGELOG、图标。
- Release 资产（每平台，由 `updater-feed.mjs` 统一校验）：Windows `odela-<v>-win-x64.exe` + `.exe.blockmap` + `latest.yml`；macOS `odela-<v>-mac-arm64.dmg` + `.zip` + `.dmg.blockmap` + `.zip.blockmap` + `latest-mac.yml`；Linux `odela-<v>-linux-x64.AppImage` + `latest-linux.yml`；`SHA256SUMS` 覆盖全部发布资产；`app-update.yml` 随包指向 `suj1e/odela-releases`。
- NSIS hook（`scripts/nsis/installer.nsh`）：`customCheckAppRunning` / `customUnInstall` 调 `_odela_stop_install_processes`：读取 `$INSTDIR` 与注册表 Uninstall `InstallLocation`/`DisplayIcon` 得到安装目录；PowerShell `Get-CimInstance Win32_Process` 按允许进程名（`odela.exe`、`odela-core.exe`、`relay.exe`、`odelad.exe`）且 `ExecutablePath` 位于安装目录内过滤，循环最多 40×250ms `Stop-Process -Force`，仍有残留退出码 4；PowerShell 不可用时兜底 `taskkill /F /IM` 各允许名。只按路径过滤避免误杀无关进程。
- 版本与发布：`v0.1.78` 为当前最新发布（2026-12-24；tag `v0.1.78`=`69ae42bb` → main `7036cf8`，Release <https://github.com/suj1e/odela-releases/releases/tag/v0.1.78>，11 资产）；`v0.1.75–v0.1.77` release 保留；`v0.1.74` tag 冻结保留、无 release、不含 updater（0.1.74/0.1.73 用户需手动安装首个含 updater 版本一次）；`v0.1.75+` 可应用内更新；不移动/删除 tag、不重用版本号；失败重试复用未发布版本，已发布后发新 patch。`RELEASE_TOKEN` 仅 CI 用（`suj1e/odela` contents+PR write；`suj1e/odela-releases` contents write），应用内 feed 为公开仓库，不嵌入 token。

---

## 9. herdr-app 集成链路（可选显示，默认开启）

```mermaid
sequenceDiagram
  autonumber
  participant Main as DesktopRuntime / bindRuntimeDaemon
  participant Herdr as HerdrIntegration
  participant CLI as herdr-app CLI（execFile, 4s 超时, windowsHide）
  participant Store as 本地偏好/daemon
  participant App as herdr-app 窗口

  Main->>Herdr: sync()（触发：daemon 连接成功 + listBots；bot.created/updated/deleted；偏好 showBotInHerdrApp 变化）
  Herdr->>Herdr: 单飞：syncing=true；期间新触发排队 queued=true，结束后再 sync
  alt 偏好关闭
    Herdr->>CLI: ls 读取布局（若 owned 非空）
    CLI->>App: herdr-app ls（JSON spaces/tabs/terminals）
    Herdr->>CLI: 对 owned 且仍在 pane 的 terminal 调 terminal.park --terminal <ref>
    Herdr-->>Main: status disabled（无 owned 直接 disabled；失败 error，保留 owned 待重试）
  else 偏好开启
    Herdr->>CLI: herdr-app ls
    CLI-->>Herdr: layout {spaces, panes, locations, activeSpaceId, activeTabId}
    Herdr->>Store: bots.list / config.get（workspace_root）
    Store-->>Herdr: desired = 各 Bot.terminal_ref；workspaceRoot
    Herdr->>Herdr: findBotsSpace(name="odela bots", folder=normalize(workspaceRoot))<br/>无且 desired>0 → space.new --name odela bots --folder <root> --focus false<br/>记录初始 shell tab 待清理
    Herdr->>Herdr: computePlacementPlan(adopt/keep/migrate/park/forget)<br/>只管理 owned ∪ 目标 space 识别项
    Herdr->>CLI: park 不再 desired 的 owned（若在 pane）；迁移项先 park 再 keep
    Herdr->>CLI: space.select --id <odela bots>
    Herdr->>CLI: terminal.keep --terminal <ref> --place tab（逐个）
    Herdr->>Herdr: 若新建时有初始 shell tab 且已成功放入终端：tab.close --id <tab> --confirmed true
    Herdr->>CLI: 恢复原显示：space.select --id originalSpaceId；若原本在目标 space 或切换过且原 tab 仍有效：tab.select --id originalTabId（finally 路径，失败也尝试恢复）
    Herdr-->>Main: status synced / error / unavailable（herdr-app 未运行/失败静默降级，不弹窗）
  end
  Main-->>Renderer: bridgeEvent herdr-status（Settings 显示真实状态文案）
```

```mermaid
flowchart TB
  LP["herdr-app ls 解析 layout<br/>spaces(id,name,folder,active,tabs[terminals,pane])<br/>panes 含嵌套 sub_agents"] --> Find{"存在 name=odela bots 且<br/>folder=normalize(workspaceRoot)?"}
  Find -->|是| Plan["adopt：已在目标 space 且有 pane<br/>keep：不在 pane 或需迁移<br/>migrate：在其它 space 有 pane → park 后再 keep<br/>park：owned 不再 desired 且在 pane<br/>forget：owned 不再 desired 且已不在 pane"]
  Find -->|否且 desired 非空| New["herdr-app do space.new<br/>--name odela bots --folder workspaceRoot --focus false<br/>记 initialTabId"]
  Find -->|否且 desired 空| None["不创建 space；synced '没有需要显示的 Bot 终端'"]
  New --> Plan
  Plan --> Keep["按需 space.select 目标 → terminal.keep --terminal ref --place tab<br/>清理 initialTab（确认放入成功后才关；失败下次重试）"]
  Keep --> Restore["restoreHerdrView：space.select 原 space；必要时 tab.select 原 tab<br/>失败 → error 状态且不伪造成功"]
```

- 触发：`bindRuntimeDaemon` 在 daemon 连接成功并 `listBots` 后 `onBotChange`；`bot.created`/`bot.updated`/`bot.deleted` 事件；`onPreferencesUpdated` 且 `showBotInHerdrApp` 变化；同步为单飞+排队合并。
- 只调用官方 `herdr-app` CLI（`execFile('herdr-app', args)`，`windowsHide`，超时 4s，`maxBuffer` 4MB；继承 `HERDR_APP_HOME` 等环境；不读写 herdr-app 内部文件/socket）：实际子命令 `ls`、`do space.new --name ... --folder ... --focus false`、`do space.select --id <id>`、`do terminal.keep --terminal <ref> --place tab`、`do terminal.park --terminal <ref>`、`do tab.select --id <id>`、`do tab.close --id <id> --confirmed true`（已对安装的 `herdr-app commands` 核对这些命令/参数存在）。
- 专用 space：名称固定 `odela bots`、folder 为 `config.get.workspace_root`（默认 `~/odela-workspace`；Windows 盘符路径统一小写比较）；复用同名同 folder 的既有 space；只清理自己新建 space 的初始 shell tab；不调用 `space.close`/`pane.close`/`terminal.kill`；不 park 非本集成跟踪/迁移的 pane；用户其它 space/tab 保持不动。
- 显示恢复：同步前记录 `activeSpaceId`/`activeTabId`；只有在确实切到目标 space 或原本就在目标 space 时才恢复；`finally` 中执行，失败返回 error 状态（如「无法恢复原显示」），不伪造成功。
- 状态与降级：`idle/synced/disabled/unavailable/error`；`herdr-app` 未安装/窗口未运行（`ls` 失败）→ `unavailable`，不弹窗、不影响桌面聊天/daemon；`ls` 无法解析→`error`；`space.new`/`keep`/`park` 部分失败→保留 `owned` 下次重试；Settings「在 herdr-app 中显示 Bot 终端」开关（`showBotInHerdrApp`，默认 true）与真实状态文案。
- 跟踪边界：`owned` 是 Desktop main 内存集合（本次运行内 adopt/keep/migrate 的 terminal）；桌面重启后若开关仍开，通过 `ls` 布局将已在 `odela bots` 的 desired terminal 重新 adopt；若在禁用状态下重启，`owned` 为空，不会主动查找/收回之前放入的 Bot 终端（只 park 本次 owned）；这是当前实现边界。
- 手测隔离：`just smoke-desktop` / `e2e-r2-desktop` 用独立 `HERDR_APP_HOME`，避免触碰真实 herdr-app 窗口。

---

## 10. 测试与发布链路

```mermaid
flowchart TB
  subgraph Check["just check（唯一门禁）"]
    CD["check-docs<br/>必需文件、链接、AGENTS 行数、ADR 命名"]
    CL["check-layout<br/>行数/垃圾场/package main 位置/边界"]
    CC["check-contracts<br/>OpenRPC meta + JSON Schema 2020-12 + Ajv examples"]
    CM["check-components<br/>components.lock.json hash（31 文件）"]
    CG["check-go<br/>core/cli 各 Go module vet + test（含 fake hc e2e）"]
    CDK["check-desktop<br/>tsc node+web + vitest（main/preload/shared/renderer）"]
  end
  subgraph Real["R3 真实/隐藏验收（隔离临时目录）"]
    E1["just e2e-m1（scripts/e2e-m1.mjs）<br/>真实 odelad + hc + pi + CLI/MCP；不启动 Electron"]
    E2["just e2e-r2（scripts/e2e-r2.mjs + e2e-r2-desktop.mjs）<br/>真实 core/CLI（未读/附件/编辑/搜索/read 迁移）+ 真实 desktop↔daemon"]
    E3["just e2e-r2-desktop（scripts/e2e-r2-desktop.mjs）<br/>隐藏 Electron --hidden + CDP：真实 Bot/未读/附件/QuestionCard/搜索定位/标读/编辑/偏好"]
    SM["just smoke-desktop（apps/desktop/scripts/smoke.mjs）<br/>隐藏窗口 + smoke daemon（假 hc 协议）截图/焦点/交互/console error"]
  end
  subgraph Pack["本地打包"]
    B["just build<br/>build-go（build/bin/odelad、odela）+ build-desktop（apps/desktop/out）"]
    PK["just package -- --platform <os/arch><br/>scripts/package.mjs（Go ldflags 注入版本 + electron-vite + electron-builder）"]
    RC["just release-check -- --platform <os/arch><br/>scripts/release-check.mjs + scripts/updater-feed.mjs"]
  end
  CD & CL & CC & CM & CG & CDK --> RC
  B --> PK --> RC
  E1 & E2 & E3 & SM -.->|发布前验收| RC
```

- **`just check`** 组成：`check-docs` + `check-layout` + `check-contracts` + `check-components` + `check-go` + `check-desktop`（typecheck + vitest）。`check-go` 遍历 `apps/core`、`apps/cli` 两个 Go module（`GOWORK=off`），跑 `go vet ./...` + `go test ./...`。`check-desktop` 跑 `tsc --noEmit -p tsconfig.node.json` + `-p tsconfig.web.json` 与 `vitest run`。
- **Go 测试层次**：`model` 契约 examples 对齐/错误码；`store` JSONL/read/attachments/GC/损坏容错；`socket` Unix socket + Windows pipe；`hc` 请求连接/并发 id/超时重连/事件订阅快照/missed/seq gap/heartbeat/真实事件 fixture（`testdata/real_events.ndjson`）；`service` 生命周期/未读/附件/搜索/状态事件/慢 hc 隔离；`daemon` e2e 用 fake hc JSON-RPC 协议 + 实际 RPC/events/single-instance/重启对账；`hc/real_smoke_test.go` 真实 hc+pi（`ODELA_REAL_HC_SMOKE=1` 手动/显式运行，不进入默认门禁）。
- **CLI 测试**：`internal/daemontest` fake daemon（socket JSON-RPC，分文件 fake_bots/messages/read/search/attachments）+ 契约对齐测试（解析 contracts/openrpc.md 等）覆盖 CLI 子命令/MCP 8 工具/import 回滚/错误；MCP 使用官方 SDK 测试 initialize/tools/list/tools/call/isError。
- **Desktop 测试**：main（daemon endpoint/wire/rpc/events/launcher/preferences/notifications/tray-menu/shortcuts/single-instance/window-behavior/attachments/updater controller+platform/herdr integration/layout/failures）+ preload 测试 + shared protocol 对齐 contracts + renderer（reducer/selectors/slices/features/timeline/QuestionCard/search/attachments/settings updater/preferences/herdr 状态/错误映射）+ components lock hash 校验（`scripts/check-components.mjs`；新增组件必须走 shadcn 官方 CLI 重建 lock）。
- **隐藏 smoke/e2e**：`smoke-desktop` 启动构建后的隐藏 Electron（`--hidden`/`ODELA_SMOKE_HIDDEN=1`、`--remote-debugging-port` CDP、独立 profile、临时 `ODELA_SOCKET`、`HERDR_APP_HOME`，`windowsHide`），由 `smoke-daemon.mjs` 提供协议假 daemon（含假 hc）并截图/检查焦点无壳/新建/编辑/删除/搜索/附件协议/设置/未读/更新 UI/console error；`e2e-r2-desktop` 用真实 daemon + 真实 hc/pi + 隐藏 Electron 验证真实数据与无可见窗口；两者结束后清理进程/临时目录。
- **打包（`scripts/package.mjs`）**：读 `apps/desktop/package.json` 版本；`GOOS/GOARCH` 构建 `odelad`（`-X main.version=<v>`）与 `odela`（`-X .../internal/version.Version=<v>`）到 `build/bin/<goos>-<arch>/` 并校验 `--version` 输出 `odelad <v>` / `odela <v>`；暂存到 `apps/desktop/build/bin` 与 `build/skill/odela/SKILL.md`（来自 `apps/cli/skill/odela/SKILL.md`）；`electron-vite build`；Node 直接调 `electron-builder`（`--publish never`、`--config.directories.output=<out>`、`CSC_IDENTITY_AUTO_DISCOVERY=false`）；输出安装包、`latest*.yml`、blockmaps、mac zip、`app-update.yml` 到 `build/desktop/`；`checkPackagedLayout` 校验 `.app`/`-unpacked` 内 `resources/bin/odelad(.exe)`、`odela(.exe)` 存在与 `--version`，以及 `app.asar` 非空；生成 `SHA256SUMS`（覆盖全部发布资产）。
- **`scripts/updater-feed.mjs`**：统一解析/校验 `latest*.yml`（version、path、files[].url/sha512/size、Linux `blockMapSize`、顶层 sha512）、平台预期资产命名、Windows/macOS sidecar `.blockmap`；`release-check.mjs` 调用它校验 feed 与产物一致。
- **`scripts/release-check.mjs`**：package.json 版本/名称/main/pnpm 11（CI tag==version）；`dependencies` 必须含 `electron-updater`；`electron-builder.yml` 断言（appId/productName/npmRebuild false/asar true/buildResources resources/icon 资源/out+package.json/bin/skill/icon/CHANGELOG extraResources/dmg+zip/nsis/AppImage/nsis.include/publish github suj1e/odela-releases releaseType release/不清空 node_modules）；NSIS hook 含四个进程名 + `ExecutablePath`/`StartsWith` 过滤；预期资产非空且无未知 release 资产；feed 校验；SHA256SUMS 覆盖全部发布资产且值匹配；随包 `odelad/odela --version`；`resources/skill/odela/SKILL.md` 与仓库源一致；`resources/app-update.yml` 指向 `suj1e/odela-releases`；`app.asar` 含 `out/main/index.js`、`out/preload/index.js`、`package.json`、生产依赖闭包（含 `node_modules/electron-updater/package.json`）且不含 `out/smoke/`、应用 `src/`、测试。
- **发布 workflows**：
  1. `ci.yml`（PR + push main）：Ubuntu，pnpm 11.29.1、Node 22、Go 1.27.x、just；`pnpm --dir apps/desktop install --frozen-lockfile`；`just check`；`just build`。
  2. `prepare-release.yml`（`workflow_dispatch`）：读 `git tag 'v0.1.*'` 最大 N，下一个 patch `0.1.(N+1)`；若 tag/release 分支已有 open PR 则失败；更新 `apps/desktop/package.json.version` + 在 `CHANGELOG.md` 顶部插入 `## [version] - date`（提交 log 摘要）；以 `RELEASE_TOKEN` 推 `release/vTAG` 分支并 `gh pr create` 到 main。
  3. `tag-release.yml`（`workflow_run`：`ci` completed on main，conclusion success + event push + head_branch main）：checkout 该 `head_sha`；读 package version，要求严格 `0.1.N`；若 `v${version}` 不存在且 `version > 最新 v0.1.*` 则创建 annotated tag 并 push（`RELEASE_TOKEN`）→ 触发 release。
  4. `release.yml`（`push.tags: v0.1.*`）：`validate` tag = package version 且 `0.1.N`；`check` Ubuntu `just check`；`package` 矩阵：`windows-latest`（windows/amd64，artifact win-x64）、`macos-26-intel`（darwin/arm64，x64 runner 交叉构建）、`ubuntu-latest`（linux/amd64，artifact linux-x64）：`package.mjs --platform ...` → `release-check.mjs --platform ...` → `cp SHA256SUMS SHA256SUMS-<artifact>` → `upload-artifact`（安装包 + mac zip + blockmap + latest*.yml + SHA256SUMS-<artifact>）；`publish`：下载全部 artifact，复制安装包/zip/latest*.yml/blockmap 到 `release/`，校验 10 个必需 release 资产（win exe/blockmap/latest.yml、mac dmg/zip/2 blockmaps/latest-mac.yml、linux AppImage/latest-linux.yml），再生成 SHA256SUMS（共 11 资产）；读取 `CHANGELOG.md` 对应版本小节生成 release notes（含产物、安装要求、从 0.1.73/0.1.74 升级需手动安装首个含 updater 版本、自动更新说明）；重新生成统一 `SHA256SUMS`；用 `RELEASE_TOKEN` `gh release create/upload/edit --latest` 发布到 `suj1e/odela-releases`；输出 Release URL 到 step summary。
- 测试/发布关系：本地/CI 门禁 `just check` 不依赖真实模型或真实 hc（fake hc/单元/隐藏窗口）；真实 `hc+pi` 与真实 desktop 由 `just e2e-m1`/`e2e-r2`/`e2e-r2-desktop` 隔离运行；打包链由 `just package` + `release-check` 验证，CI release workflow 三平台构建并发布公开 Release；`v0.1.75–v0.1.78` 已按流程发布，`0.1.74` 冻结未发布。

---

## 11. 当前不做 / 后续 / 限制（避免误解）

- **odela-relay + iOS**：本轮移出、后续未排期（ADR-0027 暂缓）；`apps/relay`、`apps/mobile` 仅 README 占位；不新增 `relay.*`/`remote.*` RPC、配对/令牌/远程白名单、relay 契约或 `relay.json`；桌面无「移动端连接」入口。
- **启动时自启（launchAtLogin）**：leader 拍板本轮不做；`preferences.json` 无该字段、Settings 无开关；后续另行评估（Win/mac `app.setLoginItemSettings`、Linux `.desktop` 等）。
- **应用内自动更新限制**：macOS ad-hoc（未公证、无 Developer ID）只能 `manual-required` 前往下载页，不能真正应用内安装；Windows/Linux 未签名（SmartScreen 提示）；Linux AppImage 需以 AppImage 运行且可写，否则回退下载页；Windows/Linux 运行期关闭差分下载（blockmap 生成/上传但走完整下载）；无 `0.1.74` release（tag 冻结），`0.1.74/0.1.73` 需手动安装首个 updater 版本一次。
- **herdr-app 集成**：可选（`showBotInHerdrApp` 默认 true，可在 Settings 关闭）；依赖本机 `herdr-app` CLI，窗口未运行/不可用静默降级 `unavailable`；不操作 herdr-app 内部文件/socket；只管理专用 space `odela bots` 内由本集成放入的 Bot 终端；`owned` 内存跟踪（禁用状态下桌面重启不会自动 park 先前放置项）；不创建/关闭用户其它 space/tab/pane。
- **明确不做**：解析 herdr-core/终端输出、存储第二份 agent 会话/状态机；云端托管、多用户/团队、UI mods/第三方扩展；独立审批系统（QuestionCard 只是 `kind=question` + `answered`）；自定义头像图片上传/裁剪；附件流式上传/断点续传、超 20MiB/单消息超 10 个、SVG/HTML/JS/可执行/压缩包附件；SQLite/FTS 搜索索引（R2 直接扫描 JSONL）；消息删除/编辑单条消息；自动更新自动降级/回滚旧版本（只发新 patch）。
- **安全/隐私**：只通过官方 `hc connect` 与 `herdr-app` CLI 交互；odela 只存经过通道的消息/Bot 元数据/未读游标/附件文件；不存终端屏幕/agent 会话/workspace 内容；`~/.odela` 仅 daemon 写；renderer 不碰 Node/Electron/主机路径；附件来源路径只在本机 `attachments.import` 使用且不落盘/不返回 wire；`attachments.read` 只按 `(botId,attachmentId)` 分块读取；token 仅 CI `RELEASE_TOKEN`，不进 app/日志。

---

## 12. 核对依据（代码位置）

- core：`apps/core/cmd/odelad/main.go`、`internal/daemon/{daemon,lock}.go`、`internal/hc/{client,request_conn,events,events_config,events_parse,terminal,protocol,errors}.go`、`internal/service/{service,bots,bot_update,messages,delivery,status,read,attachments,attachment_sniff,search,message_validation,naming}.go`、`internal/store/{store,config,meta,messages,read,attachments}.go`、`internal/rpc/{server,conn,dispatch,dispatch_data,protocol}.go`、`internal/hub/hub.go`、`internal/model/*`、`internal/fakehc/*`、`internal/socket/*`。
- cli：`apps/cli/cmd/odela/main.go`、`internal/cli/*`、`internal/rpc/*`、`internal/attach/import.go`、`internal/mcp/*`、`internal/version/version.go`、`skill/odela/SKILL.md`。
- desktop：`apps/desktop/src/main/{index,desktop-runtime,daemon-client,daemon-rpc,daemon-events,daemon-wire*,daemon-endpoint,daemon-launcher,ipc,preferences,window,window-behavior,tray,tray-menu,notifications,shortcuts,single-instance,attachments-service,attachment-protocol,attachment-wire,bot-directory,runtime-helpers,herdr-integration,herdr-actions,herdr-cli,herdr-layout,product-version}.ts`、`main/updater/{updater-controller,electron-updater,platform}.ts`、`preload/index.ts`、`shared/{protocol,bridge,preferences,updater,herdr}.ts`、`renderer/src/{App.tsx,state/*,features/*}`。
- 契约/脚本/文档：`contracts/{openrpc.json,README.md,jsonrpc.md,events.md,storage.md,schemas/*,examples/*}`、`justfile`、`scripts/{check-*,e2e-*,package,release-check,updater-feed}.mjs`、`scripts/nsis/installer.nsh`、`.github/workflows/{ci,prepare-release,tag-release,release}.yml`、`docs/{status,roadmap,release,decisions/0026-auto-update,decisions/0027-relay-ios,decisions/0028-avatar-edit-desktop-prefs,plans/*}.md`。
