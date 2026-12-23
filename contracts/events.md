# NDJSON 事件流

机器可读 schema 见 [`schemas/events.schema.json`](schemas/events.schema.json)；OpenRPC 没有通知的原生模型，[`openrpc.json`](openrpc.json) 用 `x-odela-events` 扩展声明事件类型并引用同一 schema（`components.schemas.Event`）。本文件为人类可读说明，与 schema 保持一致。

连接调用 `events.subscribe` 并收到 `{"subscribed": true}` 结果后，daemon 在同一连接上每行推送一个事件对象（NDJSON，UTF-8，`\n` 结尾），不再带 `jsonrpc`/`id` 信封。

## 通用结构

- `type`：事件类型，固定为 `message.created`、`bot.created`、`bot.deleted`、`bot.status`。
- `ts`：事件时间，RFC3339 UTC 毫秒精度（如 `2026-12-23T08:01:02.123Z`）。
- 其余字段按类型定义。未列出的字段在 M1 不存在；客户端应忽略未知字段以兼容加法扩展。

## `message.created`

消息写入时间线（`messages.jsonl`）后推送。字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `type` | `"message.created"` | |
| `ts` | string | 事件时间 |
| `botId` | string | 所属 Bot |
| `message` | `Message` | 完整消息对象，字段见 [`storage.md`](storage.md) |
| `questionId` | string? | 仅当本消息是 `messages.answer` 产生的用户回答时出现，指向被回答的问题消息 `id` |

```json
{"type":"message.created","ts":"2026-12-23T08:01:02.123Z","botId":"odela","message":{"id":"m_3f9a1c2b4d5e","ts":"2026-12-23T08:01:02.123Z","role":"user","kind":"text","text":"你好"}}
```

说明：

- `hc terminal.send` 失败时，用户消息事件先发，系统提示（`role=system`）的 `message.created` 随后发出。
- `messages.answer` 标记问题 `answered=true` 不单独发事件；客户端用回答消息事件里的 `questionId` 在本地把该问题标记为已回答，或重新拉取 `messages.list` 对账。发起 `messages.answer` 的客户端也可直接使用 RPC 结果里的 `question`。

## `bot.created`

`bots.create`（以及首启确保 `odela` Bot 时）成功创建并拉起 Bot 后推送。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `type` | `"bot.created"` | |
| `ts` | string | 事件时间 |
| `bot` | `Bot` | 完整 Bot 对象（含 `status`（五态或 `null`）、`last_message`） |

```json
{"type":"bot.created","ts":"2026-12-23T08:05:00.000Z","bot":{"id":"b_9a8b7c6d5e4f","name":"nimbus","color":"#9b5cf6","workspace":"/home/me/odela-workspace/nimbus","agent":"pi","terminal_ref":"t8","created_at":"2026-12-23T08:05:00.000Z","status":"idle","last_message":null}}
```

## `bot.deleted`

`bots.delete` 清理终端、记录目录与 workspace 后推送。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `type` | `"bot.deleted"` | |
| `ts` | string | 事件时间 |
| `botId` | string | 被删除 Bot 的 `id` |

```json
{"type":"bot.deleted","ts":"2026-12-23T08:10:00.000Z","botId":"b_9a8b7c6d5e4f"}
```

## `bot.status`

daemon 订阅官方 `hc connect` 的 `events.subscribe`：初始/重连快照与后续 `status` 事件通知里的终端 OSC 7501 `status.state` 驱动状态，状态（或 `status=null` 的原因）变化时推送。不轮询、不读终端屏幕、不猜测状态。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `type` | `"bot.status"` | |
| `ts` | string | 事件时间 |
| `botId` | string | 所属 Bot id |
| `status` | string \| null | `idle` / `working` / `done` / `blocked` / `error` 五态之一，或 `null` |
| `reason` | string? | 仅 `status=null` 时可出现：`no_status`（终端存活但无 OSC 7501 报告）或 `terminal_missing`（终端未运行、`terminal_ref` 为空或终端已退出/丢失） |

- `status` 只有 OSC 7501 五态：`idle` / `working` / `done` / `blocked` / `error`，与官方 `events.subscribe` 终端/通知里的 OSC 7501 `status.state` 一一对应；**不存在第六态**（没有 `unknown`）。
- 无状态或终端不可用时 `status` 必须显式为 `null`，并可视情况带 `reason`；界面只在 `working` 时显示 typing/working 指示。
- 状态（或 `status=null` 的原因）变化时发事件；订阅后官方 `hc events.subscribe` 的首次快照会同步一次当前状态（即使无变化）。客户端首次连接用 `bots.list`/`bots.get` 取当前状态（同样可能为 `null`）。

```json
{"type":"bot.status","ts":"2026-12-23T08:02:00.000Z","botId":"odela","status":"working"}
{"type":"bot.status","ts":"2026-12-23T08:03:00.000Z","botId":"odela","status":null,"reason":"terminal_missing"}
```

## 无状态与重拉

- `bot.status` 不会自造状态；daemon 只映射官方 `hc events.subscribe` 快照/通知里的 OSC 7501 `status.state`。
- 启动对账时若终端不存活则重新拉起；运行期终端消失时发 `status:null, reason:"terminal_missing"`。

## 顺序、丢失与重连

- 同一连接上的事件按 daemon 产生顺序逐行写出。
- 事件可能早于对应的 RPC 响应到达；客户端以消息/ Bot 的 `id` 幂等合并。
- 每个订阅连接有有界事件缓冲（64 条）。慢订阅者被断开连接以保持 daemon 不阻塞；客户端必须重连、重新 `events.subscribe`，并重新拉取 `bots.list` 与选中 Bot 的 `messages.list` 补齐。
- daemon 重启后事件流断开；重连后同样以全量拉取为准。
