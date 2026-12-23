# JSON-RPC 2.0 方法

机器可读定义见 [`openrpc.json`](openrpc.json)（OpenRPC 1.3.2）与 [`schemas/`](schemas/)；本文件为人类可读说明，字段、参数、错误码以 `openrpc.json` 为单一事实源并保持一致。

传输：本地 socket（路径规则与环境变量见 [`README.md`](README.md)），一行一个 JSON 对象（NDJSON）。

## 信封

请求：

```json
{"jsonrpc":"2.0","id":1,"method":"bots.list","params":{}}
```

- `jsonrpc` 必须是 `"2.0"`；`id` 必须存在（string 或 number）；`method` 必填；`params` 为对象，省略或 `null` 等价于 `{}`。
- 未带 `id` 的请求按无效请求处理（`-32600`）。

成功响应：

```json
{"jsonrpc":"2.0","id":1,"result":{}}
```

错误响应：

```json
{"jsonrpc":"2.0","id":1,"error":{"code":-32001,"message":"bot not found: nope","data":{"kind":"bot_not_found"}}}
```

- `id` 原样回传；无法解析请求时 `id` 为 `null`。
- 错误判定以 `error.code` / `error.data.kind` 为准，不依赖 `message` 文本。`message` 仅用于展示/日志。

## Bot 引用解析

协议里所有 `{id}` / `{botId}` 字段统一接受 **Bot id 或唯一 name**：

1. 先按 `id` 精确匹配；命中即返回。
2. 否则按 `name` 精确匹配；唯一命中返回对应 Bot。
3. 格式不合法（不满足 `[a-z0-9][a-z0-9_-]{0,31}`）或按 name 命中多条（歧义/异常数据）返回 `-32602 invalid_params`；都找不到返回 `-32001 bot_not_found`。
4. 解析由 daemon 统一完成；`bots.delete` 结果里的 `id`、`bot.deleted` 事件的 `botId` 始终是真实 Bot id，不是请求里的 name。

## 错误码

机器可读定义见 [`openrpc.json`](openrpc.json) 的 `components.errors`（code / message / data.kind）。

| code | kind | 含义 |
| --- | --- | --- |
| `-32700` | `parse_error` | 该行不是合法 JSON |
| `-32600` | `invalid_request` | 不是合法 JSON-RPC 请求（缺 `id`、`jsonrpc` 不为 `2.0`、缺 `method`，或同一连接重复 `events.subscribe`） |
| `-32601` | `method_not_found` | 方法不存在 |
| `-32602` | `invalid_params` | 参数缺失、类型错误、空文本、`limit` 越界、Bot 引用格式非法或按 name 匹配到多条（歧义） |
| `-32603` | `internal_error` | daemon 内部错误（I/O、序列化等） |
| `-32001` | `bot_not_found` | Bot 不存在 |
| `-32002` | `message_not_found` | 消息不存在（`messages.answer` 的 `messageId`） |
| `-32003` | `invalid_bot_name` | Bot 名字不符合规则 |
| `-32004` | `invalid_color` | 颜色不是 `#rrggbb` |
| `-32005` | `not_a_question` | `messages.answer` 指向的消息不是 `kind=question` |
| `-32006` | `question_answered` | 该问题已回答 |
| `-32007` | `hc_failed` | `hc` 拉起 Bot 终端失败（`bots.create`） |

## 对象

### Bot

```json
{
  "id": "odela",
  "name": "odela",
  "color": "#3ecf9a",
  "workspace": "/home/me/odela-workspace/odela",
  "agent": "pi",
  "terminal_ref": "t7",
  "created_at": "2026-12-23T08:00:00.000Z",
  "status": "idle",
  "last_message": null
}
```

- `id`：`[a-z0-9][a-z0-9_-]{0,31}`；首启默认 Bot 的 `id` 与 `name` 均为 `odela`。
- `name`：规则见 [`README.md`](README.md)；重名自动加 `-2`、`-3`… 后缀。
- `workspace`：绝对路径，默认 `~/odela-workspace/<name>`（`ODELA_WORKSPACE_ROOT` 可覆盖根目录）。
- `agent`：默认 `pi`（来自 `config.json.default_agent`）。
- `terminal_ref`：`hc` 终端地址（如 `t7`）；尚未成功拉起时为空字符串。
- `status`：`idle` / `working` / `done` / `blocked` / `error` 五态之一，或 `null`。五态来自官方 `hc events.subscribe` 的终端快照/`status` 通知中的 OSC 7501 `status.state`（事件驱动，不轮询）；`null` 表示终端未运行/不可用或程序未上报状态，**不是**新状态。
- `last_message`：该 Bot 时间线最后一条消息（`Message` 对象），没有则为 `null`。

### Message

```json
{"id":"m_3f9a1c2b4d5e","ts":"2026-12-23T08:01:02.123Z","role":"user","kind":"text","text":"你好"}
```

字段与取值见 [`storage.md`](storage.md)；`options` 仅 `kind=question` 可出现，`answered` 仅 `kind=question` 出现（回答前 `false`，回答后 `true`）。

## 方法

### `bots.list`

- 参数：`{}`（可省略）。
- 结果：`{"bots": Bot[]}`。排序稳定：默认 Bot（`id`/`name` 为 `odela`）始终在最前，其余按 `created_at` 升序、同时间按 `name` 升序；空结果返回 `[]`（不返回 `null`）。每个 Bot 含当前 `status`（五态或 `null`）与 `last_message`。

### `bots.get`

- 参数：`{"id": string}`（id 或唯一 name）。
- 结果：`{"bot": Bot}`。
- 错误：`-32602`（缺/非法 `id` 或按 name 歧义）、`-32001`。

### `bots.suggest`

- 参数：`{"color"?: string}`。
- 行为：**无副作用**（不写 `meta.json`、不建目录、不调用 `hc`）。按 daemon 统一规则生成随机名字（按现有 Bot 名与 workspace 目录去重，必要时带 `-2`、`-3`… 后缀）、配色（传入合法 `color` 则校验后返回，否则选调色板中未占用颜色，全占用时随机）以及对应 workspace 路径。桌面新建弹窗和“换一个”调用它取建议值；`bots.create` 仍接受可选 `name`/`color` 并按其规则校验。
- 结果：`{"name": string, "color": string, "workspace": string}`。
- 错误：`-32602`（参数类型错误）、`-32004`（传入 `color` 非法）。

### `config.get`

- 参数：`{}`（可省略）。
- 行为：只读返回 daemon 当前生效的真实配置；不提供修改配置的 RPC（设置页只读展示）。
- 结果：`{"default_agent": string, "workspace_root": string, "data_dir": string}`；路径为展开后的绝对路径（如 `/home/me/odela-workspace`、`/home/me/.odela`），`default_agent` 默认 `pi`。

### `bots.create`

- 参数：`{"name"?: string, "color"?: string}`。
- 行为：名字省略或空时随机生成合法名字；颜色省略时选未占用调色板颜色（全占用则随机）；重名自动追加后缀；创建 `workspace` 目录；用官方 `hc terminal.run` 拉起 `agent` 并把 `ODELA_BOT_ID`、`ODELA_SOCKET` 注入终端环境，带 odela 托管 labels；取返回结果的 `address` 写入 `terminal_ref`。
- 结果：`{"bot": Bot}`；同时推送 `bot.created` 事件。
- 错误：`-32602`（参数类型错误）、`-32003`（名字非法）、`-32004`（颜色非法）、`-32007`（`hc` 拉起失败，已回滚目录）。

### `bots.delete`

- 参数：`{"id": string}`（id 或唯一 name）。
- 行为：官方 `hc terminal.kill` → `hc terminal.rm` → 删除 `<ODELA_HOME>/bots/<id>/` → 删除 workspace 目录（仅当位于 workspace 根目录内；越界路径跳过删除并记录告警）。`hc` 清理失败不会阻止本地记录与目录删除。
- 结果：`{"deleted": true, "id": string}`（真实 Bot id）；同时推送 `bot.deleted` 事件（`botId` 为真实 id）。
- 错误：`-32602`、`-32001`。

### `messages.list`

- 参数：`{"botId": string, "after"?: string, "limit"?: number}`（`botId` 为 id 或唯一 name）。
- 语义：
  - 返回按时间顺序（旧→新）的消息。
  - `after` 为消息 `id` 游标：返回该 `id` 之后的至多 `limit` 条；游标不在时间线中时返回空数组。
  - 省略 `after`：返回最近至多 `limit` 条（历史超过 `limit` 时截取尾部）。
  - `limit` 省略时默认 `200`；显式传值必须为 `1..1000`，传 `0`、负数或超过 `1000` 返回 `-32602`。
- 结果：`{"messages": Message[]}`；空结果返回 `[]`（不返回 `null`）。
- 错误：`-32602`（参数非法/引用歧义）、`-32001`。

### `messages.sendToBot`

- 参数：`{"botId": string, "text": string}`（`botId` 为 id 或唯一 name）。
- 行为：先写入一条 `role=user, kind=text` 消息并推送 `message.created`，再调用官方 `hc terminal.send`（terminal=terminal_ref, text）。
  - 成功：`delivered=true`。
  - 失败（包括终端未运行、`hc terminal.send` 返回 `blocked` 等）：不返回 RPC 错误，而是再写入一条 `role=system, kind=text` 的可见系统提示并推送 `message.created`，结果 `delivered=false` 且带 `notice`。
- 结果：`{"message": Message, "delivered": boolean, "notice"?: Message}`。
- 错误：`-32602`（缺/空 `text`、非法/歧义 `botId`）、`-32001`。

### `messages.sendToUser`

- 参数：`{"botId": string, "text": string}`（`botId` 为 id 或唯一 name）。
- 行为：Bot 侧（agent / sender）回报用户：写入 `role=bot, kind=text` 消息并推送 `message.created`；不调用 `hc`。
- 结果：`{"message": Message}`。
- 错误：`-32602`、`-32001`。
- 归属：Bot 终端内的 CLI/MCP 在未显式传 `botId` 时使用环境变量 `ODELA_BOT_ID`。

### `messages.askUser`

- 参数：`{"botId": string, "text": string, "options"?: string[]}`（`botId` 为 id 或唯一 name）。
- 行为：写入 `role=bot, kind=question` 消息，`answered=false`；`options` 存在时校验为非空字符串数组（最多 20 项）并原样写入；推送 `message.created`；不调用 `hc`。
- 结果：`{"message": Message}`。
- 错误：`-32602`、`-32001`。

### `messages.answer`

- 参数：`{"botId": string, "messageId": string, "text": string}`（`botId` 为 id 或唯一 name）。
- 行为：
  1. 校验目标消息存在、`kind=question` 且未回答；原子重写 `messages.jsonl` 把该问题标记 `answered=true`。
  2. 写入一条 `role=user, kind=text` 消息（回答内容），推送 `message.created`（带 `questionId` 指向被回答的问题）。
  3. 调用官方 `hc terminal.send` 把回答送回 Bot；失败时与 `messages.sendToBot` 相同，追加可见系统提示（`role=system`）并推送事件。
- 结果：`{"question": Message, "message": Message, "delivered": boolean, "notice"?: Message}`。
- 错误：`-32001`、`-32002`、`-32005`、`-32006`、`-32602`。

### `events.subscribe`

- 参数：`{}`（可省略）。
- 行为：先返回 `{"subscribed": true}`，随后在该连接上以 NDJSON 推送事件（`message.created`、`bot.created`、`bot.deleted`、`bot.status`），事件格式见 [`events.md`](events.md)。`bot.status` 无状态时 `status` 为 `null` 并可带 `reason`。
- 每条连接只允许订阅一次；重复调用返回 `-32600`。
- 结果：`{"subscribed": true}`。
- 事件可能先于触发它的写操作 RPC 响应到达（例如 `message.created` 先于 `messages.sendToBot` 响应）；客户端按消息 `id` 去重合并。
- 订阅者积压超过缓冲时 daemon 会断开该连接；客户端应重连并重新拉取 `bots.list` 与相关 `messages.list`（见 [`events.md`](events.md)）。
