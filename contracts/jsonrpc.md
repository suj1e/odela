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

协议里所有 `{id}` / `{botId}` 字段统一接受 **Bot id 或唯一 name**：先按 id 精确匹配，再按 name 精确匹配；都找不到返回 `bot_not_found`（`-32001`）；格式非法或按 name 命中多条返回 `invalid_params`（`-32602`）。解析由 daemon 统一完成；`bots.delete` 的结果 `id`、`bot.deleted` 的 `botId` 始终是真实 Bot id。

## 错误码

机器可读定义见 [`openrpc.json`](openrpc.json) 的 `components.errors`（code / message / data.kind）。

| code | kind | 含义 |
| --- | --- | --- |
| `-32700` | `parse_error` | 该行不是合法 JSON |
| `-32600` | `invalid_request` | 不是合法 JSON-RPC 请求（缺 `id`、`jsonrpc` 不为 `2.0`、缺 `method`，或同一连接重复 `events.subscribe`） |
| `-32601` | `method_not_found` | 方法不存在 |
| `-32602` | `invalid_params` | 参数缺失/类型错误、空文本、limit/offset 越界、Bot 引用非法/歧义、重名编辑冲突、非法 avatar/附件 id/重复附件 id 等 |
| `-32603` | `internal_error` | daemon 内部错误（I/O、序列化等） |
| `-32001` | `bot_not_found` | Bot 不存在 |
| `-32002` | `message_not_found` | 消息不存在（`messages.answer`/`markRead`/`context` 的目标） |
| `-32003` | `invalid_bot_name` | Bot 名字不符合规则（`[a-z0-9][a-z0-9_-]{0,31}`） |
| `-32004` | `invalid_color` | 颜色不是 `#rrggbb` |
| `-32005` | `not_a_question` | `messages.answer` 指向的消息不是 `kind=question` |
| `-32006` | `question_answered` | 该问题已回答 |
| `-32007` | `hc_failed` | `hc` 拉起 Bot 终端失败（`bots.create`） |
| `-32010` | `attachment_not_found` | 附件不存在、不属于该 Bot，或 blob 缺失/大小不符 |
| `-32011` | `unsupported_attachment_type` | 附件内容/MIME 不在白名单（含 SVG/HTML/JS/可执行/压缩包） |
| `-32012` | `attachment_too_large` | 单文件超过 20 MiB |
| `-32013` | `too_many_attachments` | 单条消息超过 10 个附件 |
| `-32014` | `attachment_in_use` | 附件已被消息引用，不可 discard |
| `-32015` | `attachment_invalid` | 来源路径非法/非绝对/符号链接/非普通文件/空文件/不可读 |

## 对象

### Bot

```json
{
  "id": "odela",
  "name": "odela",
  "color": "#3ecf9a",
  "avatar": "blob-0",
  "workspace": "/home/me/odela-workspace/odela",
  "agent": "pi",
  "terminal_ref": "t7",
  "created_at": "2026-12-23T08:00:00.000Z",
  "status": "idle",
  "last_message": null,
  "unread_count": 0,
  "last_read_message_id": null
}
```

- `id` / `name` / `workspace` / `agent` / `terminal_ref` / `created_at` 同 [`storage.md`](storage.md)。
- `avatar`：`blob-0`..`blob-4`；旧 `meta.json` 缺省时按 Bot id 派生（FNV-1a 32-bit → `abs(int32) % 5`）；wire 必填。
- `status`：`idle` / `working` / `done` / `blocked` / `error` 五态之一或 `null`（官方 `hc events.subscribe` 快照/`status` 通知的 OSC 7501 `status.state`，事件驱动，不轮询；`null` 不是新状态）。
- `last_message`：该 Bot 时间线最后一条消息（`Message`）或 `null`。
- `unread_count`：游标之后 `role=bot` 消息数（`text`/`question` 都计，含已回答 question；不含 `user`/`system`）。游标找不到按 0 处理。
- `last_read_message_id`：当前已读游标消息 id 或 `null`。

### Attachment

```json
{"id":"a_0123456789ab","name":"screenshot.png","mime":"image/png","size":12345,"sha256":"<64 lowercase hex>","kind":"image"}
```

- `id`：`^a_[0-9a-f]{12}$`；`name`：清洗后的展示名 1..255；`size`：1..20971520（20 MiB）；`sha256`：blob 小写十六进制 SHA-256；`kind`：`image`（png/jpeg/gif/webp）或 `file`（pdf/plain/markdown/json/csv）。
- 不含主机路径/来源路径/二进制字节；二进制在 `attachments/<id>/blob`。

### Message

```json
{"id":"m_3f9a1c2b4d5e","ts":"2026-12-23T08:01:02.123Z","role":"user","kind":"text","text":"你好"}
```

字段见 [`storage.md`](storage.md)。`options` 仅 `kind=question`；`answered` 仅 `kind=question`（缺省读作 `false`）。`attachments?: Attachment[]`（1..10，唯一 id）；`text` 仅当 `attachments` 非空时可为空字符串。

### SearchHit

`{botId: string, message: Message, snippet: string}`；snippet 最多 120 字符（折叠空白，截断处前后 `…`）。

## 方法

### `config.get`

- 参数 `{}`；结果 `{default_agent, workspace_root, data_dir}`（展开绝对路径，只读）。

### `bots.list`

- 参数 `{}`；结果 `{"bots": Bot[]}`，稳定排序：`odela` 最前，其余按 `created_at` 升序、同时间 `name` 升序；空返回 `[]`。

### `bots.get`

- 参数 `{id}`（id 或唯一 name）；结果 `{"bot": Bot}`；错误 `-32602`、`-32001`。

### `bots.suggest`

- 参数 `{color?}`；无副作用（不写 meta、不建目录、不调 hc）；结果 `{name, color, avatar, workspace}`；错误 `-32602`、`-32004`。

### `bots.create`

- 参数 `{name?, color?, avatar?}`；`name` 省略/空随机，重名自动追加 `-2`…；`avatar` 省略时按新 id 派生；创建 workspace 目录、`hc terminal.run`（env `ODELA_BOT_ID`/`ODELA_SOCKET` + 托管 labels）并写 `terminal_ref`；初始化 `read.json`。
- 结果 `{"bot": Bot}`；推送 `bot.created`（Bot 含 avatar/unread_count/last_read_message_id）。
- 错误 `-32602`、`-32003`、`-32004`、`-32007`。

### `bots.update`

- 参数 `{id, name?, color?, avatar?}`（至少一个字段，否则 `-32602`）；`id` 为 id 或唯一 name。
- 行为：只原子改 `meta.json` 的 `name/color/avatar`；`id/workspace/terminal_ref/agent/created_at` 不变，不搬目录、不重启终端、hc 终端名不变。`name` trim 后按 create 规则校验（非法 `-32003`），与其它 Bot 重名返回 `-32602`（不自动后缀）；`color` 非法 `-32004`；`avatar` 非法 `-32602`。
- 结果 `{"bot": Bot}`（完整视图）；推送 `bot.updated`。错误 `-32602`、`-32001`、`-32003`、`-32004`。

### `bots.delete`

- 参数 `{id}`（id 或唯一 name）；官方 `hc terminal.kill` → `terminal.rm` → 删 `bots/<id>/`（含 `read.json`/`attachments/`）→ 删根内 workspace；`hc` 清理失败不阻止本地删除。结果 `{"deleted": true, "id": realID}`；推送 `bot.deleted`；错误 `-32602`、`-32001`。

### `messages.list`

- 参数 `{botId, after?, limit?}`；`after` 为消息 id 游标（找不到返回 `[]`）；`limit` 省略默认 200，显式必须 1..1000（0/负数/超限 `-32602`）；结果 `{"messages": Message[]}`（旧→新，空为 `[]`）；错误 `-32602`、`-32001`。

### `messages.markRead`

- 参数 `{botId, upToMessageId?}`；省略目标=当前最后一条消息（无消息无操作）；提供必须存在于该 Bot 时间线（否则 `-32002`；空字符串 `-32602`）；只前进不后退、幂等；原子更新 `read.json`；游标/计数变化时推送 `bot.unread`。
- 结果 `{botId, last_read_message_id: string|null, unread_count: integer}`；错误 `-32602`、`-32001`、`-32002`。

### `messages.context`

- 参数 `{botId, messageId, limit?}`；`limit` 默认 100、1..200；返回包含目标消息的连续窗口（总数 ≤ limit，尽量居中，边界截断，旧→新）；目标不存在 `-32002`；错误 `-32602`、`-32001`、`-32002`。

### `messages.sendToBot`

- 参数 `{botId, text?, attachments?}`；`attachments` 为已 import 的附件 id（1..10，唯一）；`text` 仅当有附件时可空。校验附件属于该 Bot 且存在；写 `role=user, kind=text` 消息（含完整 `Attachment` 元数据）并推 `message.created`；再调用 `hc terminal.send`，投递文本 = 原 `text`（非空时）后接（`\n\n`）每附件一行 `[附件] <name> → <ODELA_HOME>/bots/<id>/attachments/<attachmentId>/blob`（`text` 为空则仅附件行）。投递失败不返回 RPC 错误，写 `role=system` 可见提示并推 `message.created`。
- 结果 `{message, delivered, notice?}`；用户消息不计未读。错误 `-32602`、`-32001`、`-32010`、`-32013`。

### `messages.sendToUser`

- 参数 `{botId, text?, attachments?}`；`text` 仅当有附件时可空；写 `role=bot, kind=text` 消息并推 `message.created`，未读计数变化时再推 `bot.unread`；不调用 hc；结果 `{"message": Message}`；错误 `-32602`、`-32001`、`-32010`、`-32013`。Bot 侧 CLI/MCP 未传 `botId` 时用 `ODELA_BOT_ID`。

### `messages.askUser`

- 参数 `{botId, text, options?, attachments?}`；`text` 始终必填非空；`options` 非空字符串 ≤20；写 `role=bot, kind=question, answered=false` 消息并推 `message.created`，未读变化时推 `bot.unread`；不调用 hc；结果 `{"message": Message}`；错误 `-32602`、`-32001`、`-32010`、`-32013`。

### `messages.answer`

- 参数 `{botId, messageId, text?, attachments?}`；`text` 仅当有附件时可空；先校验附件，再校验问题存在/未回答并原子重写 `answered=true`；写 `role=user, kind=text` 回答消息并推 `message.created`（带 `questionId`）；`hc terminal.send` 同 `messages.sendToBot` 附件投递行规则；失败追加可见系统提示。
- 结果 `{question, message, delivered, notice?}`；错误 `-32602`、`-32001`、`-32002`、`-32005`、`-32006`、`-32010`、`-32013`。

### `search.query`

- 参数 `{query, botId?, limit?}`；`query` trim 后 1..200 字符（按 rune）；`botId` 可选限制范围（不存在 `-32001`）；`limit` 默认 50、1..100。
- 结果 `{bots: Bot[], messages: SearchHit[]}`：bots 按 name 大小写不敏感子串（沿用 bots.list 排序，最多 20）；messages 按 `message.text` 大小写不敏感字面子串（不解释正则/通配符；所有 role），按 `ts` 降序（同 ts 按 bot 列表序/id）；扫描 JSONL 跳过损坏行；不搜附件名/二进制。错误 `-32602`、`-32001`。

### `attachments.import`

- 参数 `{botId, path}`（`path` 必须绝对路径）；local socket only。
- 行为：`Lstat` 普通文件（拒符号链接/目录/设备/FIFO/socket）、非空、1..20 MiB；按内容嗅探白名单 MIME（png/jpeg/gif/webp/pdf/plain/markdown/json/csv；拒 SVG/HTML/JS/可执行/压缩包）；`name` 取 basename 清洗（控制字符/换行/NUL/首尾空白去除，1..255，保留 Unicode）；计算 sha256；临时 staging 目录 + rename 原子落盘到 `bots/<id>/attachments/<attachmentId>/{meta.json,blob}`；不记录/不返回来源路径。
- 结果 `{"attachment": Attachment}`；错误 `-32602`、`-32001`、`-32011`、`-32012`、`-32015`。

### `attachments.read`

- 参数 `{botId, attachmentId, offset?, limit?}`；`offset` 默认 0，0..size（越界 `-32602`）；`limit` 原始字节默认 512 KiB、1..1 MiB；校验附件属于该 Bot 且 meta/blob 大小一致。
- 结果 `{data (base64), offset, size, eof, mime}`；`eof = offset+len(data) >= size`；不返回主机路径。错误 `-32602`、`-32001`、`-32010`。

### `attachments.discard`

- 参数 `{botId, attachmentId}`；仅当未被任何消息引用时删除附件目录；已引用 `-32014`；不存在 `-32010`；结果 `{"discarded": true}`；错误 `-32602`、`-32001`、`-32010`、`-32014`。

### `events.subscribe`

- 参数 `{}`；先返回 `{"subscribed": true}`，随后以 NDJSON 推送事件（`message.created`、`bot.created`、`bot.updated`、`bot.deleted`、`bot.status`、`bot.unread`），见 [`events.md`](events.md)。
- 每条连接只允许订阅一次（重复 `-32600`）；慢订阅者超过 64 条缓冲会被断开，客户端需重连并重新拉取全量。事件可能早于对应 RPC 响应到达，客户端按 id 幂等合并。
