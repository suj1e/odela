# odela R2 / R2-U 契约差异清单（给实现 worker）

- 状态：定稿（2026-12-23，architect；与 `docs/decisions/0026-auto-update.md`、`docs/decisions/0028-avatar-edit-desktop-prefs.md` 配套）
- 适用范围：**R2 体验补齐 + R2-U 自动更新**。relay / iOS 本轮暂缓（`docs/decisions/0027-relay-ios.md` 仅范围记录）：**不新增** `relay.*`/`remote.*` RPC、远程白名单、配对/令牌、`relay.json`、relay 契约，不改 `apps/relay`/`apps/mobile`（保持 README 占位）。
- 规则：`contracts/`（OpenRPC 1.3 + JSON Schema 2020-12 + examples）为单一事实源；Go（`apps/core`、`apps/cli`）与 desktop `shared` 手工类型对齐 + 对齐测试；改契约同 PR 更新 `contracts/`、`docs/`、examples；`check-contracts` 必须绿。字段/方法名以下文为准（与 product 计划草案差异已在 §9 标出）。

## 1. 命名定稿（一眼表）

| 主题 | 最终命名/形态 |
| --- | --- |
| 未读游标存储 | `bots/<bot-id>/read.json`（独立文件，不写 `meta.json`） |
| 未读字段 | `Bot.unread_count: integer >=0`、`Bot.last_read_message_id: string\|null` |
| 标记已读 RPC | `messages.markRead {botId, upToMessageId?}` → `{botId, last_read_message_id, unread_count}` |
| 未读事件 | `bot.unread {type, ts, botId, unreadCount, lastReadMessageId}` |
| 附件元数据 | `Attachment {id, name, mime, size, sha256, kind: "image"\|"file"}`；`Message.attachments?: Attachment[]`（≤10） |
| 附件 RPC | `attachments.import {botId, path}`（本机 socket only）、`attachments.read {botId, attachmentId, offset?, limit?}`、`attachments.discard {botId, attachmentId}` |
| 消息附件参数 | `attachments?: string[]`（附件 **id**，1..10，去重/重复拒绝；`sendToBot/sendToUser/askUser/answer`） |
| 附件投递提示 | `terminal.send` 文本追加 `[附件] <name> → <ODELA_HOME>/bots/<botId>/attachments/<attachmentId>/blob`；`Message.text` 存原文可空（仅有附件时） |
| 头像字段 | `avatar: string` 枚举 `blob-0`..`blob-4`（meta 可选，wire Bot 必填有效值；缺省按 FNV-1a(id) 派生） |
| 编辑 Bot | `bots.update {id, name?, color?, avatar?}` → `{bot}`；事件 `bot.updated {type, ts, bot}`；重名 `-32602` |
| 建议 Bot | `bots.suggest` 结果加 `avatar`；`bots.create` 参数加 `avatar?` |
| 搜索 | `search.query {query, botId?, limit?}` → `{bots, messages: SearchHit[]}`（`SearchHit={botId, message, snippet}`） |
| 搜索定位 | `messages.context {botId, messageId, limit?}` → `{messages}`（窗口） |
| 桌面偏好 | `app.getPath('userData')/preferences.json`（`version:1, closeToTray:true, notificationsEnabled:true, globalShortcutEnabled:true, autoCheckUpdates:true, showBotInHerdrApp:true`；开机自启本轮不做） |
| 更新 IPC | `updater:*` 窄通道 + `UpdaterState`；renderer 不 import electron-updater |
| 发布配置 | electron-updater 运行时依赖；`publish: github suj1e/odela-releases`；mac `dmg+zip`；`differentialPackage: true`；运行期 `disableDifferentialDownload=true`（Win/Linux） |

## 2. JSON-RPC 方法与参数（`contracts/openrpc.json` / `contracts/jsonrpc.md`）

### 2.1 新增方法

1. `messages.markRead`
   - 参数 `{botId: string, upToMessageId?: string}`；`botId` id 优先/name 兜底；`upToMessageId` 非空字符串若提供。
   - 行为：省略 = 当前最后一条消息 id（无消息无操作）；提供必须存在于该 Bot 时间线，否则 `-32002`；只前进不后退；幂等；更新 `read.json` 原子写；若游标/计数变化推送 `bot.unread`。
   - 结果 `{botId, last_read_message_id: string|null, unread_count: integer}`。
   - 错误：`-32602`（参数/空字符串/格式）、`-32001`、`-32002`。
2. `search.query`
   - 参数 `{query: string, botId?: string, limit?: integer}`；`query` trim 后 1..200 字符（空/超长 `-32602`）；`botId` 可选（id/name，不存在 `-32001`；给出时限制范围到该 Bot）；`limit` 默认 50、1..100（messages 上限；bots 最多 20）。
   - 结果 `{bots: Bot[], messages: SearchHit[]}`；`SearchHit = {botId: string, message: Message, snippet: string}`。
   - 语义：bots 按 name 大小写不敏感子串（沿用 `bots.list` 排序）；messages 按 `message.text` 大小写不敏感字面子串（不解释正则/通配符；所有 role：user/bot/system）；messages 按 `ts` 降序（同 ts 按 bot 列表序/id）；`snippet` 匹配位置附近最多 120 字符、折叠空白、前后 `…`；只读扫描 JSONL/meta，不建索引/不引 SQLite；损坏行跳过。错误：`-32602`、`-32001`。
3. `messages.context`
   - 参数 `{botId: string, messageId: string, limit?: integer}`；`limit` 默认 100、1..200。
   - 结果 `{messages: Message[]}`：包含目标消息的连续窗口（总数 ≤limit，尽量居中，边界截断，旧→新排序）。
   - 错误：`-32602`、`-32001`、`-32002`。
4. `bots.update`
   - 参数 `{id: string, name?: string, color?: string, avatar?: string}`；至少一个可改字段，否则 `-32602`；`id` id 优先/name 兜底。
   - 行为：只改 `meta.name/color/avatar`（原子写）；`id/workspace/terminal_ref/agent/created_at` 不变，不搬目录、不重启终端；`name` trim 后按 create 规则校验（非法 `-32003`），与其它 Bot 同名（大小写规则同 create 小写模式）→ `-32602`（不自动后缀）；`color` 按 `#rrggbb` 小写（非法 `-32004`）；`avatar` 枚举 `blob-0`..`blob-4`（非法 `-32602`）；推送 `bot.updated`；返回完整 `Bot`（含 status/last_message/unread_count/last_read_message_id/avatar）。
   - 错误：`-32602`、`-32001`、`-32003`、`-32004`。
5. `attachments.import`（**本机 socket 客户端 only；本轮无远程接入**）
   - 参数 `{botId: string, path: string}`；`path` 必须绝对路径、已存在、普通文件（`os.Lstat` 非符号链接/目录/设备/FIFO/socket）、非空；大小 1..20 MiB（20×1024×1024）；按内容嗅探/签名为白名单 MIME；失败映射错误。
   - 行为：daemon 读取复制到 `bots/<id>/attachments/<attachmentId>/{meta.json,blob}`（临时目录 + rename 原子落盘）；`name` 取 basename 清洗（去控制字符/换行/NUL/首尾空白，1..255 字符，保留 Unicode）；`kind` image/file；不记录/不日志来源路径；不修改消息。
   - 结果 `{attachment: Attachment}`；错误：`-32602`、`-32001`、`-32012`、`-32011`、`-32015`。
6. `attachments.read`
   - 参数 `{botId: string, attachmentId: string, offset?: integer, limit?: integer}`；`offset >= 0`（默认 0）；`limit` 原始字节默认 512 KiB、1..1 MiB。
   - 结果 `{data: string(base64), offset: integer, size: integer, eof: boolean, mime: string}`；只读校验 meta/文件大小/`attachmentId` 属于该 bot；`eof = offset+len(data) >= size`。
   - 错误：`-32602`、`-32001`、`-32010`。
7. `attachments.discard`
   - 参数 `{botId: string, attachmentId: string}`；仅当附件未被任何消息引用时删除目录；已引用 `-32014`；不存在 `-32010`；结果 `{discarded: true}`；错误 `-32602`/`-32001`/`-32010`/`-32014`。

### 2.2 修改方法

- `bots.list` / `bots.get`：`Bot` 输出新增必填字段 `avatar`、`unread_count`、`last_read_message_id`（见 §3.1）；其余语义不变。
- `bots.suggest`：结果增 `avatar`（`{name, color, avatar, workspace}`）；无副作用；错误同前（`-32602`/`-32004`）。
- `bots.create`：参数增可选 `avatar`（枚举；省略按新 id 派生）；结果 Bot 带新字段；事件 `bot.created` 的 Bot 也带新字段。
- `messages.sendToBot`：参数增可选 `attachments?: string[]`（附件 id，1..10，无重复）；`text` 允许空字符串仅当 `attachments` 非空；行为：先 import 已存附件元数据挂到消息 → 写消息（含 attachments 完整元数据）→ 推送 `message.created` →（若 role=bot 不适用，user 消息不改未读）→ `terminal.send` 文本 = 原 text + 附件行（见 §5.3）；失败写 system notice 逻辑不变；结果 `{message, delivered, notice?}`（message 含 attachments）。
- `messages.sendToUser`：参数增可选 `attachments?: string[]`；`text` 允许空仅当有附件；消息 role=bot，写消息后推送 `message.created`、再推送 `bot.unread`（若未读计数变化）；不调 `hc`；结果 `{message}`。
- `messages.askUser`：参数增可选 `attachments?: string[]`；`text` 仍必须非空；options 规则不变；消息 role=bot kind=question 带 attachments；推送 `message.created` + `bot.unread`。
- `messages.answer`：参数增可选 `attachments?: string[]`；`text` 允许空仅当 attachments 非空；标记 answered、写 user 消息（带 attachments）、推送 `message.created`（带 `questionId`）、`terminal.send` 文本附附件行；结果 `{question, message, delivered, notice?}`。
- `events.subscribe`：事件类型集合扩展（§4）；连接/重连语义不变。
- 既有错误码 `-32001`..`-32007`、`-32600/-32601/-32602/-32603/-32700` 不变。

### 2.3 新增错误码（`contracts/jsonrpc.md` 表 + `apps/core/internal/model/errors.go`）

| code | kind | 含义 |
| --- | --- | --- |
| `-32010` | `attachment_not_found` | 附件不存在/不属于该 Bot/文件缺失 |
| `-32011` | `unsupported_attachment_type` | MIME/内容不在允许白名单 |
| `-32012` | `attachment_too_large` | 单文件 >20 MiB |
| `-32013` | `too_many_attachments` | 单消息 >10 个附件 |
| `-32014` | `attachment_in_use` | 附件已被消息引用，不可 discard |
| `-32015` | `attachment_invalid` | 来源路径非法/非绝对/非普通文件/符号链接/空文件/不可读 |

## 3. 数据类型与 Schema

新增/修改文件（`contracts/schemas/`，`$id` 用 `urn:odela:contracts:schemas:<file>`；`check-contracts.mjs` 登记校验/引用）：

### 3.1 Bot（修改 `bot.schema.json`）

新增必填输出字段：
- `avatar`: string enum `["blob-0","blob-1","blob-2","blob-3","blob-4"]`（见 §3.4 派生规则）；
- `unread_count`: integer minimum 0；
- `last_read_message_id`: string | null（存在时须匹配消息 id 格式）。
其余字段（id/name/color/workspace/agent/terminal_ref/created_at/status/last_message）不变。

### 3.2 Attachment（新增 `attachment.schema.json`）

```json
{"id":"a_0123456789ab","name":"screenshot.png","mime":"image/png","size":12345,"sha256":"<hex>","kind":"image"}
```
- `id`: `^a_[0-9a-f]{12}$`（生成后固定）；`name`: string 1..255（已清洗，展示名）；`mime`: 白名单 enum（见 §3.5）；`size`: integer 1..20971520；`sha256`: `^[0-9a-f]{64}$`；`kind`: `"image"|"file"`（image 对应 png/jpeg/gif/webp）。
- 不包含主机路径、不包含来源路径。

### 3.3 Message（修改 `message.schema.json`）

- 新增可选 `attachments: Attachment[]`（`minItems:1, maxItems:10`, unique id? 重复 id 在契约层禁用：`uniqueItems:true`/RPC 校验）。
- `text`: 修改为 `type:string` 且允许空字符串，但约束「`text` 为空时必须有非空 `attachments`；`attachments` 缺省时 `text` 非空」（JSON Schema `anyOf` / `if-then`；`decodeMessage` 同步校验：旧消息（无 attachments 且 text 非空）合法；新消息附件-only 合法；`kind=question` 仍要求 role=bot、`answered` 规则不变）。
- `options`/`answered` 规则不变。

### 3.4 头像派生规则（写入 `meta.schema.json`/`storage.md` 描述 + 对齐测试）

- `meta.json` 新增可选 `avatar`（不在 meta 时按 id 派生；写入时规范化 enum 字符串）；`meta.schema.json` required 保持不含 avatar（旧数据合法）。
- 派生算法（与现 desktop BlobAvatar 视觉一致，需 Go/TS 固定测试向量，如 `odela`、`b_...`）：
  - 对 Bot `id` 的 UTF-8 字节做 FNV-1a 32-bit：`hash = 2166136261`，逐字节 `hash ^= b; hash = imul32(hash, 16777619)`（JS 旧实现为 32 位有符号位运算）；取旧实现同样语义的 `abs(int32(hash))`（`Math.abs`）后 `% 5` → `blob-<n>`。
  - 新建未提供 avatar 时：先分配 id，再按该 id 派生并写回 meta（或读取时派生，建议写回便于稳定）；`bots.suggest` 返回的 avatar 可与建议 name 无关（随机 blob-N 亦可，只需合法且 UI 预览/创建传递一致；「换一个」返回新建议）。
- 现有默认 Bot `odela` 的派生值由测试向量固定；desktop 渲染层不再自行按名字/颜色选形状。

### 3.5 MIME 白名单（`primitives.schema.json` 或 `attachment.schema.json` enum）

- `image/png`（`89 50 4E 47 0D 0A 1A 0A`）、`image/jpeg`（`FF D8 FF`）、`image/gif`（`GIF87a`/`GIF89a`）、`image/webp`（`RIFF....WEBP`）；
- `application/pdf`（`%PDF-`）、`text/plain`、`text/markdown`、`application/json`、`text/csv`；
- 内容嗅探以字节为准（`http.DetectContentType` + 必要魔数/JSON 校验，先截取前 512 字节再限制读取总量）；不在白名单（含 SVG/HTML/JS/可执行/压缩包）→ `-32011`；空文件/不可读 → `-32015`；`kind` 派生规则写入 storage/attachment 描述。

### 3.6 Events（修改 `events.schema.json` / `events.md`）

- 新增 `bot.unread`：`{type:"bot.unread", ts, botId, unreadCount: integer, lastReadMessageId: string|null}`。
- 新增 `bot.updated`：`{type:"bot.updated", ts, bot: Bot}`。
- `message.created` 的 `message` 可含 `attachments`（元数据）；其它事件不变。
- 顺序：写消息时 `message.created` 在前，`bot.unread`（若计数变化）在后；`bots.update`/`markRead` 的响应与对应事件可能先/后到达，客户端按 `bot.updated`/`bot.unread` 幂等合并（同现有 `message.created` 先于 RPC 响应约定）。
- `x-odela-events.eventTypes` 更新为 6 种（`message.created`, `bot.created`, `bot.updated`, `bot.deleted`, `bot.status`, `bot.unread`）。

### 3.7 存储 Schema/文档

- 新增 `read.schema.json`：`{last_read_message_id: string|null, updated_at: timestamp}`（required 两字段；`additionalProperties:false`）。
- 修改 `meta.schema.json`：可选 `avatar` enum。
- 修改 `message.schema.json`：`Message.attachments`/空 text 规则。
- `storage.md` 增：
  - `read.json` 路径/语义/迁移/损坏容错；
  - `attachments/<attachment-id>/{meta.json,blob}`（`meta.json` schema 同 Attachment + `created_at` 可选；附件目录不在消息行内嵌二进制；删除 Bot 一并删；GC 规则）；
  - 不存来源路径/不存主机路径在 wire；旧数据兼容说明。
- `examples/` 增/改：
  - `bots` 示例带 `avatar/unread_count/last_read_message_id`；
  - 新增 `attachment.json`、`jsonrpc-markread-*.json`、`jsonrpc-update-bot-*.json`、`jsonrpc-search-*.json`、`jsonrpc-attachments-*.json`、`read.json`、带附件与空 text 的 `messages.jsonl` 行、含 `bot.unread`/`bot.updated` 的 `events.ndjson`；
  - `check-contracts.mjs` 增 schema 注册/引用与示例校验；`contracts/README.md` 目录/错误码/存储说明更新。

## 4. 桌面 Bridge/Shared/IPC 差异（`apps/desktop/src/shared`）

- `protocol.ts` 增：`Attachment`、`SearchHit`、`SearchResult`、`Bot` 新字段、`Message.attachments`、`UpdateBotInput`、`MarkReadInput/Result`、`SearchInput`、`ContextInput`、`AttachmentsReadInput/Result`、`ImportAttachmentInput`、`DaemonEvent` 新变体 `bot.unread`/`bot.updated`；更新 `SendToBotInput/AnswerInput/SendToUser?/AskUser?` 的 attachments；`CreateBotInput.avatar?`、`SuggestBotResult.avatar`。
- `bridge.ts` / IPC 通道新增（窄接口，固定通道，禁止任意 invoke）：
  - `preferencesGet`, `preferencesUpdate`（main 读写 `preferences.json`）；`herdrStatus`（capabilities）+ `herdr-status` 事件（main→renderer 只读真实状态）；
  - `botsUpdate`, `messagesMarkRead`, `messagesContext`, `searchQuery`, `attachmentsPick`, `attachmentsDiscard`, `attachmentsOpen`, `attachmentsReveal`（`pick` 由 main 弹 Electron `dialog.showOpenDialog` → 调 daemon `attachments.import`，返回 `Attachment[]`；`open/reveal` main 分块写临时副本后 `shell.openPath`/`shell.showItemInFolder`）；
  - `updaterGetState`, `updaterCheck`, `updaterDownload`（/retry）, `updaterInstall`, `updaterOpenDownloadPage` + 事件 `updaterState`（见 §6）；
  - `uiReportState`（renderer→main `{selectedBotId, unreadTotal}`）、`navigate`（main→renderer `{botId?, messageId?}`）、`openSettings`（托盘/通知）；
  - `desktopInfo`/`connectionStatus`/`reconnect`/`configGet`/`botsList`/`botsSuggest`/`botsCreate`/`botsDelete`/`messagesList`/`messagesSendToBot`/`messagesAnswer` 保留，inputs/results 按新类型扩展。
- 自定义协议：main 注册 `odela-attachment://`（`protocol.registerSchemesAsPrivileged` + `protocol.handle`，按 `(botId, attachmentId)` 调 daemon `attachments.read` 分块返回带 canonical MIME 的 Response；禁止任意路径/外网 URL；不通过 IPC 传大字节）。renderer 图片 `<img src="odela-attachment://...">`；文件卡打开走 `attachmentsOpen`。
- renderer state：`Bot` 新字段；`bot.unread`/`bot.updated` reducer 分支；搜索状态（query/results/loading/error/context jump）；附件 chips/上传状态；未读 badge 与自动 markRead（窗口聚焦/选中/消息加载及新消息防抖）；偏好/更新/托盘相关仅通过 preload；`MessageScroller.scrollToMessage(messageId)` 定位搜索命中（先 `messages.context` 载入窗口）。
- Bridge 错误映射 `describeBridgeError` 增新错误码中文：`-32010` 附件不存在/已删除、`-32011` 不支持的附件类型、`-32012` 附件超过 20MB、`-32013` 单条消息最多 10 个附件、`-32014` 附件已被使用、`-32015` 无法读取附件文件；`-32602` 情境化（改名冲突等）。
- 桌面偏好（ADR-0028）：`preferences.json` 由 main 单写者；Main 跟踪 `uiReportState`、窗口焦点/可见性、托盘可用性、isQuitting；通知/托盘/快捷键/关窗/单实例实现按 ADR-0028 §5；`closeToTray` 单字段（无 `quitOnClose`）；字段 5 个：`closeToTray/notificationsEnabled/globalShortcutEnabled/autoCheckUpdates/showBotInHerdrApp`（`showBotInHerdrApp` 默认 true）；**开机自启本轮不做（leader 拍板；不设 launchAtLogin 字段/开关/UI）**。
- herdr-app 集成（可选，默认开启；ADR-0028 §7 补充）：`showBotInHerdrApp` 控制；main 仅调用官方 `herdr-app` CLI（`ls`、`do space.new/space.select/tab.select/tab.close/terminal.keep/terminal.park`），不碰内部文件/socket；Bot `terminal_ref` 以 tab 放入专用 space `odela bots`（folder=workspaceRoot）；操作前记录并恢复 active space/tab；启用同步仅 park 本会话 owned/迁移终端，禁用状态启动/同步时仅 park 专用 space 中匹配当前 Bot `terminal_ref`/终端名或 owned 的终端（保留 space）；不可用/失败降级并上报真实 `herdrStatus`（`idle/synced/disabled/unavailable/error`，经 `capabilities.herdrStatus` 与 `herdr-status` 事件）；不新增 daemon 契约。

## 5. 行为细节（daemon）

### 5.1 未读计算

- `read.json` 初始化/迁移（Init 时确保存在；旧 bot 游标=最后一条消息 id，无消息=null；损坏记警告按缺失处理）。
- `unread_count` 计算：ReadMessages 后按游标位置计数其后 `role=="bot"`；游标找不到按 0；Bot wire 视图、`bot.created`/`bot.updated` 返回/携带计数。
- 写消息：role=bot 且非 markRead 场景→计算新旧计数，变化则 `bot.unread`；markRead 变化则 `bot.unread`；`answer` 的 user 消息不改未读（但其 question answered 更新不产生 unread 变化）。
- 并发：沿用 per-bot lock；read.json 更新与 messages 写串行；`Init`/bootstrap 不阻塞旧数据读取。

### 5.2 附件限制/校验

- 导入：绝对路径、`Lstat` 普通文件（拒符号链接）、size 1..20MiB、读取上限保护、sha256、嗅探白名单、name 清洗、原子目录落盘；失败清理临时；不把来源路径写入/记录日志（错误用 basename）。
- 引用校验：sendToBot/sendToUser/askUser/answer 校验 attachments 数组（≤10、无重复、id 格式、属于 bot、存在 meta/blob），挂完整元数据；重复 id → `-32602`；不存在 → `-32010`；>10 → `-32013`。
- 删除 Bot：记录目录整体删除含 attachments；Init GC：清理 `.staging`/未完成临时、删除超过 24h 未被任何消息引用的附件目录（扫描 messages.jsonl 引用集合；注意不要删正在导入的临时目录）。
- read/context/search 不读附件二进制；hash 校验用于存储/测试（读取时可选校验长度）。

### 5.3 hc 投递文本

- `sendToBot`/`answer` 当 attachments 非空：`deliverText = text`；若 text 非空再加 `\n\n`；随后每附件一行 `[附件] {name} → {absBlobPath}`（`absBlobPath = <ODELA_HOME>/bots/<botId>/attachments/<attachmentId>/blob` 绝对路径）。`text` 为空时 deliverText 仅附件行；保证 `terminal.send` 文本非空。消息时间线 `text` 存原始（可空）。
- `sendToUser`/`askUser` 无 hc 投递；`get_messages`/wire 不返回 blob 路径；Bot 通过 hc send 文本获得用户附件路径，Bot 自己发附件已有源路径。

### 5.4 Search/Context

- 扫描实现放 `store`/`service` 新文件（一个文件一个职责，如 `store/search.go`、`service/search.go`）；`messages.context` 基于 ReadMessages 定位索引切片；`search.query` 按 bot 顺序 ListMeta + ReadMessages + strings.ToLower 子串，收集后按 ts desc 排序截断；snippet 生成独立函数 + 单测（中文/英文/大小写/截断/无匹配/空查询）。
- 不引入 SQLite/新索引文件；性能测试基线（几千消息）；不改变 `messages.list` 语义。

### 5.5 头像/更新

- `bots.create` 省略 avatar：分配 id 后派生；`bots.suggest` 返回合法建议；`bots.update` 校验/写 meta/推送 `bot.updated`；重名检查排除自身；不依赖/不改 workspace/hc 终端名；`bot.updated` 与 `bot.created` 结构一致。
- 旧 meta 无 avatar：wire 返回派生值；保存 meta 时未显式修改 avatar 可不回写（保持可选），但返回一致。

## 6. 自动更新（R2-U）契约/资产/脚本清单（ADR-0026）

- `apps/desktop/package.json`：`dependencies` 增 `electron-updater`（6.x 与 electron-builder 26 匹配；PR 写理由/版本）；可增 devDependency `qrcode` 不需要（QR 已随 relay 移出）；其余不变。
- `electron-builder.yml`：`publish: {provider: github, owner: suj1e, repo: odela-releases, releaseType: release}`；`mac.target: [dmg, zip]`；`nsis.differentialPackage: true`；`files` 允许生产 `node_modules`（electron-updater 闭包）同时继续排除源码/测试/prototype/`out/smoke/**`；`app-update.yml` 由 electron-builder 生成进 resources；其余图标/extraResources 保持。
- `scripts/package.mjs`：确保生成并收集 `latest.yml`/`latest-mac.yml`/`latest-linux.yml`、`*.blockmap`、mac `.zip`（`--publish never` 本地生成验证）；产物清单/校验随包二进制 `--version` 不变；SHA256SUMS 规则明确（建议列安装包+mac zip+`latest*.yml`；blockmap 可列入；`release-check` 自洽）。
- `scripts/release-check.mjs`：移除「禁止 electron-updater/publish/latest*/blockmap/app-update.yml」断言，改为要求/校验：
  - package.json dependencies 含 electron-updater（且无 devDependencies 同包）；electron-builder publish github 指向 suj1e/odela-releases；mac target dmg+zip；nsis differentialPackage true；
  - 平台预期产物：win `.exe`+`latest.yml`+`.blockmap`；mac dmg+zip+`latest-mac.yml`（+blockmap 若生成）；linux AppImage+`latest-linux.yml`+`.blockmap`；
  - `latest*.yml` 版本 == package version，引用的安装包/资产存在且非空（可校验 size/sha512 与生成物一致）；
  - 安装目录 `resources/app-update.yml` 存在且 provider/owner/repo 正确；asar 允许生产 `node_modules/`（验证只含 electron-updater 生产闭包、无源码/测试/prototype）且仍含 `out/main/index.js`/`out/preload/index.js`/`package.json`；
  - `--publish never` 不要求上传，仅本地校验。
- `.github/workflows/release.yml`（release worker 改，本 ADR/清单不改 workflow）：package 矩阵 artifact 上传 `latest*.yml`/`*.blockmap`/mac `.zip`；publish 汇总复制安装包+zip+latest*.yml+blockmap 到 `suj1e/odela-releases`（`--latest`）；校验每平台资产齐全/版本一致；release notes 增首个 updater 版本需手动安装、mac 前往下载页、未签名提示；`RELEASE_TOKEN` 权限不变；禁止嵌入 token。
- `apps/desktop/src/shared/updater.ts` 类型：
  - `UpdaterStatus = 'disabled'|'idle'|'checking'|'not-available'|'available'|'downloading'|'downloaded'|'manual-required'|'error'`
  - `UpdaterState {status, version, availableVersion?, percent?, releaseNotes?, error?, manualRequired?: boolean}`
  - IPC：`updater:get-state`, `updater:check`, `updater:download`, `updater:install`, `updater:open-download-page`, 事件 `updater:state`；preload `updater` 命名空间。
- main `updater/` 模块：旧产品已验证的 `autoUpdater` 配置（`autoDownload=false` 由 service 触发/或 `autoDownload=true` 对应默认静默下载；`autoInstallOnAppQuit=false`；`disableDifferentialDownload=true`；Win `installDirectory=dirname(app.getPath('exe'))`；日志 `userData/logs/updater.log`；mac `codesign -dv` 判断 Developer ID，否则 `manual-required`；`quitAndInstall(true,true)` 前 `isQuitting=true`；启动延迟 ~5s 自动检查、间隔 6h、`autoCheckUpdates` 开关、手动检查）。
- 版本/tag：`v0.1.74` 冻结不发布、不移动/删除；完整产品发布由 prepare-release 生成下一 patch（`v0.1.75` 起）；0.1.74 不含 updater，release notes 说明首个含 updater 版本需手动安装。

## 7. CLI / MCP 差异

- CLI：
  - `odela bots ls`/`get` JSON 输出自动含 Bot 新字段（无需改命令，测试更新）；
  - `odela bots edit <bot> [--name NAME] [--color COLOR] [--avatar AVATAR]` → `bots.update`；
  - `odela bots new [--name] [--color] [--avatar]`（参数透传）；
  - `odela read <bot> [--up-to MESSAGE_ID]` → `messages.markRead`；
  - `odela search <query> [--bot BOT] [--limit N]` → `search.query`；
  - `odela send <bot> [text] --attach PATH...`：无 text 需有 attach；逐个 `attachments.import {botId: bot, path(绝对化)}` 后 `messages.sendToBot {botId, text?, attachments:[ids]}`（失败清理：可调 discard 尽力而为）；usage/help/skill 更新；
  - `odela messages <bot>` 输出自动含 attachments 元数据；可选 `odela context` 不强制（CLI 非必须；契约供桌面）。
- MCP（官方 Go SDK v1.9.1，工具名不变，schema 增可选字段）：
  - `send_to_user`：增 `attachments?: string[]`（本机路径；mcp 调 import 后 sendToUser）；
  - `ask_user`：增 `attachments?: string[]`（同上；question text 仍必填）；
  - `create_bot`：增 `avatar?: string`；
  - `get_messages`：返回消息含 attachments 元数据（无主机路径）；`list_bots`/`get_bot` 含新 Bot 字段；
  - `send_to_bot` 本轮不加附件参数（CLI `--attach` 覆盖用户→Bot；如产品后续要求再加）；
  - 不加 `update_bot`/`search`/`mark_read` 工具；`attachments.import` 错误映射为 `isError` 文本；skill 文档补附件用法（发送/提问可带 attachments 路径；回答由 leader 收到）。
- CLI/MCP 超时：附件 import 20MiB 可能较慢，短超时需覆盖（CLI rpc 长操作方法集合加入 `attachments.import`/`discard`，desktop `LONG_REQUEST_TIMEOUT_MS` 用于 import）；仍不引入流式。

## 8. 对齐测试与门禁

- Go：`apps/core/internal/model/contracts_test.go` 校验 examples/新字段；新错误码唯一/对齐 contracts 表；`service` 单测覆盖未读/附件（大小/类型/路径/数量/清理）/头像派生向量/update（重名/改名不变 id/workspace）/search/context；e2e fake hc（JSON-RPC）覆盖新 RPC/事件/附件投递文本/`bot.unread` 顺序。
- CLI：fake daemon 对齐新方法/字段/错误 data.kind；CLI/MCP 工具测试更新（attachments 路径→import→send；edit/search/read）；contracts_test 解析新增方法。
- Desktop：`protocol.test.ts` 对齐 contracts examples；`daemon-wire.ts` 严格解析新字段/事件；main/updater/preferences/tray/notifications 单测（注入 fake autoUpdater/Notification/Tray/dialog/shell/globalShortcut）；renderer reducer/selectors/features 测试（未读、搜索、附件 chips/预览、头像/编辑、偏好/更新 UI）；`check-components` 如需新增 shadcn 组件（Attachment/Command/Progress 已有则复用）走 CLI + lock；preload 窄接口测试。
- 门禁：`node scripts/check-contracts.mjs` 覆盖新 schema/examples；`just check` 全绿；`package`/`release-check` 新规则本地 Windows 验证；隐藏 smoke 扩展（无可见窗口、无残留进程）；`e2e-m1` 扩展 R2/R2-U 元数据验证；`docs/`/ADR/plan/scope/roadmap/status 同步。

## 9. 与 product 草案的差异/需同步点（product 合并计划时按此对齐）

1. 未读事件统一为 `bot.unread {botId, unreadCount, lastReadMessageId}`（不另设 `bot.read`）；`Bot` 除 `unread_count` 外还带 `last_read_message_id`；标记已读 RPC 为 `messages.markRead`；未读存储 `read.json`。
2. 附件：消息 RPC 的 `attachments` 是 **附件 id**（由 `attachments.import` 复制源路径得到，local-only），不是路径；`attachments.read` 分块返回 base64（默认 512KiB/max 1MiB）；存储文件为 `attachments/<id>/{meta.json,blob}`（不用 basename 作磁盘名）；`Attachment` 含 `sha256`；`attachments.discard` 用于未引用附件；`get_messages`/wire 不返回主机路径；纯附件消息 `text` 可空（除 askUser）；MCP 附件仅 send_to_user/ask_user（路径参数）。
3. 头像字段统一为 `avatar: string`（`blob-0`..`blob-4`），不采用 `avatar_shape`/`{shape}` 对象；`bots.update` 重名返回 `-32602`；事件 `bot.updated`。
4. 搜索统一为 `search.query`（bots + messages），另加 `messages.context` 供历史命中定位；`SearchHit` 含完整 `Message` + `snippet`；不加 SQLite/索引；搜索匹配消息 `text`（不搜附件名）。
5. 桌面偏好字段 5 个：`closeToTray`（不设 `quitOnClose` 冗余字段）、`notificationsEnabled`、`globalShortcutEnabled`、`autoCheckUpdates`、`showBotInHerdrApp`（默认 true）；**开机自启本轮不做（leader 拍板，不设 launchAtLogin 字段/Settings）**；通知/托盘/快捷键与 herdr-app 集成按 ADR-0028（含 §7 补充）。
6. 自动更新：provider 定 `github`（旧仓库已验证），非 generic；electron-updater 放 `dependencies` 并调整 asar/release-check；生成/上传 blockmap 但**运行期默认关闭差分下载**（旧 LESSONS 进度归零；如需差分须先做两段式进度验收）；mac 加 `zip` target；Settings 状态机/启动延迟 5s/间隔 6h/不强制重启；版本从 v0.1.75 起（v0.1.74 冻结）。
7. 本轮不包含 relay/iOS：计划/roadmap/scope/README 的 R4 部分移出/标后续；不新增 remote/relay 契约、`relay.json`、remote RPC、apps/relay/mobile 工程；ADR-0027 仅暂缓记录。
8. 附件/未读/头像等新增持久化与字段需同步 `docs/scope.md`/`docs/roadmap.md`/`contracts/README.md`/`docs/tech-design.md`/`docs/plans/odela-tech-design.md`/`docs/runbooks/local-acceptance.md`；`docs/README.md` 登记 full-product-plan 与本清单；**已拍板**：开机自启本轮不做；provider=github；blockmap 生成/上传 + 运行期 Win/Linux `disableDifferentialDownload=true`（ADR-0026）。

## 10. 建议任务拆解（供 leader 派 worker）

- W0（契约/ADR/文档）：落 `contracts/` 全部 §2–§4 变更（openrpc/schemas/examples/README/storage/events/jsonrpc）+ `check-contracts` 更新 + 文档/ADR 索引；先合并再开实现 PR（或同 PR 契约+对齐测试）。
- W1 core+cli：store（read/attachments/search）、service（unread/attachments/search/context/update/avatar）、rpc dispatch、CLI 命令、MCP 工具/skill、fake hc e2e 更新；测试。
- W2 desktop main：preferences、attachments（dialog/import/protocol/open）、updater（ADR-0026，可与 release track 对齐）、tray/shortcuts/notifications/single-instance/close-to-tray、IPC/bridge/shared、preload；测试。
- W3 desktop renderer：未读/通知设置/托盘行为相关 UI、附件 chips/消息展示/预览、头像/编辑弹窗、搜索面板+定位、更新设置分区、错误重试；组件按政策（新增走 shadcn CLI + lock）；测试。
- W4 release/updater 基建：electron-updater 依赖/electron-builder publish/mac zip/nsis blockmap、package/release-check 新规则、release.yml 资产上传、release.md/verification（release worker 配合；本清单只定契约不改 workflow）。
- W5 R3 验收固化：隐藏 smoke/e2e 扩展（未读/搜索/附件/编辑/更新元数据/偏好）、真实模型手测脚本/记录、local-acceptance 更新；最终全量 `just check`/package/release-check 验证。
