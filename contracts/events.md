# NDJSON 事件流

机器可读 schema 见 [`schemas/events.schema.json`](schemas/events.schema.json)；OpenRPC 用 `x-odela-events` 声明 6 种事件类型。本文件与 schema 保持一致。

连接调用 `events.subscribe` 并收到 `{"subscribed": true}` 后，daemon 在同一连接每行推送一个事件对象（NDJSON，UTF-8，`\n` 结尾，无 `jsonrpc`/`id` 信封）。

## 通用结构

- `type`：`message.created`、`bot.created`、`bot.updated`、`bot.deleted`、`bot.status`、`bot.unread`。
- `ts`：RFC3339 UTC 毫秒精度。其余字段按类型定义；客户端应忽略未知字段。

## `message.created`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `type` | `"message.created"` | |
| `ts` | string | 事件时间 |
| `botId` | string | 所属 Bot id |
| `message` | `Message` | 完整消息对象（可含 `attachments`；`text` 可空当有附件） |
| `questionId` | string? | 仅 `messages.answer` 产生的用户回答出现，指向被回答的问题 id |

- `hc terminal.send` 失败时：用户消息事件先发，`role=system` 提示事件随后。
- `messages.answer` 标记问题 `answered=true` 不单独发事件；客户端用回答事件的 `questionId` 本地更新或重新拉取 `messages.list`。

## `bot.created`

`bots.create`（及首启创建 `odela`）后推送。字段：`type`、`ts`、`bot`（完整 `Bot`，含 `avatar/unread_count/last_read_message_id/status/last_message`）。

## `bot.updated`

`bots.update` 修改 meta 后推送。字段：`type`、`ts`、`bot`（完整 `Bot`）。客户端按 `bot` 幂等合并；旧 name 立即失效。

## `bot.deleted`

`bots.delete` 清理后推送。字段：`type`、`ts`、`botId`。

## `bot.status`

事件驱动：daemon 订阅官方 `hc connect` 的 `events.subscribe`，初始/重连快照与后续 `status` 通知的 OSC 7501 `status.state` 驱动状态；不轮询、不读屏、不猜状态。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `type` | `"bot.status"` | |
| `ts` | string | 事件时间 |
| `botId` | string | Bot id |
| `status` | string \| null | `idle`/`working`/`done`/`blocked`/`error` 五态之一或 `null` |
| `reason` | string? | 仅 `status=null` 时可出现：`no_status`（终端存活但无状态报告）或 `terminal_missing`（终端未运行/已退出/丢失） |

- 五态之外**不存在第六态**；`status=null` 不带 `reason` 当有状态时不允许。状态（或 null 原因）变化时推送；订阅后的首次快照同步当前状态；客户端首连用 `bots.list`/`bots.get`。

## `bot.unread`

未读计数/游标变化时推送：`role=bot` 消息写入（在 `message.created` 之后）或 `messages.markRead` 改变游标/计数时。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `type` | `"bot.unread"` | |
| `ts` | string | 事件时间 |
| `botId` | string | Bot id |
| `unreadCount` | integer | 未读 bot 消息数（≥0） |
| `lastReadMessageId` | string \| null | 当前已读游标或 `null` |

- 同一连接顺序保证：`message.created` 在前、`bot.unread` 在后。
- `messages.markRead`/`bots.update` 的响应与对应事件可能先/后到达；客户端按事件或回包幂等合并。
- 未读定义见 [`storage.md`](storage.md) 与 `jsonrpc.md`：只计游标之后 `role=bot`（含 question，含已回答），不含 user/system。

## 顺序、丢失与重连

- 同一连接事件按产生顺序逐行写出；事件可能早于 RPC 响应到达，按 id 幂等合并。
- 每个订阅连接有界缓冲 64 条；慢订阅者被断开以保持 daemon 不阻塞；客户端必须重连、重新 `events.subscribe` 并重新拉取 `bots.list` 与相关 `messages.list`。
- daemon 重启后事件流断开；重连后以全量拉取为准。
