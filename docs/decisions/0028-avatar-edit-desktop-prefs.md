# 0028 M2 本地数据与桌面偏好：未读/附件/头像编辑/搜索/偏好边界

- 日期：2026-12-23
- 状态：已采纳（leader 2026-12-23 拍板 #1/#2/#3/#6/#7，架构细节由 architect 定稿；2026-12-24 补充 herdr-app 集成与第 5 偏好字段 `showBotInHerdrApp`（#266/#269）；与 `contracts/` 差异清单见 `docs/plans/odela-m2-contract-delta.md`）
- 关联：`docs/plans/odela-full-product-plan.md`（R2/R2-U 部分）、`docs/plans/odela-m2-contract-delta.md`、`contracts/`、`apps/core`、`apps/desktop`、`apps/cli`

## 背景

完整产品需要补上未读/已读、附件、头像与 Bot 编辑、全局搜索、通知/托盘/快捷键等桌面体验。按 `docs/scope.md`，新增持久化数据/权限/契约前先写 ADR。本 ADR 定稿：

- 数据归属与向后兼容（`read.json`、附件目录、`meta.avatar`、`preferences.json`）；
- 最终 RPC/事件/存储字段命名与错误码；
- 桌面本地偏好 vs daemon 全局配置的边界；
- 通知/托盘/关窗/快捷键/单实例的架构约束（平台差异与降级）；
- 明确不做项。

## 选项（关键取舍）

1. **未读游标**：写进 `meta.json`（每次已读都重写 meta，读写耦合/放大写） vs 独立 `bots/<id>/read.json`（少量原子写、与 meta 解耦）。**选独立 `read.json`**；旧 Bot 缺失时按「现有历史已读」惰性迁移，避免升级后未读爆炸。
2. **未读计数与事件**：客户端各自按 `message.created` 推演 vs daemon 权威计数 + 事件。**选 daemon 权威**：Bot 对象带 `unread_count`/`last_read_message_id`，新增事件 `bot.unread`（新 Bot 消息或标读导致变化时推送）；客户端不维护第二套计数逻辑。
3. **附件传输**：客户端读路径/字节经 socket 上传 vs **daemon 复制来源路径**（leader 决定 #6「CLI/MCP 收路径由 daemon 复制归档」；不做流式）。**选 `attachments.import {botId, path}`**（local-only；daemon 校验/嗅探/复制/哈希归档）；消息方法只接收附件 **id**（非路径），防止客户端伪造元数据；桌面主进程用 Electron `dialog.showOpenDialog` 取路径后调 import，renderer 只拿元数据/id。本轮无远程接入（relay/iOS 暂缓，见 ADR-0027），只有本机 socket 客户端可调用 import/discard。
4. **头像/编辑字段**：`avatar: {shape}` vs `avatar: string enum` vs `avatar_shape`。**选 `avatar: string`**（`blob-0`…`blob-4`），线与存储/建议/创建/更新统一命名 `avatar`；旧数据缺省按既有 BlobAvatar 算法从 Bot `id` 派生，保证视觉不变；`bots.update` 改名只改显示名（leader #3）。
5. **搜索**：SQLite/FTS（新依赖、第二份存储、迁移） vs **扫描 JSONL**。M2 数据量小，选 `search.query` 扫描 `meta.json`/`messages.jsonl`，不新增索引/存储；后续量级需要再加派生索引（另 ADR）。
6. **桌面偏好存储**：放 daemon `config.json`（跨端同步、需新增 RPC/permission）vs **desktop main `userData/preferences.json`**（单机、单写者、无 daemon 契约）。按 leader #7 与产品建议，**桌面本地偏好放 desktop main `userData/preferences.json`**；daemon `config.json` 只保留影响 Bot/时间线的全局项（当前仅 `default_agent`）；本轮不引入 remote/relay 配置（relay/iOS 暂缓，见 ADR-0027）。
7. **托盘/关窗**：默认关窗退出 vs **默认最小化到托盘 + 设置「关闭窗口时退出 odela」（默认关）**（leader #1）；Linux 无托盘降级关窗退出。单实例用 Electron `requestSingleInstanceLock`；**开机自启本轮不做**（不进 `preferences.json`/Settings，列后续；leader 已拍板）。

## 结论（定稿命名与规则）

### 1. 未读/已读

- 存储：`<ODELA_HOME>/bots/<bot-id>/read.json`（daemon 单写者，同目录临时文件 + rename 原子写，0644）：
  ```json
  {"last_read_message_id": "m_...|null", "updated_at": "2026-12-23T08:00:00.000Z"}
  ```
  - 旧 Bot 无 `read.json`：daemon 在 `Init`/首次读取时把游标初始化为当前最后一条消息 id（无消息则 `null`）并写入（迁移语义 = 旧历史全部已读）；损坏 `read.json` 记警告并按缺失处理（不阻塞启动）。
  - `messages.jsonl` 不新增已读字段；附件/未读均不改变已有消息行格式。
- 计数定义（写死）：`unread_count` = 时间线中位于游标之后、且 `role == "bot"` 的消息数量（`kind=text` 与 `kind=question` 都计入，含已回答 question；**不含** `role=user` 与 `role=system`）。游标可指向任意角色消息；找不到游标 id（异常/损坏）按全部已读（0）处理并告警。
- 契约：
  - `Bot` 增必填输出字段 `unread_count: integer >=0`、`last_read_message_id: string|null`（`bots.list/get/create/update`、`bot.created`/`bot.updated` 均带）。
  - 新增 `messages.markRead {botId, upToMessageId?}` → `{botId, last_read_message_id, unread_count}`：`upToMessageId` 省略 = 当前最后一条消息（无消息则无操作，游标保持 `null`、计数 0）；提供时必须存在于该 Bot 时间线且非空，否则 `-32002 message_not_found`；只前进不后退（目标位于当前游标之前/相同 = 无操作）；幂等；成功后若游标/计数变化，推送 `bot.unread`。
  - 新增事件 `bot.unread`：`{type:"bot.unread", ts, botId, unreadCount, lastReadMessageId}`。触发：新写入 `role=bot` 消息（在 `message.created` 之后推送，计数按游标计算）或 `messages.markRead` 改变游标/计数时。客户端（desktop）以该事件与 `bots.list` 为权威，不本地维护第二套未读计算；`message.created` 顺序在前、`bot.unread` 在后（同连接顺序保证）。
  - CLI：`odela bots ls` JSON 输出自动含新字段；新增 `odela read <bot> [--up-to MESSAGE_ID]` 调 `messages.markRead`；MCP 不暴露 markRead（Bot 无未读概念）。
- 桌面行为：窗口聚焦且当前查看该 Bot 时自动调 `messages.markRead`（目标 = 最新消息 id；防抖 150–300ms、单飞；读取失败下个事件重试）；选中 Bot 进入会话即标读（不做「滚到底才标读」）；发出用户消息不自动标读旧 Bot 消息。正在查看的 Bot 在 `unread_count` 短暂变化时 UI 不闪烁（markRead 成功后以事件/回包为准）。左栏未读 `Badge` 数字（>99 显示 `99+`），选中行不显示数字；托盘菜单/应用 badge 显示总未读；通知合并窗口见下。
- 存储 schema：新增 `contracts/schemas/read.schema.json`；`openrpc.json` 的 `x-odela-storage` 登记。

### 2. 附件

- 上限（leader #6）：单文件 **≤ 20 MiB（20×1024×1024 字节）**、单消息 **≤ 10 个附件**；不做流式上传/断点续传/分片续传。`Message.text` 允许空字符串**仅当** `attachments` 非空（`sendToBot`/`sendToUser`/`answer`；`askUser` 的 `text` 仍必须非空）。`messages.answer` 可带附件（回答作为用户消息，附件随消息）；`messages.askUser` 可带附件（question 附件）。
- 存储布局（daemon 独占；安全文件名只作显示，不作为磁盘路径）：
  ```txt
  <ODELA_HOME>/bots/<bot-id>/attachments/<attachment-id>/
    meta.json     # {id,name,mime,size,sha256,kind,created_at}
    blob          # 原始字节；不保留可执行位；basename 只存 meta.name
  ```
  - `attachment-id` = `a_` + 12 位随机十六进制；目录原子 rename 落盘；删除 Bot 时随记录目录一并删除；`Init` 清理未完成临时文件与超过 24h 未被任何消息引用的孤儿附件（`attachments.discard` 可即时清理未引用附件）。
  - 不使用原文件名做磁盘路径（规避 Windows 保留名/分隔符/长度/大小写冲突/路径穿越）；`name` 取 basename，去控制字符/NUL/换行/首尾空白，1..255 字符，保留 Unicode（仅展示）。
- 白名单/嗅探（保守；按内容不按扩展名；声明值不信任）：
  - 允许：`image/png`、`image/jpeg`、`image/gif`、`image/webp`、`application/pdf`、`text/plain`、`text/markdown`、`application/json`、`text/csv`；`kind` = `image`（前四种）或 `file`（其余）。
  - 明确拒绝：SVG、HTML、JavaScript、可执行文件/脚本、压缩包、字体、音视频（后续按需扩展）；PDF/图片用魔数/`http.DetectContentType` + 格式签名校验；不能确定的 MIME 拒绝 `-32011 unsupported_attachment_type`。
  - 来源路径：`attachments.import {botId, path}` **local-only**；`path` 必须为绝对路径、存在、非空、普通文件（拒绝目录/设备/FIFO/socket/符号链接；`Lstat` 校验）；先 stat 检查大小（>20MiB 拒绝），再 `io.LimitReader` 复制并计算 sha256，不把来源路径写入消息/事件/日志（错误信息只显示 basename）；空文件拒绝；来源不限制在 workspace（用户可从任意本机位置选文件；Bot 侧本地路径由 CLI/MCP 传给 daemon 复制；远程连接禁止此方法）。「路径越界校验」同时覆盖：目标存储路径由 daemon 生成 id 目录、绝不使用客户端路径；`attachments.read` 按 `(botId, attachmentId)` 查 meta，校验 id 格式并确保目标在 bot 附件目录内，拒绝 `..`/分隔符。
- 契约/API：
  - `Attachment`（wire/存储同形）：`{id, name, mime, size, sha256, kind: "image"|"file"}`；`Message.attachments?: Attachment[]`（最多 10；无附件时字段缺省；不内嵌二进制/主机绝对路径）。
  - `attachments.import {botId, path}` → `{attachment: Attachment}`（local-only）。
  - `attachments.discard {botId, attachmentId}` → `{discarded: true}`（local-only；仅未引用附件可删；已引用返回 `-32014 attachment_in_use`；不存在 `-32010 attachment_not_found`）。
  - `attachments.read {botId, attachmentId, offset?, limit?}` → `{data: base64, offset, size, eof, mime}`（本机 socket 客户端可用；`offset` 默认 0 ≥0；`limit` 原始字节默认 512 KiB、最大 1 MiB；`size` 为总字节；`eof` 表示已到末尾；用于桌面 `odela-attachment://` 自定义协议分块预览/打开；`attachmentId` 不存在 `-32010`；`offset` 越界 `-32602`）。
  - `messages.sendToBot/sendToUser/askUser/answer` 增可选 `attachments?: string[]`（附件 **id**，1..10；daemon 校验属于该 Bot、存在、未超限；不存在的 id → `-32010 attachment_not_found`；重复 id 去重或拒绝？统一保留顺序但去重？**定：拒绝重复 id `-32602`**）。消息行保存完整 `Attachment[]` 元数据（不保存 path）。
  - 错误码：`-32010 attachment_not_found`、`-32011 unsupported_attachment_type`、`-32012 attachment_too_large`、`-32013 too_many_attachments`、`-32014 attachment_in_use`、`-32015 attachment_invalid`（路径非法/非普通文件/符号链接/空文件/不可读）。
- 投递给 Bot（`messages.sendToBot` / `messages.answer`）：message.text 存原文（可空）；调用 `terminal.send` 的文本 = 原 text + 每个附件追加一行：
  `[附件] <name> → <ODELA_HOME>/bots/<botId>/attachments/<attachmentId>/blob`（绝对路径；有 text 时前置 `\n\n`；name 已清洗无换行）。Bot 可从该路径直接读取附件；`Message.attachments` 元数据随消息持久化/事件推送；`get_messages`/CLI 只返回元数据，**不返回主机路径**（Bot 路径来自 hc send 文本；renderer 也不接触主机路径）。`messages.sendToUser`/`askUser` 不调 hc send。
- Bot 侧/CLI/MCP：
  - MCP `send_to_user` / `ask_user` 增可选 `attachments?: string[]`（本机绝对路径）；`odela mcp` 先逐个调 `attachments.import {botId=归属 bot, path}`，再带 id 调消息方法；失败转 `isError`；`get_messages` 返回附件元数据。skill 文档补：可把本机文件作为附件回报/提问，路径由 daemon 复制归档。
  - CLI：`odela send <bot> [text] --attach PATH...`（`--attach` 可多次；无 text 时须有附件；先 import 再 send）；`odela messages` 输出含附件元数据。
- 桌面 UI/IPC：
  - 附件选择：renderer 调 `attachments.pick(botId)` → main 用 Electron `dialog.showOpenDialog({properties:['openFile','multiSelections']})` 取路径（renderer 不接触路径），逐个调 daemon `attachments.import`，返回 `Attachment[]` 给 renderer 展示 chips（文件名/大小/图标/移除；超限/非法类型/失败显示中文错误，可移除/重试）；移除 chip 调 `attachments.discard`（若已发送失败/未引用）；发送时把附件 id 传给 send。
  - 展示：消息内 `Attachment`/`AttachmentGroup` 受保护 shadcn 组件（若需新增走官方 CLI + 重建 lock）：图片 `<img src="odela-attachment://<botId>/<attachmentId>">`（main 在 `app.whenReady` 前 `protocol.registerSchemesAsPrivileged`，`protocol.handle('odela-attachment', …)` 通过 daemon `attachments.read` 分块取字节并返回带 canonical MIME/长度限制的 Response；仅允许已知 botId/attachmentId，禁止任意路径/远程 URL）；点击图片 Dialog 预览；文件卡显示名称/大小/类型图标 + 「打开」「在文件夹显示」（main 把附件分块写入 `app.getPath('temp')/odela-attachments/<attachmentId>/<safeName>` 后 `shell.openPath` / `shell.showItemInFolder`，写前清旧副本；不自动执行）；文本类可在预览 Dialog 显示前若干 KB 纯文本（可选）；附件缺失/损坏显示「附件不可用」不崩溃；历史重开可查看。
  - 不把附件字节/路径传 renderer（自定义协议 URL 仅 id；打开由 main 执行）。

### 3. 头像 + Bot 编辑（改名仅显示名）

- 头像模型（leader #2）：颜色（现有 8 色板 `#rrggbb`）+ 5 个内置 blob 图案 `blob-0`…`blob-4`（对应现有 `BlobAvatar` 的 5 条路径，不引头像库）；不做自定义图片上传（后续再做，另 ADR/契约）。
- 字段命名：**`avatar: string`**，枚举 `blob-0`..`blob-4`；存储 `meta.json` 增可选 `avatar`；wire `Bot` 增必填 `avatar`（始终返回解析后的有效值）。旧数据/缺省时 daemon 按现有桌面算法从 **Bot id** 派生（保持视觉不回归）：`FNV-1a 32-bit` 对 UTF-8 id 字节，按 JS 旧实现语义（32 位有符号运算后取绝对值）`% 5` → `blob-<n>`；算法写进 `storage.md`/schema 描述，Go/TS 各实现共享固定测试向量（`odela` 等）对齐。渲染层 `BlobAvatar` 直接按 `bot.avatar` 选路径，不再自行按名字/颜色哈希；新建预览使用 `bots.suggest` 返回值。
- 契约：
  - `bots.suggest {color?}` 结果增 `avatar`（合法建议值；不产生副作用）。
  - `bots.create {name?, color?, avatar?}`：`avatar` 可省（省略时按新 id 派生后返回）；非法 `avatar` → `-32602 invalid_params`；颜色非法 `-32004`；名字非法 `-32003`；重名仍自动后缀（create 保持 M1 行为）。
  - 新增 `bots.update {id, name?, color?, avatar?}`（`id` 支持 id 优先/name 兜底）→ `{bot: Bot}`；至少提供一个修改字段否则 `-32602`；`name` 校验同 create（非法 `-32003`）；与其它 Bot 重名 → **`-32602 invalid_params`**（leader #3；不自动后缀）；`color`/`avatar` 非法分别 `-32004`/`-32602`；**只改 `meta.name/color/avatar`**，`id`/`workspace`/`terminal_ref`/`agent`/创建时间不变、不搬目录、不重启终端（hc 终端名保持原值；hc 事件/对账用地址+labels `odela.bot=<id>`，不依赖名字；新建 Bot 唯一名同时检查 meta 名与 workspace 目录）。meta 原子写；返回更新后的完整 `Bot`（含 status/last_message/unread_count/avatar）；推送事件 `bot.updated {type:"bot.updated", ts, bot: Bot}`。名字解析立即生效（旧名不再命中，除 id/新名）。
  - 事件契约：`events.md` / `events.schema.json` / `openrpc x-odela-events` 增 `bot.updated`（以及 §1 的 `bot.unread`）。
  - CLI：`odela bots edit <bot> [--name NAME] [--color COLOR] [--avatar AVATAR]`；MCP 不加 update_bot 工具（产品范围）；`create_bot` 增可选 `avatar`；`list_bots`/`get_bot` 输出自动带新字段。
- UI：新建 Bot 弹窗展示 5 图案可点选（「换一个」重掷名字/颜色/图案）；编辑入口在侧栏行/会话头（受保护组件 `SidebarMenuAction`/`DropdownMenu`/`Dialog` 组合，走 shadcn 官方；不手写 primitive），弹窗可改名称/颜色/图案，并明示「工作目录与 hc 终端名保持不变：{workspace}」；失败字段级错误保留原值；成功后列表/头部/消息流/通知标题实时更新（`bot.updated` 或回包；桌面 state 更新，搜索摘要/未读保持）。旧 Bot 无 avatar 正常显示派生图案；重启保持。
- 已确认不改：Bot workspace 路径不变；`hc` 终端名不变；重命名不迁移数据。

### 4. 全局搜索

- 契约：新增 **`search.query {query, botId?, limit?}`** → `{bots: Bot[], messages: SearchHit[]}`：
  - `query` 去除首尾空白后 1..200 字符，空/超长 `-32602`；`botId?` 为 id/name（不存在 `-32001`）时搜索结果限定该 Bot（bots 仅该 Bot 且名字匹配时返回，messages 仅该 Bot）；`limit?` 默认 50、范围 1..100（messages 上限）；bots 最多 20。
  - `bots`：按 `name` 大小写不敏感子串匹配，排序沿用 `bots.list`（默认 Bot 最前/创建时间）；返回完整 `Bot`。
  - `messages`：`SearchHit = {botId, message: Message, snippet: string}`；对消息 `text` 做大小写不敏感**字面子串**匹配（不解释正则/通配符；Go `strings.ToLower` 简单 Unicode 小写）；所有角色（user/bot/system）都可搜；按 `ts` 降序（同 ts 按 bot 列表序/id）；`snippet` 为匹配位置附近最多 120 字符（折叠空白，前后加 `…`）；不搜附件二进制/文件名（后续可扩展）。
  - 只读扫描 `meta.json`/`messages.jsonl`；不新增索引/不引 SQLite/FTS；单次扫描按 bot 顺序、跳过损坏行；测试覆盖大小写/中文/截断/无结果/损坏文件/性能基线（如 5k 消息）。
  - 新增 **`messages.context {botId, messageId, limit?}`** → `{messages: Message[]}`：搜索命中定位/历史跳转用；返回包含目标消息的连续窗口（总数 ≤ `limit`，默认 100、范围 1..200，尽量以目标居中，边界截断；旧→新排序）；目标不存在 `-32002`；用于桌面点击搜索结果后加载上下文再用 `MessageScroller.scrollToMessage(messageId)`（官方 API，已确认 `@shadcn/react/message-scroller` 提供 `scrollToMessage`）。
- CLI：`odela search <query> [--bot BOT] [--limit N]`；MCP 不暴露。
- 桌面 UI：侧栏搜索框输入 ≥1 字符防抖 ~200ms（取消过期请求、加载/错误/空态）→ 调 `search.query`，分区展示 Bots 与消息（Bot 名/角色/时间/片段高亮，最多显示上限并提示）；点击 Bot 选中；点击消息结果：选中 Bot、必要时用 `messages.context` 替换该 Bot 消息窗口、`scrollToMessage` 定位并短暂高亮（~1.5s）、关闭/保持搜索按 UX 定稿；Esc/清除回到正常列表；键盘上下/Enter 可用（`Command` pattern 或列表 roving focus，不自写 primitive）；旧侧栏本地过滤不保留第二套逻辑（空 query 直接显示 bots 列表）。选中 Bot 后按未读规则自动标读（定位到某消息仍以进入该 Bot 为准）。

### 5. 桌面本地偏好：通知/托盘/关窗/快捷键/单实例/自动更新开关

- 边界（leader #7 与 product 建议）：
  - **desktop 本地偏好**：`app.getPath('userData')/preferences.json`，由 Electron main 独占、原子写、版本化（`version:1`，缺字段取默认，损坏记警告回退默认不崩溃）；renderer 经窄 preload/IPC 读写，不直接读写文件。
  - **daemon `config.json`**：保持仅全局 Bot/时间线项（`default_agent`）；`config.get` 只读不变；不塞通知/更新/窗口偏好。
- `preferences.json` 字段（定稿）：
  ```json
  {
    "version": 1,
    "closeToTray": true,
    "notificationsEnabled": true,
    "globalShortcutEnabled": true,
    "autoCheckUpdates": true,
    "showBotInHerdrApp": true
  }
  ```
  - `closeToTray` 单字段表达关窗行为（UI「关闭窗口时退出 odela」= 取反 `!closeToTray`，默认关闭即 `closeToTray:true`；不再设 `quitOnClose` 冗余字段）；Linux 无托盘降级时该设置无效并隐藏/禁用说明。
  - `globalShortcutEnabled` 默认开，固定加速键 `CommandOrControl+Shift+O`（显示/聚焦/隐藏切换；自定义录制后续；注册失败在设置显示冲突原因、可关闭、不崩溃；退出 `globalShortcut.unregisterAll()`；Wayland 不可用降级提示）。
  - `autoCheckUpdates` 见 ADR-0026（默认开；手动检查不受开关影响）。
  - `showBotInHerdrApp`（默认 `true`）：是否在 herdr-app 专用 space `odela bots` 中显示 Bot 终端；可在 Settings 关闭；详见下方「herdr-app 集成（补充）」。
  - **开机自启：leader 2026-12-23 拍板本轮不做**，不进 preferences 字段与 Settings；后续版本再评估（届时另写/更新 ADR，Win/mac `app.setLoginItemSettings`、Linux `.desktop` 等平台差异另定）。
  - 通知偏好仅开关；系统权限状态由 OS 决定，不持久化伪造；`app.setAppUserModelId` 打包用 `com.odela.desktop`、dev 用 `com.odela.desktop.dev`（避免旧 LESSON dev 污染任务栏/通知身份）。
- 窗口/托盘/通知架构（Electron 官方能力，不自写 primitive）：
  - `src/main/preferences.ts`（读写/校验）、`tray.ts`（Tray+Menu；菜单：打开 odela、未读（总未读/前几个 Bot）、设置…、检查更新/重启安装（按 updater 状态）、退出 odela；点击切换窗口；Linux 创建失败降级：无托盘、关窗退出、设置隐藏托盘项/说明）、`notifications.ts`（`Notification.isSupported()` + `new Notification`；标题 Bot 名；正文单行截断 ~120 字、question 前缀「需要你拍板：」、纯附件「发送了附件：name」；同一 Bot 批处理：2s 静默防抖、最长 5s 窗口，多条合并为「{Bot 名}：N 条新消息」；仅 `role=bot` 消息触发；用户消息/system 不触发；窗口失焦/隐藏/最小化时触发；点击 → 显示/聚焦窗口并向 renderer 发 navigate 事件（选中 Bot、标读）；`failed`/不支持 → 设置显示不可用/失败提示，不假成功）；
  - `src/main/shortcuts.ts`、`src/main/single-instance.ts`（`requestSingleInstanceLock` 失败即退出；`second-instance` 显示/聚焦窗口）；`window-behavior.ts`/`window.ts` close 钩子（2026-12-24 #273 统一）：所有平台统一遵守 `closeToTray`——`!isQuitting && preferences.closeToTray && trayAvailable` → `preventDefault` + `hide()`（macOS 可从 Dock/托盘重新显示，Win/Linux 最小化到托盘）；`closeToTray=false` 或无托盘（含 Linux 无托盘降级）→ 退出 `app.quit()`；Cmd+Q/托盘退出始终真正退出；`before-quit` 置 `isQuitting` 让 close 不拦截；updater 安装前也置 `isQuitting`；
  - renderer → main 窄 IPC `ui.reportState {selectedBotId, unreadTotal}`（renderer 从 daemon 状态计算总未读/选中 Bot；main 用于通知抑制、托盘标题/菜单/badge；`app.setBadgeCount` mac/Linux 支持时）；main → renderer `navigate {botId?, messageId?}`/`openSettings`（通知/托盘点击）；托盘菜单「设置」显示窗口并打开设置弹层；
  - IPC 扩展全部窄方法/固定通道：`preferences.get/update`、`attachments.pick/discard/open/reveal`、`updater.*`（ADR-0026）、`ui.reportState`、`navigate` 事件、`herdrStatus` 能力与 `herdr-status` 事件（只读真实状态）；preload 不暴露任意 invoke/Node/路径；不引入远程配对/令牌（relay/iOS 本轮暂缓）。
- 平台差异与降级：
  - Windows：通知需 AppUserModelId + NSIS 快捷方式（已有）；托盘 `Tray`；`setLoginItemSettings` 支持；`shell.openExternal('ms-settings:notifications')` 作为「打开系统通知设置」最佳努力；无托盘不会（Windows 支持）。
  - macOS：关闭窗口隐藏、Dock 恢复、Cmd+Q 退出；通知权限由系统控制（`Notification` 失败事件/不支持时设置提示；打开系统设置用 `x-apple.systempreferences:com.apple.preference.notifications` 最佳努力）；托盘为菜单栏图标（用模板图标或现有资源）；ad-hoc 签名对系统通知可能有限制，验证并文档说明。
  - Linux：`Tray` 在部分桌面/Wayland（GNOME 无扩展）不可用/不可见——尽力检测创建失败/异常（无法可靠检测所有不可见情况则设置里提示兼容性）；创建失败时 `trayAvailable=false` → 关窗退出、隐藏托盘项；`globalShortcut` 在 Wayland 可能注册失败 → 设置提示；`setLoginItemSettings` 不支持 → 自启设置显示不可用或通过 `.desktop` 实现并文档；通知依赖 libnotify/桌面环境，`isSupported` false 时禁用提示。
  - 单实例全平台；全局快捷键冲突/失败不阻塞启动；开机自启本轮不做（无 UI/字段）。

### 5.1 herdr-app 集成（可选，默认开启；2026-12-24 补充，#266/#269）

- **偏好**：`showBotInHerdrApp`（`preferences.json` 第 5 字段，默认 `true`，Settings 可关闭）；不写 daemon `config.json`。
- **边界**：只调用官方 `herdr-app` CLI（`execFile('herdr-app', args)`，`windowsHide`，4s 超时，不 shell），不读写 herdr-app 内部文件/socket；herdr-app 未安装/未运行/超时/输出无法解析时静默降级，不阻塞启动、不弹窗、不伪造成功。
- **官方命令**：`ls`（解析 spaces/tabs/terminals 与 active space/tab）；`do space.new --name "odela bots" --folder <workspaceRoot> --focus false`（不存在专用 space 且 desired 非空时创建，并清理其初始 shell tab：`do tab.close --id <id> --confirmed true`）；`do space.select --id`、`do tab.select --id`；`do terminal.keep --terminal <ref> --place tab`（把 Bot `terminal_ref` 以 tab 放入专用 space）；`do terminal.park --terminal <ref>`（收回）。
- **专用 space**：名称固定 `odela bots`，folder = workspaceRoot（`~/odela-workspace`）；按 name + 规范化 folder 识别已有 space。
- **owned 边界**：启用同步时只 `terminal.park` 本会话记录/迁移的 owned Bot 终端；Bot 删除、`terminal_ref` 变化时 park owned；禁用状态启动/同步时也会只读 `ls` 定位专用 `odela bots` space（name+folder），park 其中匹配当前 Bot `terminal_ref`/终端名或本会话 owned 的终端（保留 space，不动其它 space/终端）；尝试采纳已在目标 space 的 Bot 终端。
- **恢复焦点**：操作前记录原 active space/tab；完成后（含失败路径 `finally`）尝试 `space.select`/`tab.select` 恢复原显示。
- **状态与降级**：`HerdrIntegrationStatus.state` = `idle` / `synced` / `disabled` / `unavailable` / `error`（附真实 `message`、`managedCount`、`lastSyncAt?`）；状态经 preload/IPC（`capabilities.herdrStatus` 与 `herdr-status` 事件）展示；单飞合并重复触发。
- **触发**：daemon 连接成功并拉取 Bot 列表、`bot.created/updated/deleted`（含 `terminal_ref` 变化）、偏好 `showBotInHerdrApp` 变化、开关切换。
- **实现位置**：`apps/desktop/src/main/{herdr-cli,herdr-actions,herdr-layout,herdr-integration}.ts`、`src/shared/herdr.ts`、`src/main/desktop-runtime.ts` 与 `herdr-*.test.ts`。

### 6. 明确不做（本 ADR 范围外）

- 自定义头像图片上传/裁剪（leader #2 列为后续）。
- 附件流式上传/断点续传、附件编辑/删除单条消息、附件在 workspace 内复制（存储统一 daemon 管）。
- SQLite/FTS 搜索索引（M2 扫描 JSONL；性能和索引另评估）。
- daemon `config.set` / 把桌面偏好同步到 daemon；通知开关跨设备同步。
- 开机自启（leader 拍板本轮不做，不进必选/字段/Settings；后续再评估）。
- 全局快捷键自定义录制（固定默认 + 开关）。
- 多用户/多租户、远程接入（relay/iOS 本轮暂缓）、附件病毒扫描/沙箱（仅类型/魔数/size 白名单 + 不执行 + OS 打开）；PDF 安全渲染器（用系统默认应用用户主动打开）。

## 后果

- 变容易：daemon 权威未读/附件、旧数据兼容（read.json/meta.avatar 缺省、attachments 可选）、桌面偏好与 daemon 解耦、搜索无需新存储；Electron 官方 Tray/Notification/globalShortcut/singleInstance/dialog/shell/protocol 覆盖需求。
- 变难：附件新增存储目录/限额/嗅探/自定义协议/多端读取；`bots.update` 改名与 name 引用缓存需客户端刷新；`bot.unread`/`bot.updated` 事件需各端处理；通知权限/托盘/快捷键平台差异与 Linux 降级；搜索全量扫描性能边界。
- 必须同步：`contracts/`（openrpc/schemas/examples/README/storage/events/jsonrpc）、`docs/plans/odela-full-product-plan.md`、`docs/tech-design.md`/`docs/plans/odela-tech-design.md`、`docs/scope.md`、`docs/roadmap.md`、`docs/status.md`、`docs/design/ui-ux-standard.md`/`component-policy.md`（新受保护组件 lock）、`docs/runbooks/local-acceptance.md`、各 app README、Go/TS 对齐测试与 `just check`。

## 复审条件

- 需要头像上传/图片、附件流式/大文件、搜索索引/全文、跨设备偏好同步、通知权限精确检测、托盘/快捷键自定义、开机自启或重启 relay/iOS 时另开 ADR/变更。
- 未读语义变化（按客户端独立游标、仅未读到底部、多用户）时重审 `read.json` 与事件模型。
