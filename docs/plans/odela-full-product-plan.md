# odela 完整新产品计划（M2 体验补齐 + 自动更新；relay/iOS 后续未排期）

- 状态：已定稿 v3（2026-12-23；产品/UX 主笔；leader 已拍板，见 §7.1；契约/存储命名已按 [`odela-m2-contract-delta.md`](odela-m2-contract-delta.md)（architect 定稿）对齐。**用户最新决定：odela-relay + iOS 移出本轮**，当前完整产品范围 = **R2 体验补齐 + R2-U 自动更新 + R3 验收固化**；relay/iOS 见 §10「后续（未排期）」。）
- 依据：用户指令「都做完再打包，自动更新一并做完，整个新产品要做完」；范围见 [`refactor-product-requirements.md`](refactor-product-requirements.md)、[`../scope.md`](../scope.md)；里程碑见 [`../roadmap.md`](../roadmap.md)；发布约定见 [`../release.md`](../release.md)；M1 计划与验收见 [`odela-m1-implementation-plan.md`](odela-m1-implementation-plan.md)。
- 说明：M1（桌面核心 + daemon + CLI/MCP + 三平台打包 0.1.74）已并入 `main`；本计划覆盖 M1 之后的**完整产品**功能，全部纳入同一条交付线，分波并行推进。

## 0. 一页摘要（给 leader 评审：范围 / 契约差异 / 任务拆解 / 验收）

- **交付物**：R2 桌面体验补齐（未读+通知、托盘/关窗/快捷键、附件实装、头像+编辑、全局搜索、错误重试）+ R2-U 自动更新（electron-updater + odela-releases feed + release 资产/流程改造）+ R3 验收固化（真实模型手测、真实 desktop↔daemon 隐藏 smoke 入 just）。**odela-relay + iOS 已移出本轮**（用户最新决定；后续未排期，见 §10）。
- **已拍板**：#1 关窗默认托盘（Settings「关闭窗口时退出 odela」默认关）；#2 头像=8 色+5 blob 图案不做图片上传；#3 改名只改 `meta.name`（id/workspace/终端不变，冲突 `-32602`）；#4 ~~relay/iOS~~ 已按用户最新决定移出本轮（apps/relay、apps/mobile 保持 README 占位；后续未排期，见 §10）；#5 更新=启动自动检查+静默下载+提示重启（不强制），Settings 开关/手动检查/进度/重试，mac 失败「前往下载页」；#6 附件≤20MB/文件、≤10/消息、不流式、daemon 管存储/收路径复制；#7 契约/存储先落文档/ADR；**开机自启本轮不做**（不在 preferences/设置里，列后续）。
- **契约差异清单（定稿要点；完整逐条见 [`odela-m2-contract-delta.md`](odela-m2-contract-delta.md)，实现以该清单 + `contracts/` 为准）**：
  1. 未读：`bots/<id>/read.json`（`{last_read_message_id, updated_at}`）；`Bot` 增 `unread_count`、`last_read_message_id`、`avatar`；新 `messages.markRead {botId, upToMessageId?}`；新事件 `bot.unread {botId, unreadCount, lastReadMessageId}`；`unread_count` 只计 `role=bot`（含 question），`user`/`system` 不计。
  2. 附件：`Attachment {id, name, mime, size, sha256, kind:"image"|"file"}`；`Message.attachments?: Attachment[]`（≤10；仅有附件时 `text` 可空，`askUser` 的 `text` 仍必填）；`attachments.import {botId, path}`（本机 socket only，daemon 复制归档；≤20 MiB；MIME 白名单）/`attachments.read`（分块 base64，默认 512KiB、max 1MiB）/`attachments.discard`；`messages.sendToBot/sendToUser/askUser/answer` 的 `attachments?: string[]` 是附件 **id**；存储 `bots/<id>/attachments/<attachmentId>/{meta.json,blob}`；wire/`get_messages` 不返回主机路径；`terminal.send` 文本追加 `[附件] name → blob 路径`；CLI `send --attach`，MCP 仅 `send_to_user`/`ask_user` 带路径参数；新错误 `-32010`..`-32015`。
  3. 头像/编辑：`avatar: string` 枚举 `blob-0`..`blob-4`（按 FNV-1a(id) 派生缺省；不加 `avatar_shape`/对象）；`bots.suggest` 返回 `avatar`、`bots.create` 增 `avatar?`；新 `bots.update {id, name?, color?, avatar?}` + 事件 `bot.updated {bot}`；改名仅写 `meta.name`（id/workspace/terminal 不变），重名 `-32602`。
  4. 搜索：新 `search.query {query, botId?, limit?}` → `{bots, messages: SearchHit[]}`（`SearchHit={botId, message, snippet}`）；新 `messages.context {botId, messageId, limit?}` 供历史命中定位；匹配 `message.text` 子串（不解释正则/不搜附件名）；只读扫描 JSONL，不引 SQLite/索引。
  5. 桌面偏好：`userData/preferences.json` 字段 `closeToTray`（默认 true）、`notificationsEnabled`、`globalShortcutEnabled`、`autoCheckUpdates`；**本轮无 `launchAtLogin`/开机自启**（列后续）；daemon `config.json` 保持 `default_agent`。
  6. 自动更新（发布/桌面侧，不改 daemon 契约）：`electron-updater` 放 `dependencies`（asar 允许其生产闭包，release-check 调整）；`publish: github suj1e/odela-releases`；mac `dmg+zip`；NSIS `differentialPackage: true`；产物 `latest*.yml`+`.blockmap`（mac zip）；**运行期 `disableDifferentialDownload=true`（默认禁用差分下载）**；新版本从 **v0.1.75** 起（v0.1.74 冻结不动）；Settings/托盘更新状态机。
  7. relay/iOS 不在本轮：不新增 relay/`remote.*`/远程白名单/`relay.json`/配对令牌，不改 `apps/relay`、`apps/mobile`。
- **任务拆解（Wave）**：W0 ADR 0026/0028 + 契约草案（product+architect）→ W1 并行 T-A core/contracts/cli、T-B desktop 通知/托盘/未读、T-C desktop 附件/头像/编辑/搜索、T-D 更新基建/发布脚本（已另派）、T-E desktop updater+Settings UI、T-F 验收固化/隐藏 smoke → W2 R2+R2-U 联调验收发布 → W3 全产品回归（U1–U21 + R2/R2-U/R3 验收矩阵）。
- **验收摘要**：R2（未读/通知/托盘/附件/头像编辑/搜索/重试 + U1–U21 回归 + `just check`）；R2-U（三平台 updater 资产 + release-check 新规则 + Settings 状态机 + 本机演练 + mac 降级 + 发布演练）；R3（真实模型手测记录 + 隐藏 smoke 入 just + e2e 扩展）。详见 §8；relay/iOS 不在本轮验收。
- **ADR**：本轮生效 [`0026-auto-update.md`](../decisions/0026-auto-update.md)、[`0028-avatar-edit-desktop-prefs.md`](../decisions/0028-avatar-edit-desktop-prefs.md)；[`0027-relay-ios.md`](../decisions/0027-relay-ios.md) 状态改为**暂缓（不在本轮）**（仅留记录，无实现方案）。

## 1. 目标与范围

把 odela 做成完整可发布的新产品：桌面端体验补齐到日常可用 + 应用内自动更新可用 + 验收固化。（odela-relay 与 iOS 原生 App 已按用户最新决定移出本轮，列入 §10 后续未排期。）

**本轮纳入（不再推迟）**

1. **R2 桌面体验补齐（原 M2）**：未读/已读 + 桌面系统通知、托盘与窗口行为、全局快捷键、附件（实装 `+`）、头像选择 + Bot 编辑、全局搜索（Bot + 消息）、错误/重试与细节打磨。
2. **R2-U 应用内自动更新**：electron-updater 对接 `suj1e/odela-releases`；release 产物与流程调整；设置页检查更新/下载/重启安装；平台差异与签名限制处理。**推翻** M1 的「0.1.74 不做应用内自动更新」决定（新 ADR 替代，见 §6.2）。
3. **R3 验收固化**：M1 手测缺口（真实模型自主调用 odela MCP/skill、真实 desktop↔真实 daemon 隐藏 smoke）纳入可重复验收与文档。

**边界不变（仍然不做）**：不实现 agent 循环/模型推理/工具运行时；不解析 herdr-core/终端输出；不存第二份 agent 会话；不做独立审批状态机；不做云端托管 Bot、多用户/团队；不做 UI mods；不保留旧 0.1.73 运行时/数据迁移。

**本轮不做（移出范围，后续未排期）**：odela-relay 与 iOS App。`apps/relay`、`apps/mobile` 保持 README 占位，不建工程、不写 Swift/relay Go 代码、不改 relay 契约/`remote.*` RPC；详情见 §10（ADR-0027 标为暂缓）。

**范围副作用（按 `scope.md` 规则先写 ADR）**：新的持久化数据（未读游标、附件文件、头像字段）、新的分发/更新通道（自动更新 feed）→ 实施前落 ADR（0026/0028）并更新 `scope.md`/`tech-design.md`/`contracts/`（§6）。

## 2. 里程碑与交付波次

| 里程碑 | 内容 | 出口（Exit） |
| --- | --- | --- |
| **R2** | M2 体验补齐（未读/通知/托盘/附件/头像/编辑/搜索/细节） | 功能验收 §8 R2 全绿；`just check`、隐藏 smoke、e2e 全绿；新增 RPC/存储契约与文档同步 |
| **R2-U** | 自动更新（与 R2 并行） | 打包产物含 `latest*.yml`+blockmap（mac 含 zip）；`release-check` 新规则绿；本机/CI 更新链路演练通过；Settings 更新状态机验收 |
| **R3** | 验收固化（与 R2 并行启动，出口在 R2/R2-U 之后） | 真实模型自主调 MCP/skill 手测记录；真实 desktop↔daemon 隐藏 smoke 纳入 `just`；`local-acceptance.md` 更新 |

**建议顺序**：Wave 0 契约/ADR（0026/0028）→ Wave 1 并行（core 数据与 RPC / desktop 通知托盘与未读 / desktop 附件与头像编辑与搜索 / 自动更新基建+updater UI / R3 验收脚本）→ Wave 2 联调收口（R2 + R2-U 交付）→ Wave 3 全产品回归与发布（U1–U21 + R2/R2-U/R3 验收）。relay/iOS 不在本轮（§10）。

## 3. 功能规格

> 每项给：行为（产品/UX）、契约变更（JSON-RPC/事件/schema）、存储、入口、验收。命名与字段最终以 architect 技术方案 + `contracts/` 为准；标记「Q」的见 §7。

### 3.1 未读与已读

- **行为**：
  - 每个 Bot 有未读计数 = 用户尚未查看的 Bot 消息（`role=bot`，含 `kind=question`）数量；用户自己的消息与 `role=system` 不计未读。
  - 已读游标存 `bots/<id>/read.json`（`{last_read_message_id, updated_at}`）；`Bot.last_read_message_id` 指向该 Bot 时间线最后一条已读消息。桌面处于前台、窗口聚焦且正在查看该 Bot 时，新到消息与打开历史即标读；点击 Bot 进入会话、列表选中即标读；发出消息不自动标读旧 Bot 消息（保持真实）。
  - 左栏 Bot 行显示未读数（`Badge` 数字，>99 显示 `99+`；未读且未选中可用小点/数字，颜色走语义 token）；选中行不显示数字（已读）。
  - 拖拽/滚动历史查看时，进入会话即视为已读（M1 会话不做"已读到底部才标读"的复杂语义，保证一致可预期）。
- **契约**：
  - `Bot` 增 `unread_count: number`、`last_read_message_id: string|null`（`bots.list`/`bots.get`/`bot.created`/`bot.updated` 返回）。
  - 新增 `messages.markRead {botId, upToMessageId?}`（省略 = 该 Bot 最新一条；`upToMessageId` 必须存在否则 `-32002`；只前进不后退、幂等）→ `{botId, last_read_message_id, unread_count}`。
  - 新增事件 `bot.unread {botId, unreadCount, lastReadMessageId}`（新 bot 消息导致未读变化/标读后都推；不另设 `bot.read`；`message.created` 在前、`bot.unread` 在后）。
  - CLI：`odela bots ls` 输出含未读数；`odela read <bot>`（可选）调 markRead；MCP 不暴露（Bot 无未读概念）。
- **存储**：`bots/<id>/read.json`（`{last_read_message_id, updated_at}`，新文件，不写 `meta.json`；daemon 单写者原子写；旧 Bot 初始化游标=最后一条消息）。默认新 Bot 无未读。
- **验收**：
  1. 桌面选中 odela 后，sender 经 MCP 发 3 条（含 1 条 question）→ 左栏不出现未读（正在查看）；切到 nimbus，odela 再来 2 条 → odela 行显示 `2`；打开 odela 后清零。
  2. 重启桌面后未读数保持（来自 daemon）。
  3. CLI 读未读与桌面一致；`messages.markRead` 幂等。
  4. 未读不把用户消息/system 消息计入（含 `hc send` 失败提示）。

### 3.2 桌面系统通知

- **行为**：
  - 触发：daemon 推送新 Bot 消息（`role=bot`，含 question）且桌面窗口未聚焦（或窗口隐藏到托盘/最小化）且通知开关开启 → 系统通知（Electron `Notification`）。应用在前台但用户在看别的 Bot：仅未读计数（可选合并通知，默认不弹）。
  - 内容：标题 `{Bot 名}`；正文为消息文本摘要（单行截断 ~120 字；question 以「需要你拍板：」前缀）；同一 Bot 在短时间（如 5 秒窗口）内多条合并为一条「{Bot 名}：N 条新消息」；不同 Bot 独立。
  - 点击通知：显示并聚焦主窗口、选中该 Bot、标读该 Bot 当前未读。
  - 开关：Settings「通用」增「桌面通知」开关（默认开）；系统权限被拒时设置内提示「系统已禁止通知，请在系统设置中允许」并给「打开系统通知设置」按钮（平台能力允许时）；不伪造发送成功。
  - 平台：Windows（AppUserModelID/toast）、macOS、Linux 走 Electron `Notification.isSupported()`，不支持时静默降级并在设置里显示不可用说明。
  - 不通知：用户自己发出的消息、`role=system` 的失败提示（失败提示由未读+会话内显示；可选：在窗口未聚焦时对 system 失败也弹一条「发送失败」通知——建议做，Q-notify）。
- **契约/存储**（按 leader 决策 #7：边界由 architect 定，本计划建议并默认如下）：通知开关、自动检查更新开关、关窗行为、快捷键等**桌面本地偏好**存 desktop main 的 `userData/preferences.json`（字段 `closeToTray`/`notificationsEnabled`/`globalShortcutEnabled`/`autoCheckUpdates`；单机单用户，不扩 daemon `config.json`）；daemon `config.json` 只保留 `default_agent`。**本轮不含 `launchAtLogin`/开机自启**。
- **入口**：desktop main（`Notification`、窗口聚焦判定）+ preload 窄事件；renderer 只做设置开关与权限提示。
- **验收**：
  1. 桌面失焦，sender 发消息 → 系统通知出现；点击后窗口聚焦并选中 Bot、未读清零。
  2. 5 秒内同 Bot 3 条 → 合并 1 条（或按 architect 定的合并窗口）。
  3. 关闭通知开关 → 不再弹通知，未读仍计；开关状态重启保留。
  4. 系统通知不可用/被拒 → 设置显示状态与引导，不崩溃、不假成功。

### 3.3 托盘 / 窗口行为 / 全局快捷键 / 单实例（开机自启本轮不做）

- **行为**：
  - **托盘（Tray）**：常驻托盘图标（复用现有 icon 资源；Windows `.ico`、mac 模板图标或现有 icon、Linux png）。点击托盘切换窗口显示/隐藏；右键菜单：`打开 odela`、`未读：{N}`（或按 Bot 列出前几项，>5 个折叠）、`设置…`、`检查更新…`、`退出 odela`。
  - **关闭窗口行为（已定 #1）**：点关闭按钮**默认最小化到托盘**（桌面继续收通知）；Settings 提供「关闭窗口时退出 odela」开关（**默认关**）；托盘菜单与选择退出才退出 desktop。macOS 标题栏关闭隐藏窗口不退出应用，Dock 点击恢复，`Cmd+Q` 退出。Linux 无托盘环境（`Tray` 不可用/创建失败）降级：保留正常关窗退出行为并提示，设置里隐藏托盘相关项。
  - **全局快捷键**：默认 `CommandOrControl+Shift+O` 显示/聚焦窗口（再次按下可最小化/隐藏，architect/UX 定）；Settings 展示当前快捷键与「点击修改」？M2 简化：固定默认 + 设置可关闭；自定义录制留后续（architect 定）。注册失败（被占用）时设置里提示并允许关闭。
  - **单实例**：`app.requestSingleInstanceLock()`，二次启动聚焦已有窗口；主窗口隐藏时恢复显示。
  - **开机自启（本轮不做，列后续）**：不加入 `preferences.json`、不放 Settings 开关；后续里程碑再评估（Win/mac `app.setLoginItemSettings` / Linux `.desktop`；daemon 仍由桌面/CLI 按需拉起）。
  - **菜单**：macOS 应用菜单（关于/设置/隐藏/退出/编辑常用项）；Windows/Linux `autoHideMenuBar` 保持。
- **契约/存储**：desktop 本地偏好 `userData/preferences.json`（`version: 1`, `closeToTray: true`, `notificationsEnabled: true`, `globalShortcutEnabled: true`, `autoCheckUpdates: true`；无 `quitOnClose` 冗余字段、无 `launchAtLogin`）；不加 daemon 契约。托盘未读来自 main 持有的 daemon 事件/未读状态（与 renderer 同一数据源，daemon 未读为准）。
- **入口**：desktop main（Tray、globalShortcut、singleInstanceLock、setLoginItemSettings）+ Settings 通用分区 UI。
- **验收**：
  1. 默认关闭主窗口最小化到托盘后 daemon/Bot 仍运行、通知仍弹；托盘「打开 odela」恢复窗口；打开「关闭窗口时退出 odela」开关后关窗退出 desktop（默认关）；Linux 无托盘降级正常退出。
  2. 托盘退出 → desktop 退出，daemon 保持（Bot 仍跑，重开桌面历史在）。
  3. 全局快捷键显示/隐藏窗口；冲突时设置提示、可关闭。
  4. 第二实例启动聚焦已有窗口；macOS Dock 行为正常；Linux 无托盘环境降级不崩溃。

### 3.4 附件（Composer `+` 实装）

- **行为（已定 #6）**：
  - 上限：单文件 **≤20MiB**、单消息 **≤10 个**；不做流式/断点续传（超限明确提示）。存储由 daemon 统一管理；CLI/MCP 收本机**路径**，由 daemon 校验后复制归档（类型白名单、安全文件名、路径越界校验）。
  - 用户侧（desktop）：Composer `+` 打开系统文件选择（多选；白名单：png/jpeg/gif/webp、pdf、text/plain、text/markdown、application/json、text/csv；内容嗅探为准）。选择后 main 调 `attachments.import {botId, path}` 复制归档，Composer 上方显示 `AttachmentGroup` chips（文件名/大小/图标/移除；导入中/失败可重试/移除）；发送时把附件 **id** 随 `messages.sendToBot` 提交；支持纯附件无文本发送（`text` 可为空仅当 `attachments` 非空）。超限/非法类型/失败有明确中文提示与恢复路径（错误码 `-32010`..`-32015` 映射）。
  - 展示：消息气泡（user/bot/question）内渲染附件：图片 → 缩略图（点击预览 Dialog/大图）；文件 → 文件卡（`Attachment`：名称、大小、类型图标、打开/显示在文件夹按钮；main 经 `odela-attachment://` 自定义协议（禁任意路径/外网 URL）或分块 `attachments.read` 取字节/写临时副本后 `shell.openPath`/`shell.showItemInFolder`）；历史消息重开仍可查看；附件不可用（已被清理/缺失）显示「附件不可用」不崩。
  - Bot 侧：`send_to_user`/`ask_user` 可带附件（本机绝对路径列表，daemon `attachments.import` 复制存档；`ask_user` 的 `text` 仍必填）；question 也可带附件（如截图）。
  - 用户→Bot：daemon 写入时间线（`role=user` + `attachments` 元数据）；`terminal.send`（`hc send`）文本在原 `text` 后逐行追加 `[附件] {name} → {ODELA_HOME}/bots/<botId>/attachments/<attachmentId>/blob`（时间线 `text` 存原文，可为空）；Bot 通过该路径读取附件；CLI `odela send <bot> [text] --attach <path>` 走 import → sendToBot。
  - 附件随 Bot 删除一并删除；不解析/不执行附件内容（服务端校验：绝对路径、`os.Lstat` 普通文件、拒符号链接、大小 1..20MiB、sha256、内容嗅探白名单、basename 清洗；不记录来源路径）；未引用附件可由 `attachments.discard` 删除，Init 清理超过 24h 未引用附件。
- **契约**：
  - `Attachment = {id, name, mime, size, sha256, kind: "image"|"file"}`（`id` 形如 `a_<12 hex>`；不含主机路径/来源路径）。
  - `Message` 增 `attachments?: Attachment[]`（1..10、唯一）；`text` 允许空串仅当 `attachments` 非空（`kind=question` 的 `askUser` 仍要求非空；旧消息兼容）。
  - 新 RPC：`attachments.import {botId, path}`（本机 socket only）→ `{attachment}`；`attachments.read {botId, attachmentId, offset?, limit?}`（分块 base64，默认 512KiB、max 1MiB）→ `{data, offset, size, eof, mime}`；`attachments.discard {botId, attachmentId}`（仅未被引用，否则 `-32014`）→ `{discarded:true}`。
  - `messages.sendToBot/sendToUser/askUser/answer` 增可选 `attachments?: string[]`（附件 id，1..10、无重复；`text` 允许空仅当有附件，`askUser` 除外）；`messages.answer` 回答也可带附件。
  - 新错误码：`-32010 attachment_not_found`、`-32011 unsupported_attachment_type`、`-32012 attachment_too_large`、`-32013 too_many_attachments`、`-32014 attachment_in_use`、`-32015 attachment_invalid`（详见 delta §2.3）。
  - `get_messages`/wire 只返回附件元数据（不含主机路径/blob 路径）；审计/投递文本由 daemon 生成；CLI `--attach`、MCP `send_to_user`/`ask_user` 增 `attachments?: string[]`（本机路径）。
- **存储**：
  ```txt
  ~/.odela/bots/<botId>/
    messages.jsonl                      # 消息行含 attachments 元数据（不内嵌二进制）
    attachments/
      <attachment-id>/
        meta.json                       # Attachment 元数据 + created_at（无来源路径）
        blob                            # 归档文件字节
  ```
- **UI/UX 细节**：Composer 附件按钮不再 toast「M2」；导入中禁用发送并显示 Spinner；移除/重试；消息内用受保护 shadcn `Attachment`/`AttachmentGroup`（已装）；图片预览用 Dialog；附件 `aria-label`/焦点走查；不以假数据占位。
- **验收**：
  1. 选图 + 文本发送 → 导入附件 id、时间线 user 消息带缩略图、`attachments/<id>/{meta.json,blob}` 与 JSONL 元数据落盘；重启后仍可见。
  2. 纯附件无文本发送正常；Bot 侧（fake/真实）经 `terminal.send` 文本拿到 `[附件] name → blob 路径` 可读；`get_messages`/wire 无主机路径。
  3. Bot 经 `send_to_user`/`ask_user` 带附件 → 桌面渲染图片/文件卡、可打开/显示在文件夹；question 附件正常；`ask_user` 空文本仍拒绝。
  4. 超 20MiB/超 10 个/非白名单类型（如 svg/html/exe）/符号链接/空文件/重复 id/取消选择/导入失败 → 对应 `-3201x` 中文文案 + 可恢复，无假成功。
  5. 删除 Bot → 附件目录一并删除；`attachments.discard` 仅能删未引用附件（`-32014`）；24h GC 生效。
  6. 安全：`name` 含路径分隔符/`..`/控制字符被清洗；`attachments.read` 校验所属 Bot 与 id 格式；`odela-attachment://` 不接受任意路径；不执行任何附件。
### 3.5 头像选择 + Bot 编辑 + 新建体验

- **行为**：
  - 头像模型：颜色（契约 8 色板）+ 图案（`avatar: string`，枚举 `blob-0`..`blob-4`；不采用 `avatar_shape`/对象）。缺省按 `FNV-1a(id)` 派生（固定测试向量，如 `odela`）；`BlobAvatar` 按 `color + avatar` 渲染；渲染层统一，不再由名字/颜色自选形状。
  - 新建 Bot 弹窗：在现有 suggest（名字/颜色/workspace）基础上增加图案预览与选择（**5 个 blob 图案** `blob-0`..`blob-4` 可选，「换一个」同时重掷名字/颜色/图案）；名字/颜色/图案可改；目录预览仍按 D1/D2；提交创建后选中。**已定 #2：本轮只做颜色 + 5 图案，不做自定义图片上传**（列后续）。
  - 编辑 Bot：左栏行/会话头提供「编辑」入口（`SidebarMenuAction` 或右键菜单/头部按钮），弹窗可改名字/颜色/图案（workspace 与 agent 只读展示）。**已定 #3：改名仅改显示名 `meta.name`**，`id`/`workspace` 目录/`hc` 终端名不变，弹窗明示「目录保持不变：{workspace}」；名字仍按合法规则并保持唯一（冲突返回 `-32602 invalid_params`，编辑不自动后缀）；Bot 引用解析保持 id 优先、name 兜底。
  - 新建体验细节：建议加载期间禁用名字/提交（已做）、创建成功 toast + 选中、失败错误定位到字段；编辑成功 toast；新增「复制 Bot 配置新建」？不做（范围外）。
  - 头像自定义图片上传：**不做**（已定 #2），列为后续（需图片裁剪/存储/契约字段）。
- **契约**：
  - `Bot` 增必填输出字段 `avatar: string`（枚举 `blob-0`..`blob-4`；旧数据 `meta.json` 无 `avatar` 时由 daemon 按 `FNV-1a(id)` 派生）。
  - `bots.suggest {color?}` 增返回 `avatar`；`bots.create {name?, color?, avatar?}`；新增 `bots.update {id, name?, color?, avatar?}`（至少一个可改字段）→ `{bot}` + 事件 `bot.updated {bot}`（订阅方按幂等刷新列表/头部/通知）。
  - 校验：`avatar` 必须是枚举 `blob-0`..`blob-4`（非法 `-32602`）；`name` 规则同 create（非法 `-32003`）；改名冲突（与其他 Bot 同名）返回 `-32602`（已定 #3；与 create 自动后缀不同，编辑不吞并重名）；`color` 非 `#rrggbb` 小写 `-32004`。
  - CLI：`odela bots edit <bot> --name/--color/--avatar`（可选）；MCP 不暴露（Bot 不需要管理自身）。
- **存储**：`meta.json` 增可选 `avatar`（枚举；缺省读时派生；旧数据合法，不强制回写）。
- **入口**：contracts、core（suggest/create/update）、CLI（可选）、desktop（新建弹窗、编辑弹窗、BlobAvatar、列表/头部/QuestionCard 头像）。
- **验收**：
  1. 新建弹窗可选 5 图案/8 色，换一个变化，创建后列表/头部/消息流头像一致；重启后一致。
  2. 编辑改名/色/图案生效并实时刷新列表、头部、通知标题；workspace 路径不变且弹窗有说明。
  3. 编辑重名/非法名/非法 avatar → 字段级错误（重名 `-32602`），原值保留；`id/workspace/hc 终端` 不变有提示；`bot.updated` 事件刷新。
  4. 旧数据（无 avatar 字段）读取正常，派生头像按 `FNV-1a(id)` 稳定（含 `odela` 固定向量）。

### 3.6 全局搜索（Bot + 消息）

- **行为**：
  - 左侧搜索框升级：输入查询（≥1 字符，防抖 ~200ms）→ 结果分区显示「Bots」与「消息」（按 Bot 分组或按时间倒序，显示 Bot 名 + 角色 + 时间 + 匹配片段高亮/截断）；Esc/清除清空回到 Bot 列表；上下键 + Enter 键盘可选结果（参考 shadcn `Command` 模式或列表 roving focus）。
  - 点击消息结果：选中该 Bot、加载/定位到该消息（`MessageScroller` 滚动到 `messageId` 并短暂高亮 ~1.5s）、关闭搜索面板/清空；点击 Bot 结果选中该 Bot。
  - 匹配规则：大小写不敏感字面子串（不解释正则/通配符）；范围 = Bot 名 + 消息 `text`（所有 role；不搜附件名）；`limit` 默认 50、1..100（messages），bots 最多 20，并提示「仅显示前 N 条」。
  - 可选：`Cmd/Ctrl+K` 打开命令面板式全局搜索（与侧栏搜索共用结果组件）；如时间紧可只做侧栏搜索升级（仍满足"消息/Bot 搜索"）。
  - 空态：「没有找到匹配的 Bot 或消息」+「清除搜索」；加载错误可重试。
- **契约**：
  - 新增 `search.query {query, botId?, limit?}` → `{bots: Bot[], messages: SearchHit[]}`（`SearchHit = {botId, message: Message, snippet: string}`）；`query` trim 后 1..200 字符（空/超长 `-32602`），`botId` 可选限定范围；messages 按 `ts` 降序；`snippet` 匹配附近 ≤120 字符折叠空白。
  - 新增 `messages.context {botId, messageId, limit?}` → `{messages}`（包含目标消息的连续窗口，默认 100、1..200）：桌面点击历史命中先拉窗口再 `MessageScroller.scrollToMessage(messageId)` 定位高亮。
  - CLI：`odela search <query>`（可选）；MCP 不暴露。
- **存储**：只读扫描 `meta.json` + `messages.jsonl`；不建索引文件、不引 SQLite（损坏行跳过）。
- **入口**：core service、desktop renderer 搜索 UI、CLI 可选。
- **验收**：
  1. 搜 Bot 名命中；搜消息正文命中并显示片段与 Bot 名；大小写不敏感；无结果空态。
  2. 点击消息结果 → 选中 Bot、时间线滚动定位到该消息并高亮；历史消息（非首屏）也能定位。
  3. 输入防抖无闪烁；清除恢复列表；搜索不改变未读规则（定位消息不标读其它 Bot；选中该 Bot 标读）。
  4. 与现有侧栏 Bot 过滤兼容/替换，旧过滤不重复出现两套逻辑。

### 3.7 错误/重试与交互细节

- 发送/回答/新建/删除/编辑：失败保留输入、字段级错误、可重试；断线期间禁用写操作与提示；重连后重新拉取并保留草稿（已具备）+ 滚动位置合理。
- 附件：失败 chip 可重试/移除；过期/不存在附件的消息渲染为「附件不可用」而不崩。
- 更新：失败可重试、离线不弹错；状态机文案统一（§3.8）。
- 通知/托盘/快捷键：系统权限/注册失败有提示与恢复路径。
- 统一错误码中文映射表扩展（更新/附件/搜索/编辑新增错误码）；`describeBridgeError` 覆盖。
- 键盘/焦点/ARIA 每次新增弹层/列表/附件卡走查（U16/U17 回归）。

### 3.8 应用内自动更新（electron-updater）

- **目标**：桌面自动检查/下载更新并在合适时机重启安装；更新源为 `suj1e/odela-releases` 公开 Release；不引入自研更新框架，使用 electron-updater（electron-builder 官方配套，成熟方案）；新版本从 **v0.1.75** 起（v0.1.74 冻结不发布/不移动）。
- **架构**：
  - main 进程持有 `autoUpdater`（`electron-updater`，放 `dependencies`）；`electron-builder.yml` 配 `publish: {provider: github, owner: suj1e, repo: odela-releases, releaseType: release}`（旧产品同仓库已验证；公开仓库无需 token，注意匿名 GitHub API 限流 60 次/小时）。`apps/desktop` 新增 `updater/` 模块与窄 IPC（`updater:get-state`/`check`/`download`/`install`/`open-download-page` + `updater:state` 事件）；renderer 不 import electron-updater。
  - main 暴露窄 IPC/IPC 事件给 renderer：`updates.state`（`{status, version?, releaseDate?, releaseNotes?, progress?, error?}`）与 `updates.onEvent`；动作 `updates.check()`, `updates.download()`, `updates.install()`（退出并安装）；renderer 不直接 import updater/Node。
  - 状态机：`idle | checking | not-available | available | downloading | downloaded | error | manual-required`（以及 `disabled`）。`manual-required` 用于当前平台/签名无法自动安装（如 macOS ad-hoc），提供「前往下载页」打开 Release URL。
  - 启动流程（**已定 #5**）：窗口显示后延迟几秒自动检查（不阻塞首屏）；发现更新后**静默下载**（不打断输入/滚动），下载完成提示「重启安装」，**不强制重启**；Settings 有「自动检查更新」开关（默认开）+ 手动检查 + 进度/错误/重试；`autoInstallOnAppQuit` 可开（退出时安装，需在确认文案说明）。
  - 下载进度节流推给 renderer（200–300ms）；失败保留可重试；离线/超时进入 error 文案。
  - 不显示假进度/假版本；全部来自 autoUpdater 事件。
- **桌面 UI（Settings → 更新分区）**：
  - 当前版本 `v{appVersion}`；自动检查更新开关（默认开）。
  - 状态与动作按钮：`检查更新`（idle/not-available/error 可点，checking 禁用+Spinner）；`发现新版本 vX.Y.Z` + 更新说明摘要 +（下载中）进度条 `Progress`；`已下载，重启安装`（主按钮，点击确认后 `quitAndInstall`）；`重试`；`前往下载页`（manual-required/无法自动更新时）。文案中文，禁用态明确。
  - 非侵入提示：发现/下载完成时用 `toast`/设置入口小徽标（不打断输入/滚动）；托盘菜单显示「重启以更新到 vX.Y.Z」当 downloaded。
- **构建与发布流程改造**：
  - `apps/desktop` 增依赖 `electron-updater`（`dependencies`；理由：官方 electron-builder 更新客户端；PR 写依赖说明）；`files` 允许其生产 `node_modules` 闭包同时继续排除源码/测试/prototype/`out/smoke/**`；`electron-builder.yml` 配 `publish: github suj1e/odela-releases`；**NSIS `differentialPackage: true`**（生成 `.blockmap`）；**mac 目标增 `zip`**（electron-updater/Squirrel.Mac 需要 zip 元数据；dmg 仍给人工下载）；Linux AppImage 生成 `latest-linux.yml`；`publish` 阶段不自动上传（package.mjs 仍 `--publish never`），由 release.yml 收集 `latest*.yml`、`.blockmap`、mac zip 与安装包一并上传到 `suj1e/odela-releases` Release。
  - `scripts/package.mjs`：构建后保留生成的最新元数据到 `build/desktop/`（`latest*.yml`/`*.blockmap`/mac `.zip`）并纳入校验/上传清单；`scripts/release-check.mjs`：**删除**「禁止 electron-updater/latest*.yml/blockmap/publish/app-update.yml」断言，改为**要求**：`electron-updater` 在 `dependencies`、`publish` 为 github 指向 `suj1e/odela-releases`、NSIS `differentialPackage:true` 且产出 `.blockmap`+`latest.yml`、mac `dmg+zip`+`latest-mac.yml`、Linux AppImage+`latest-linux.yml`、`latest*.yml` 版本==package version 且引用资产存在/非空、asar 内 `app-update.yml` 指向正确、asar 允许生产 `node_modules` 闭包（仍排除源码/测试/prototype）；安装包非空校验保留。
  - `.github/workflows/release.yml`（由 release worker 改，本计划只定要求）：`package` 矩阵上传 `latest*.yml`+`blockmap`+mac `zip`（artifact 上传清单扩展）；`publish` 汇总时校验每个平台的 updater 元数据齐全并上传到 Release；Release notes 增「自动更新」说明（含从 0.1.74 需手动安装一次首个带 updater 版本 v0.1.75、未签名/公证限制提示）；`--latest` 保持。
  - `docs/release.md`：删除「0.1.74 不做自动更新」决定段，改为自动更新章节（feed 地址/provider=github、资产清单、平台矩阵、签名限制、回滚：发新 patch，不重用版本）。`docs/tech-design.md`/`docs/decisions/0026-auto-update.md` 已定稿。
  - 旧决定变更：M1 文档/requirements 中「0.1.74 无应用内自动更新」为历史事实保留在 M1 文档；完整产品以本计划 + ADR-0026 为准（v0.1.75 起）。
- **平台差异与签名**：
  - **Windows（NSIS）**：未签名可自动更新（SmartScreen 仍可能提示安装包）；`.blockmap` 生成/上传但运行期 `disableDifferentialDownload=true`（默认完整包下载）；安装退出重启。
  - **macOS（ad-hoc 签名、未公证）**：Squirrel.Mac/electron-updater 对签名与打包有要求；ad-hoc 下 `quitAndInstall` 可能失败或无权限替换 → 捕获后进入 `manual-required`，提示「无法自动安装更新，请前往下载页」（打开 `https://github.com/suj1e/odela-releases/releases/latest`）——**已定 #5**；正式自动更新需 Developer ID 签名+公证（后续引入签名密钥，届时更新本计划/release.md）。
  - **Linux（AppImage）**：electron-updater 支持 AppImage 更新（需可写路径/权限；只读路径或 sandbox 失败 → 提示前往下载页）；`latest-linux.yml`。
  - 版本源仍是 `apps/desktop/package.json`；`latest*.yml` 中版本与此一致（release-check 校验）。
- **验收**：
  1. `just package -- --platform windows/amd64`（及 linux/mac）后 `build/desktop` 出现 `latest.yml`/`latest-linux.yml`/`latest-mac.yml`、`.blockmap`、mac `zip` 与 `app-update.yml`；`release-check` 新规则通过；CI `release.yml` 上传并发布到 odela-releases；运行期 `disableDifferentialDownload=true`（差分默认禁用）。
  2. 本机演练（可注入 feed 测试）：模拟发现新版本 → 下载进度 → 已下载 → 重启安装（或 manual-required 提示+下载页）；Settings 各状态文案与按钮正确；失败重试生效；无假状态。
  3. 关闭自动检查开关后启动不自动检查，手动检查仍可用。
  4. 断网/feed 404/校验失败：error 文案 + 重试，不影响正常聊天/daemon。
  5. 从 0.1.74 手动安装首个含 updater 版本（v0.1.75 起）后，后续版本自动更新链路成功（发布后验证）。

### 3.9 M1 手测与验收固化（R3）

- **真实模型自主调 MCP/skill 手测**：用真实 `hc` + 真实 pi + 已配置 odela skill/MCP：启动 odela → 桌面/CLI 发消息 → leader 自主派 worker/sender 经 odela MCP `send_to_user`/`ask_user` 回复 → 回答回流；记录可复现步骤到 `docs/runbooks/local-acceptance.md`（含失败排查与日志）。
- **真实 desktop ↔ 真实 daemon 隐藏 smoke**：把首轮验收用的隐藏探针能力固化进仓库 `just`（`smoke-desktop` 现有隐藏脚本已通过；扩展：真实 daemon/fake hc 的桌面 e2e、窄窗 860×600、reduced-motion、Tab 焦点自检扩展、重连/通知/附件/未读/搜索/编辑/更新状态机）；纳入 `just check` 或 `just e2e-m1`/CI 夜间；保证测试不弹可见窗口（`--hidden` + `windowsHide` + 测后进程清理）。
- **e2e 扩展**：`just e2e-m1` 增加 M2 能力（未读/搜索/附件/编辑/更新元数据），保持隔离临时目录与真实 hc/pi。

## 4. 契约与存储变更总表

| 变更 | 契约文件（contracts/） | 存储（~/.odela） | 主要消费方 | Owner（建议） |
| --- | --- | --- | --- | --- |
| 未读/已读 | `Bot.unread_count`+`last_read_message_id`、`messages.markRead`、事件 `bot.unread{botId,unreadCount,lastReadMessageId}`、schemas（含 `read.schema.json`） | `bots/<id>/read.json` | core / desktop / cli | core + contracts |
| 通知/桌面偏好 | 无 daemon 契约（desktop main 本地 `preferences.json` + IPC） | `userData/preferences.json`（`closeToTray`/`notificationsEnabled`/`globalShortcutEnabled`/`autoCheckUpdates`；无 `launchAtLogin`） | desktop | desktop main |
| 附件 | `Attachment{id,name,mime,size,sha256,kind}`、`Message.attachments`、`sendToBot/sendToUser/askUser/answer` 增 `attachments?: string[]`（附件 id）、`attachments.import/read/discard`、错误 `-32010`..`-32015`、schemas/examples | `bots/<id>/attachments/<id>/{meta.json,blob}`；`messages.jsonl` 带元数据 | core / cli / desktop | core + cli + desktop |
| 头像/编辑 | `Bot.avatar: string`（`blob-0`..`blob-4`）、`bots.suggest/create/update`、事件 `bot.updated` | `meta.json` 增可选 `avatar` | core / desktop / cli | core + desktop |
| 搜索 | `search.query`（`SearchHit={botId,message,snippet}`）+ `messages.context`、schema/example | 仅读扫描 JSONL/meta（无索引/SQLite） | core / desktop / cli | core + desktop |
| 自动更新 | 无 daemon 契约；desktop 内部 `updater:*` IPC/`UpdaterState`；发布侧 `publish: github suj1e/odela-releases`、`latest*.yml`/`.blockmap`/mac zip、`app-update.yml` | 无新用户数据（electron-updater 缓存于 userData；日志 `userData/logs/updater.log`） | desktop main/renderer + release 脚本 | desktop + release |

规则：`contracts/` 为单一事实源；Go 与 desktop `shared` 手工对齐 + 对齐测试；改契约同 PR 改 `docs/` 与 `examples/`；`check-contracts` 必须绿。relay/iOS 契约不在本轮（§10）。

## 5. 任务拆解与并行分工（建议）

**Wave 0（先决）**：契约/ADR 定稿——ADR-0026/0028 + [`odela-m2-contract-delta.md`](odela-m2-contract-delta.md)（architect 已落）；0027 relay/iOS 标暂缓；先落 `contracts/` 全部变更（未读/附件/头像/搜索/错误码/schema/examples）+ `check-contracts` 再开实现 PR（或同 PR 契约+对齐测试）。Owner：architect + core + release 评审。

**Wave 1（并行 tracks，可立即开工）**

| Track | 范围 | 主要文件/应用 | 依赖 |
| --- | --- | --- | --- |
| T-A contracts + core 数据面 | `contracts/` 全部变更（openrpc/schemas/examples/docs）；core：read.json/未读计数/markRead/bot.unread、attachments.import/read/discard + 消息附件、avatar/派生/bots.update/bot.updated、search.query/messages.context、错误 `-32010`..`-32015`；CLI 命令（`bots edit/new/read/search`、`send --attach`）与 MCP（`send_to_user`/`ask_user` 附件、`create_bot.avatar`）；对齐测试 | `contracts/`、`apps/core`、`apps/cli` | Wave0 契约 |
| T-B desktop（通知/托盘/未读/快捷键/偏好） | `preferences.json`（main 单写者 + IPC）、未读 Badge + 自动 markRead、系统通知（main）、Tray、关闭到托盘、快捷键、单实例、设置开关、权限/降级；`uiReportState`/`navigate`/`openSettings` IPC | `apps/desktop/src/main`、`src/preload`、`src/shared`、renderer features/settings | T-A 未读契约（可并行 main 侧） |
| T-C desktop（附件/头像/编辑/搜索） | 附件选文件（dialog）/import chips/`odela-attachment://` 预览/Attachment 展示/打开/显示在文件夹/错误重试；头像 `blob-0..4` 选择、新建/编辑弹窗；搜索面板（`search.query`）+ `messages.context` 定位高亮 | renderer features（chat/bots/settings）、main 附件协议与 IPC、受保护组件（如有新增走 shadcn CLI + lock） | T-A 附件/头像/搜索契约 |
| T-D 自动更新基建 + 发布 | electron-updater 依赖、electron-builder publish/NSIS blockmap/mac zip、package/release-check/scripts、release.yml、release.md、ADR | `apps/desktop/package.json`、`electron-builder.yml`、`scripts/`、`.github/workflows/`、`docs/release.md` | Wave0 ADR |
| T-E desktop updater main + Settings UI | `updater/` 模块（状态机：disabled/idle/checking/not-available/available/downloading/downloaded/manual-required/error；启动延迟 ~5s 自动检查、间隔 6h、`autoDownload=false` 由 service 触发静默下载、`disableDifferentialDownload=true`、`installDirectory`、mac `codesign -dv` 判 Developer ID 否则 manual-required、`quitAndInstall` 前 isQuitting）+ IPC/preload + Settings 更新分区 + 托盘提示 + 测试 | `apps/desktop/src/main`、`src/shared/updater.ts`、renderer settings、tests | T-D（可先按接口并行） |
| T-F R3 验收固化 | 隐藏 smoke 扩展（未读/通知/托盘/附件/头像编辑/搜索/更新状态/偏好，窄窗/焦点/重连回归）、`just`/e2e 接入、local-acceptance 手测脚本与文档 | `scripts/`、`apps/desktop/scripts/smoke*.mjs`、`docs/runbooks/`、`justfile` | 与各 track 联调 |

**Wave 2**：联调 + 文档/release 更新 + 隐藏 smoke/全量 `just check` + R2/R2-U 验收 → 打包发布（含 updater 资产验证）。
**Wave 3**：全产品回归（U1–U21 + R2/R2-U/R3 验收矩阵）+ 发布前走查。（relay/iOS 不在本轮，见 §10。）

## 6. 依赖、顺序与门禁

1. **先契约/ADR 后实现**：Wave 0 的契约与 ADR 合入（或同 PR）后再开对应实现；`contracts/` 改动必须过 `check-contracts`。
2. **每次提交门禁**：`just check`（docs/layout/contracts/components/go/desktop typecheck+vitest；`check-contracts` 覆盖新 schema/examples；`check-docs` 已把 `odela-m2-contract-delta.md` 纳入必需文件）；涉及打包改 `scripts/` 需 `package`/`release-check` 本地验证；隐藏 smoke 不得弹可见窗口（`--hidden`/`windowsHide`），测后清理进程；不 commit/push 除非 leader 指示。
3. **受保护组件**：新增 shadcn/AI Elements 组件必须走官方 CLI 并重建 `components.lock.json`（`node scripts/check-components.mjs --write`）；不手改 `components/ui/**`；`Attachment`/`Command`/`Progress` 等已装或按 CLI 添加。
4. **依赖新增需理由**：`electron-updater`（`dependencies`，官方更新客户端）；本轮不引入 relay/iOS 相关依赖；不引 SQLite/新索引。
5. **文档同步**：每项特性 PR 更新 `contracts/`、`docs/`（release/tech-design/roadmap/status/runbooks）；旧结论只在源文件改，不留两处半截。
6. **ADR/契约清单**：ADR-0026 应用内自动更新（provider=github/`suj1e/odela-releases`、dependencies、mac zip、blockmap 生成但运行期禁差分、v0.1.75 起）；ADR-0028 头像 `blob-0..4`/改名仅 `meta.name`/桌面偏好 `preferences.json`（无 `launchAtLogin`）；ADR-0027 relay/iOS **暂缓（不在本轮）**；完整契约差异见 [`odela-m2-contract-delta.md`](odela-m2-contract-delta.md)。

## 7. 风险与待确认（拍板项）

### 7.1 已拍板决策（leader 2026-12-23，全部写入本计划）

| # | 决策 | 落地要点 |
| --- | --- | --- |
| 1 | **关闭窗口默认最小化到托盘** | 托盘菜单：打开 / 未读 / 退出；Settings「关闭窗口时退出 odela」开关（默认关）；Linux 无托盘降级为正常退出并隐藏托盘项；macOS 关窗隐藏不退出（Dock/⌘Q）。 |
| 2 | **头像：颜色 + 5 个 blob 图案** | `bots.suggest/create/update` 带 `avatar`（shape 0–4）；**不做**自定义图片上传（列后续）。 |
| 3 | **Bot 改名只改显示名** | 仅改 `meta.name`；`id`/`workspace`/`hc` 终端不变，UI 明示；名字合法且唯一，冲突返回 `-32602`；引用解析保持 id 优先、name 兜底。 |
| 4 | **relay/iOS：移出本轮（用户最新决定，取代此前「本轮做」拍板）** | 本轮范围 = R2 + R2-U + R3；`apps/relay`、`apps/mobile` 保持 README 占位，不建工程、不写 Swift/relay Go 代码、不改 relay 契约/`remote.*` RPC、不做实现方案；后续未排期（§10，ADR-0027 暂缓）。 |
| 5 | **自动更新：启动自动检查 + 静默下载 + 提示重启** | 不强制重启；Settings 有自动检查开关 + 手动检查 + 进度/错误/重试；mac ad-hoc 无法 `quitAndInstall` 时显示「前往下载页」。 |
| 6 | **附件：≤20MB/文件、≤10 个/消息、不做流式** | 存储由 daemon 管；CLI/MCP 收路径由 daemon 复制归档；类型白名单、安全文件名、路径越界校验。 |
| 7 | **契约/存储先落文档/ADR** | 已由 architect 定稿：见 [`odela-m2-contract-delta.md`](odela-m2-contract-delta.md) 与 ADR-0026/0028；先落 `contracts/` 变更 + 对齐测试再/同 PR 实现。 |

**已关闭的开放项**：桌面「开机自启」本轮**不做**（不进 `preferences.json`/设置，列后续）；技术命名以 [`odela-m2-contract-delta.md`](odela-m2-contract-delta.md) 为准（未读 `read.json`、事件 `bot.unread`、附件 id/`attachments.import|read|discard`、头像 `blob-0..4`、`search.query`+`messages.context`、偏好无 `launchAtLogin`、updater provider=github + 运行期禁差分、v0.1.75 起）。

### 7.2 技术/架构（architect 已定稿，见 contract-delta）

- 未读：`read.json`、`Bot.unread_count`+`last_read_message_id`、`messages.markRead`、事件 `bot.unread {botId,unreadCount,lastReadMessageId}`（不设 `bot.read`）。
- 附件：`attachments.import {botId,path}`（本机 socket only）/`attachments.read`（分块 base64 512KiB/max 1MiB）/`attachments.discard`；消息参数 `attachments` 为附件 id；存储 `attachments/<id>/{meta.json,blob}`；`Attachment` 含 `sha256`；`hc send` 文本 `[附件] name → blob 路径`；wire 不返主机路径；错误 `-32010`..`-32015`。
- 头像/编辑：`avatar: string`（`blob-0`..`blob-4`，FNV-1a(id) 派生）；`bots.update` 重名 `-32602`；事件 `bot.updated`。
- 搜索：`search.query`（`SearchHit`）+ `messages.context`；只读扫描，无 SQLite。
- 桌面偏好：`userData/preferences.json`（`closeToTray`/`notificationsEnabled`/`globalShortcutEnabled`/`autoCheckUpdates`；无 `launchAtLogin`）；IPC 窄接口（`preferences*`、`uiReportState`、`navigate`、`openSettings`、`attachmentsPick/Discard/Open/Reveal`、`updater*`）。
- 自动更新：`electron-updater` 在 `dependencies`；`publish: github suj1e/odela-releases`；mac `dmg+zip`；NSIS `differentialPackage:true`；运行期 `disableDifferentialDownload=true`；启动延迟 ~5s 检查/间隔 6h；版本从 v0.1.75 起。

### 7.3 风险
- **macOS 自动更新受限**：ad-hoc 未公证无法真正静默更新；需按 `manual-required` 回退下载页，直到引入 Developer ID 签名/公证（本计划不含签名密钥）。
- **GitHub provider 限流**：公开仓库匿名 GitHub API 60 次/小时/IP；更新检查已按 6h 间隔+启动延迟+缓存 latest 处理；出现限流错误显示可重试，不影响正常使用。
- **差分下载默认关闭**：`.blockmap` 生成/上传但运行期 `disableDifferentialDownload=true`（旧产品差分进度归零问题）；启用差分需单独验收两段进度语义。
- **Windows/Linux 未签名**：更新可运行但 SmartScreen/安全提示仍在。
- **发布资产/流程耦合**：`release-check`/`release.yml` 与打包矩阵改动需三平台验证（mac runner 依赖 Xcode 26/icon.icon 现有流程）；本地 Windows 只能验证 win 平台打包。
- **组件政策**：附件/搜索/进度条若引入新 shadcn 组件须走 CLI + lock；不手搓。
- **测试与隐藏窗口**：新增 smoke/e2e 必须隐藏运行、清理进程，避免再出现可见窗口干扰。
- **契约漂移**：多 track 并行易冲突 → 先落契约/类型，Go/desktop/shared 对齐测试，小 PR。
- **范围膨胀**：R2 功能多，按 Wave 拆小 PR；open item（开机自启等）不阻塞无关 track。

## 8. 验收矩阵（出口）

### 8.1 R2（体验补齐）出口
- [ ] 未读/已读：`read.json` + `Bot.unread_count`/`last_read_message_id`；`messages.markRead`（只前进/幂等/`-32002`）；事件 `bot.unread`；多 Bot 计数、标读、重启保持、CLI 一致；不计 user/system（只计 `role=bot`）。
- [ ] 通知：失焦弹、合并节流、点击聚焦+选中+标读、开关与权限降级。
- [ ] 托盘/窗口/快捷键/单实例：`preferences.json`（`closeToTray` 默认 true、`notificationsEnabled`、`globalShortcutEnabled`、`autoCheckUpdates`；无 `launchAtLogin`）；默认关闭到托盘、Settings「关闭窗口时退出 odela」开关、托盘退出/未读、快捷键显示/隐藏、第二实例聚焦、Linux 无托盘降级。
- [ ] 附件：`attachments.import/read/discard`；id 引用、纯附件（text 可空）、≤20MiB/≤10 个/白名单（含 `-32010..-32015`）、Bot/question 附件、`[附件] name → blob` 投递、预览/打开/显示在文件夹（`odela-attachment://` 不任意路径）、wire 无主机路径、失败重试、删除 Bot 清理、24h GC、重启后可见。
- [ ] 头像/编辑：`avatar` 枚举 `blob-0..4` + 8 色；派生向量稳定；新建/编辑弹窗；`bot.updated` 事件刷新；改名仅 `meta.name`（id/workspace/终端不变、冲突 `-32602`）；非法输入字段错误；旧数据兼容。
- [ ] 搜索：`search.query`（Bot+消息、`SearchHit`+snippet、limit/空/超长错误、只读扫描）；`messages.context` 定位历史命中并高亮；无结果/防抖/键盘操作。
- [ ] 错误/重试细节 + U1–U21 回归（隐藏 smoke、Tab 焦点无壳、窄窗 860×600、reduced-motion、无 console error）。
- [ ] `just check` 全绿；契约/文档/examples 同步；check-components 通过（如需新组件走 CLI）。

### 8.2 R2-U（自动更新）出口
- [x] `electron-updater`（`dependencies`）/`publish: github suj1e/odela-releases`/NSIS blockmap/mac `dmg+zip`/Linux AppImage 配置齐；`package.mjs` 产物含 `latest*.yml`+`.blockmap`（+mac zip）+asar `app-update.yml`；`just package -- --platform windows/amd64` 本地验证通过；`release-check.mjs` 新规则通过；运行期 `disableDifferentialDownload=true`；v0.1.75 已发布（2026-12-23，11 资产 + SHA256SUMS）。
- [ ] `release.yml`：三平台 package 上传 updater 元数据；publish 汇总并发布到 `suj1e/odela-releases`；资产数/校验/版本一致性校验通过；release notes 含自动更新与升级说明。
- [ ] Settings 更新分区：版本、检查/下载进度/重启安装/失败重试/前往下载页、自动检查开关（`autoCheckUpdates`）；启动延迟 ~5s 检查/间隔 6h/静默下载不阻塞；`manual-required` 在 mac 降级路径正确；无假状态；renderer 不 import electron-updater。
- [ ] 失败/断网/404 不崩、可重试；退出时自动安装（若启用）不丢数据。
- [ ] `docs/release.md` + ADR 更新，M1 旧决定标注为历史。

### 8.3 R3（验收固化）出口
- [ ] 真实模型自主调用 odela MCP/skill 的手测记录可复现（步骤/证据/失败排查）。
- [ ] 真实 desktop↔daemon 隐藏 smoke 纳入 `just`（不弹可见窗口、测后无进程残留），覆盖窄窗/焦点/重连/通知/附件/未读/搜索/编辑/更新状态机。
- [ ] `just e2e-m1` 扩展 M2 能力并通过；`local-acceptance.md`、`release.md`、`tech-design.md` 更新。

### 8.4 全产品发布前走查
- U1–U21 全通过 + R2/R2-U/R3 验收 + 手测记录齐全 + `just check`/`build`/`package`/`release-check` 绿 + 隐藏 smoke 无可见窗口/无残留进程 + 发布 notes 更新。relay/iOS 不在本轮验收（§10）。

## 9. 文档更新清单（随实施同步）

- `docs/plans/odela-full-product-plan.md`（本文件）→ `docs/README.md` 索引登记。
- `docs/roadmap.md`：M2/自动更新/R3 状态随实现推进同步（当前：R2/R2-U 已随 v0.1.75 发布（2026-12-23）、R3 自动验收通过、剩余手测项）；relay/iOS 保持「后续/未开始」；`docs/status.md` 同步当前阶段。
- `docs/scope.md`：应用边界更新（desktop 增通知/托盘/附件/头像/搜索/自动更新；mobile/relay 保持后续占位/本轮不建工程）。
- `docs/tech-design.md` + `docs/plans/odela-tech-design.md`：附件/未读/头像/搜索/autoupdater 架构与模块边界；relay/iOS 仍为后续，不在本轮。
- `docs/decisions/`：ADR-0026 自动更新、ADR-0028 头像/改名/桌面偏好；ADR-0027 relay/iOS 暂缓（仅记录）。
- `contracts/`：各 schema/openrpc/examples 与 `contracts/README.md`（不含 relay/remote）；完整差异见 [`odela-m2-contract-delta.md`](odela-m2-contract-delta.md)（已登记 `docs/README.md` 与 `check-docs` 必需文件）。
- `docs/plans/odela-m2-contract-delta.md`：R2/R2-U 契约差异清单（architect 定稿；`contracts/` 实现依据）。
- `docs/release.md`：自动更新与发布资产；`docs/runbooks/`：local-acceptance / rollback / incident 补充；`apps/core|cli|desktop/README.md` 更新；`apps/relay`、`apps/mobile` 保持 README 占位不改工程。
- 如与本计划冲突的条款（如 `AGENTS.md` 中「M1 不引入 PixiJS/托盘」等）按源同步；relay/iOS 文档在后续启动时再更新。

---

*注：本文件为草案，技术细节以 architect 方案与 `contracts/` 定稿为准；拍板项（§7.1）确认后本文与 roadmap/status 同步更新。*

## 10. 后续（未排期）：odela-relay + iOS 原生 App

> 用户最新决定：**本轮不做**；以下仅保留产品方向，不在本轮范围、任务拆解、契约或验收内。

- `apps/relay`、`apps/mobile` 保持 README 占位：不建工程、不写 Swift/relay Go 代码、不新增 `contracts/relay/` 或 `remote.*` RPC / `remote.json`；ADR-0027 标记为**暂缓（不在本轮）**。
- 未来启动时再评估：跨网络经 relay 接入（配对/设备 token/盲中继/短期离线队列）、iOS 原生 SwiftUI（配对、Bot 列表/未读、对话/QuestionCard、附件查看、回复），以及公网部署域名/TLS、Apple 开发者账号/TestFlight/APNs 等前置条件；届时另开 ADR 与契约。
