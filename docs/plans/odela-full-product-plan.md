# odela 完整新产品计划（M2 体验补齐 + 自动更新 + relay/iOS）

- 状态：已定稿 v1（2026-12-23；产品/UX 主笔，leader 已就 7 项产品拍板，见 §7.1；契约/存储命名与实现细节由 architect 在同 PR 落 `contracts/` 与 ADR 时最终细化）
- 依据：用户指令「都做完再打包，自动更新一并做完，整个新产品要做完」；范围见 [`refactor-product-requirements.md`](refactor-product-requirements.md)、[`../scope.md`](../scope.md)；里程碑见 [`../roadmap.md`](../roadmap.md)；发布约定见 [`../release.md`](../release.md)；M1 计划与验收见 [`odela-m1-implementation-plan.md`](odela-m1-implementation-plan.md)。
- 说明：M1（桌面核心 + daemon + CLI/MCP + 三平台打包 0.1.74）已并入 `main`；本计划覆盖 M1 之后的**完整产品**功能，全部纳入同一条交付线，分波并行推进。

## 0. 一页摘要（给 leader 评审：范围 / 契约差异 / 任务拆解 / 验收）

- **交付物**：R2 桌面体验补齐（未读+通知、托盘/关窗/快捷键、附件实装、头像+编辑、全局搜索、错误重试）+ R2-U 自动更新（electron-updater + odela-releases feed + release 资产/流程改造）+ R3 验收固化（真实模型手测、真实 desktop↔daemon 隐藏 smoke 入 just）+ R4 relay + iOS（代码/本地 e2e/CI 构建本轮全做；公网部署与真机分发待用户提供服务器与 Apple 账号）。
- **已拍板**：#1 关窗默认托盘（Settings「关闭窗口时退出 odela」默认关）；#2 头像=8 色+5 blob 图案不做图片上传；#3 改名只改 `meta.name`（id/workspace/终端不变，冲突 `-32602`）；#4 relay/iOS 代码+e2e+CI 做，公网与真机待用户输入；#5 更新=启动自动检查+静默下载+提示重启（不强制），Settings 开关/手动检查/进度/重试，mac 失败「前往下载页」；#6 附件≤20MB/文件、≤10/消息、不流式、daemon 管存储/收路径复制；#7 契约/存储先落文档/ADR。仅剩开项：桌面开机自启是否纳入（建议本轮不做进必选）。
- **契约差异清单（草案，命名以 architect 落 `contracts/` 最终稿为准）**：
  1. `Bot` 增 `unread_count: number`、`avatar: {shape: number}`（0–4）；`bots.suggest` 增返回 `avatar`；`bots.create` 增 `avatar?`；新 `bots.update {id, name?, color?, avatar?}` → `{bot}`；新事件 `bot.updated {bot}`。
  2. 新 `messages.markRead {botId, upToMessageId?}`；新事件 `bot.unread {botId, unreadCount}`；unread 只计 `role=bot`（含 question），system/user 不计。
  3. `Message` 增 `attachments?: Attachment[]`（`{id,name,mime,size,kind:"image"|"file"}`）；`messages.sendToBot/sendToUser/askUser` 增 `attachments?: string[]`（本机路径，daemon 校验+复制归档）；新 `attachments.read`（返回字节/base64 或本地可访问副本，architect 定）；CLI `send --attach`、MCP 工具增 `attachments`。
  4. 新 `search.query {query, botId?, limit?}` → `{bots, messages:[{botId, message, snippet?}]}`（或拆分，architect 定）。
  5. 存储：`meta.json` 增 `last_read_message_id`（或 `read.json`）、`avatar_shape`；`bots/<id>/attachments/<attachment-id>/{meta.json,file}`；`messages.jsonl` 带附件元数据不内嵌二进制；桌面偏好 `userData/preferences.json`（通知/自动更新/关窗/快捷键/自启）；daemon `config.json` 保持 `default_agent`（边界 architect 复核）。
  6. 发布侧（非 daemon 契约）：`apps/desktop` 增 `electron-updater`；`electron-builder.yml` 配 `publish`（generic，`suj1e/odela-releases` latest/download）；NSIS `differentialPackage: true`；mac 增 `zip` target；产物增 `latest.yml`/`latest-linux.yml`/`latest-mac.yml`、`.blockmap`、mac `zip`、`app-update.yml`；package/release-check/release.yml 由「禁止」改「要求并上传」。
  7. relay/iOS（新 `contracts/relay/`，architect 定）：配对/设备 token/撤销、远程白名单 RPC（bots.list/get、messages.list/sendToBot/answer、attachments.read、config.get；禁管理面）、事件转发、WSS 心跳重连；core 新 `remote.*` RPC + `remote.json`（权限收紧）。
- **任务拆解（Wave）**：W0 ADR 0026/0027/0028 + 契约草案（product+architect）→ W1 并行 T-A core/contracts/cli、T-B desktop 通知/托盘/未读、T-C desktop 附件/头像/编辑/搜索、T-D 更新基建/发布脚本（已另派）、T-E desktop updater+Settings UI、T-F 验收固化/隐藏 smoke、T-G relay 服务端+core outbound、T-H iOS 工程 → W2 R2+R2-U 联调验收发布 → W3 relay+iOS 联调验收 → W4 全产品回归。
- **验收摘要**：R2（未读/通知/托盘/附件/头像编辑/搜索/重试 + U1–U21 回归 + `just check`）；R2-U（三平台 updater 资产 + release-check 新规则 + Settings 状态机 + 本机演练 + mac 降级 + 发布演练）；R3（真实模型手测记录 + 隐藏 smoke 入 just + e2e 扩展）；R4（relay 配对/鉴权/路由/断连/安全 + iOS 功能 + macOS CI + 模拟器验收；公网/真机待用户输入）。详见 §8。
- **必要 ADR**：[`0026-auto-update.md`](../decisions/0026-auto-update.md)、[`0027-relay-ios.md`](../decisions/0027-relay-ios.md)、[`0028-avatar-edit-desktop-prefs.md`](../decisions/0028-avatar-edit-desktop-prefs.md)。

## 1. 目标与范围

把 odela 做成完整可发布的新产品：桌面端体验补齐到日常可用、应用内自动更新可用、手机端可跨网络接入本地 daemon。

**本轮纳入（不再推迟）**

1. **R2 桌面体验补齐（原 M2）**：未读/已读 + 桌面系统通知、托盘与窗口行为、全局快捷键、附件（实装 `+`）、头像选择 + Bot 编辑、全局搜索（Bot + 消息）、错误/重试与细节打磨。
2. **R2-U 应用内自动更新**：electron-updater 对接 `suj1e/odela-releases`；release 产物与流程调整；设置页检查更新/下载/重启安装；平台差异与签名限制处理。**推翻** M1 的「0.1.74 不做应用内自动更新」决定（新 ADR 替代，见 §6.2）。
3. **R4 odela-relay + iOS 原生 App**：配对、跨网络接入、Bot 列表/对话/回复/QuestionCard/附件查看；SwiftUI 原生工程与连接层。
4. **R3 验收固化**：M1 手测缺口（真实模型自主调用 odela MCP/skill、真实 desktop↔真实 daemon 隐藏 smoke）纳入可重复验收与文档。

**边界不变（仍然不做）**：不实现 agent 循环/模型推理/工具运行时；不解析 herdr-core/终端输出；不存第二份 agent 会话；不做独立审批状态机；不做云端托管 Bot、多用户/团队；不做 UI mods；不保留旧 0.1.73 运行时/数据迁移。

**范围副作用（按 `scope.md` 规则先写 ADR）**：新的持久化数据（未读游标、附件文件、头像字段）、新的网络边界（relay）、新的分发/更新通道（自动更新 feed）→ 实施前落 ADR 并更新 `scope.md`/`tech-design.md`/`contracts/`（§6.2）。

## 2. 里程碑与交付波次

| 里程碑 | 内容 | 出口（Exit） |
| --- | --- | --- |
| **R2** | M2 体验补齐（未读/通知/托盘/附件/头像/编辑/搜索/细节） | 功能验收 §8 R2 全绿；`just check`、隐藏 smoke、e2e 全绿；新增 RPC/存储契约与文档同步 |
| **R2-U** | 自动更新（与 R2 并行） | 打包产物含 `latest*.yml`+blockmap（mac 含 zip）；`release-check` 新规则绿；本机/CI 更新链路演练通过；Settings 更新状态机验收 |
| **R3** | 验收固化（与 R2 并行启动，出口在 R2/R2-U 之后） | 真实模型自主调 MCP/skill 手测记录；真实 desktop↔daemon 隐藏 smoke 纳入 `just`；`local-acceptance.md` 更新 |
| **R4a** | odela-relay 服务端 + core 远程配对/通道 | relay 部署/本地联调通过；配对、鉴权、断线重连、事件流、远程发消息/提问回答全链路 e2e |
| **R4b** | iOS 原生 App（SwiftUI） | macOS CI `xcodebuild test/build` 绿；模拟器/真机功能验收（配对→列表→对话→回复→附件查看）；分发依赖 Apple 账号（决策 #4） |

**建议顺序**：Wave 0 契约/ADR → Wave 1 五条并行（core 数据与 RPC / desktop 通知托盘与未读 / desktop 附件与头像编辑与搜索 / 自动更新基建+updater UI / R3 验收脚本）→ Wave 2 联调收口（R2 + R2-U 交付）→ Wave 3 relay + iOS → Wave 4 全产品回归与发布。

## 3. 功能规格

> 每项给：行为（产品/UX）、契约变更（JSON-RPC/事件/schema）、存储、入口、验收。命名与字段最终以 architect 技术方案 + `contracts/` 为准；标记「Q」的见 §7。

### 3.1 未读与已读

- **行为**：
  - 每个 Bot 有未读计数 = 用户尚未查看的 Bot 消息（`role=bot`，含 `kind=question`）数量；用户自己的消息与 `role=system` 不计未读。
  - 已读游标 `last_read` 指向该 Bot 时间线最后一条已读消息（或时间戳）。桌面处于前台、窗口聚焦且正在查看该 Bot 时，新到消息与打开历史即标读；点击 Bot 进入会话、列表选中即标读；发出消息不自动标读旧 Bot 消息（保持真实）。
  - 左栏 Bot 行显示未读数（`Badge` 数字，>99 显示 `99+`；未读且未选中可用小点/数字，颜色走语义 token）；选中行不显示数字（已读）。
  - 拖拽/滚动历史查看时，进入会话即视为已读（M1 会话不做"已读到底部才标读"的复杂语义，保证一致可预期）。
- **契约**：
  - `Bot` 增 `unread_count: number`（`bots.list`/`bots.get`/`bot.created` 返回）。
  - 新增 `messages.markRead {botId, upToMessageId?}`（省略 = 该 Bot 最新一条）→ `{last_read_message_id, unread_count}`。
  - 新增事件 `bot.unread {botId, unreadCount}`（新 bot 消息导致未读变化/标读后都推）。
  - CLI：`odela bots ls` 输出含未读数；`odela read <bot>`（可选）调 markRead；MCP 不暴露（Bot 无未读概念）。
- **存储**：`meta.json` 增 `last_read_message_id`（或独立 `read.json`，architect 定；daemon 单写者原子写）。默认新 Bot 无未读。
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
- **契约/存储**（按 leader 决策 #7：边界由 architect 定，本计划建议并默认如下）：通知开关、自动检查更新开关、关窗行为、快捷键、开机自启等**桌面本地偏好**存 desktop main 的 `userData/preferences.json`（单机单用户，不扩 daemon `config.json`）；daemon `config.json` 只保留影响 Bot/时间线/远端行为的全局项（`default_agent` 等）。若 architect 复核认为通知开关需跨端同步再迁 daemon。
- **入口**：desktop main（`Notification`、窗口聚焦判定）+ preload 窄事件；renderer 只做设置开关与权限提示。
- **验收**：
  1. 桌面失焦，sender 发消息 → 系统通知出现；点击后窗口聚焦并选中 Bot、未读清零。
  2. 5 秒内同 Bot 3 条 → 合并 1 条（或按 architect 定的合并窗口）。
  3. 关闭通知开关 → 不再弹通知，未读仍计；开关状态重启保留。
  4. 系统通知不可用/被拒 → 设置显示状态与引导，不崩溃、不假成功。

### 3.3 托盘 / 窗口行为 / 全局快捷键 / 单实例 / 开机自启

- **行为**：
  - **托盘（Tray）**：常驻托盘图标（复用现有 icon 资源；Windows `.ico`、mac 模板图标或现有 icon、Linux png）。点击托盘切换窗口显示/隐藏；右键菜单：`打开 odela`、`未读：{N}`（或按 Bot 列出前几项，>5 个折叠）、`设置…`、`检查更新…`、`退出 odela`。
  - **关闭窗口行为（已定 #1）**：点关闭按钮**默认最小化到托盘**（桌面继续收通知）；Settings 提供「关闭窗口时退出 odela」开关（**默认关**）；托盘菜单与选择退出才退出 desktop。macOS 标题栏关闭隐藏窗口不退出应用，Dock 点击恢复，`Cmd+Q` 退出。Linux 无托盘环境（`Tray` 不可用/创建失败）降级：保留正常关窗退出行为并提示，设置里隐藏托盘相关项。
  - **全局快捷键**：默认 `CommandOrControl+Shift+O` 显示/聚焦窗口（再次按下可最小化/隐藏，architect/UX 定）；Settings 展示当前快捷键与「点击修改」？M2 简化：固定默认 + 设置可关闭；自定义录制留后续（architect 定）。注册失败（被占用）时设置里提示并允许关闭。
  - **单实例**：`app.requestSingleInstanceLock()`，二次启动聚焦已有窗口；主窗口隐藏时恢复显示。
  - **开机自启（待 leader 确认，建议不做进 R2 必选）**：`app.setLoginItemSettings`（Win/mac 官方能力；Linux 用 `.desktop` autostart 或说明不支持）；Settings 增「登录时启动 odela」开关（默认关）。如确认不做则从 R2 范围移出（daemon 仍由桌面/CLI 按需拉起）。
  - **菜单**：macOS 应用菜单（关于/设置/隐藏/退出/编辑常用项）；Windows/Linux `autoHideMenuBar` 保持。
- **契约/存储**：desktop 本地偏好 `userData/preferences.json`（`closeToTray: true`, `quitOnClose: false`, `notificationsEnabled: true`, `globalShortcutEnabled: true`, `autoCheckUpdates: true`, `launchAtLogin: false`）；不加 daemon 契约。托盘未读来自 main 持有的 daemon 事件/未读状态（与 renderer 同一数据源，daemon 未读为准）。
- **入口**：desktop main（Tray、globalShortcut、singleInstanceLock、setLoginItemSettings）+ Settings 通用分区 UI。
- **验收**：
  1. 默认关闭主窗口最小化到托盘后 daemon/Bot 仍运行、通知仍弹；托盘「打开 odela」恢复窗口；打开「关闭窗口时退出 odela」开关后关窗退出 desktop（默认关）；Linux 无托盘降级正常退出。
  2. 托盘退出 → desktop 退出，daemon 保持（Bot 仍跑，重开桌面历史在）。
  3. 全局快捷键显示/隐藏窗口；冲突时设置提示、可关闭。
  4. 第二实例启动聚焦已有窗口；macOS Dock 行为正常；Linux 无托盘环境降级不崩溃。
  5. （若保留自启）开机自启开关生效（Windows/mac 实测；Linux 按实现说明）。

### 3.4 附件（Composer `+` 实装）

- **行为（已定 #6）**：
  - 上限：单文件 **≤20MB**、单消息 **≤10 个**；不做流式/断点续传（超限明确提示）。存储由 daemon 统一管理；CLI/MCP 收本机**路径**，由 daemon 校验后复制归档（类型白名单、安全文件名 basename 化、workspace/路径越界校验）。
  - 用户侧（desktop）：Composer `+` 打开系统文件选择（多选；图片/文本/PDF/常见文档白名单，超限/非法类型即时提示）。选择后在 Composer 上方出现 `AttachmentGroup` chips（文件名/大小/图标/移除；上传中状态；失败可重试/移除）；发送与文本一起提交；支持纯附件无文本发送（若契约允许，建议允许，text 可为空并附 attachments）。
  - 展示：消息气泡（user/bot/question）内渲染附件：图片 → 缩略图（点击打开大图 Dialog/预览）；文件 → 文件卡（Attachment：名称、大小、类型图标、下载/打开按钮 = 系统默认应用 `shell.openPath` 打开 daemon 提供的临时/缓存副本，或「显示在文件夹」）；历史消息重开仍可查看。
  - Bot 侧：`send_to_user`/`ask_user` 可带附件（本机绝对路径列表，daemon 复制存档并校验大小/数量/文件名 basename 化）；question 也可带附件（例如截图）。
  - 用户→Bot：daemon 写入时间线（`role=user` + attachments）；`hc send` 给 leader 的文本附带附件本机路径提示（格式由契约定义，如正文后追加 `[附件] name → <path>`，不改变时间线正文），让 Bot 能读取附件文件；CLI `odela send <bot> "..." --attach <path>` 同样支持。
  - 附件随 Bot 删除一并删除；不解析/不执行附件内容（防路径穿越、防超限；MIME 由扩展名/嗅探保守判断）。
- **契约**：
  - `Message` schema 增 `attachments?: Attachment[]`；`Attachment = {id, name, mime, size, kind: "image"|"file"}`（`id` 为 daemon 生成）。
  - `messages.sendToBot {botId, text, attachments?: string[]}`（桌面传本机路径？客户端不直接读写存储 → 由 daemon 读取源路径复制，或 RPC 上传字节；architect 定，见 Q-tech）；`messages.sendToUser`/`messages.askUser` 增 `attachments?: string[]`（Bot 侧本机路径）。
  - 读取：`attachments.read {botId, attachmentId}` → 字节/base64 或 `{path}`（仅本地客户端/main；desktop main 拿字节写临时文件供预览/打开；Bot 侧 `get_messages` 返回附件元数据 + 本机可读路径）。
  - 事件 `message.created` 带附件元数据（随 Message）。
  - CLI：`odela send --attach <path>`、`odela messages` 显示附件；MCP 工具 `send_to_user`/`ask_user` 增可选 `attachments`。
- **存储**：
  ```txt
  ~/.odela/bots/<botId>/
    messages.jsonl                     # 消息行含 attachments 元数据（不内嵌二进制）
    attachments/
      <attachment-id>/
        meta.json                      # 原文件名、mime、size、sha256?
        <basename>                     # 存档文件
  ```
- **UI/UX 细节**：Composer 附件按钮不再 toast「M2」；达上限/超大/失败有明确中文提示与恢复路径；附件上传中禁用发送并显示 Spinner；移除/重试；消息内 Attachment 用受保护 shadcn `Attachment`/`AttachmentGroup` 组件（已装）；图片预览用 Dialog；不以假数据占位。
- **验收**：
  1. 选图 + 文本发送 → 时间线出现 user 消息带缩略图，落盘 `attachments/` 与 JSONL 元数据；重启后仍可见。
  2. 发送文件无文本 → 正常送达；Bot 侧（fake hc/真实）能拿到路径；`hc send` 文本含附件提示。
  3. Bot 经 `send_to_user`/`ask_user` 带附件 → 桌面渲染图片/文件卡、可打开；question 附件正常。
  4. 超 20MB/超 10 个/空文件/取消选择/上传失败 → 文案 + 可恢复，无假成功。
  5. 删除 Bot → 附件目录一并删除；`get_messages`/CLI 含附件元数据。
  6. 安全：`name` 含路径分隔符/`..` 被安全处理；不执行任何附件。

### 3.5 头像选择 + Bot 编辑 + 新建体验

- **行为**：
  - 头像模型：颜色（契约 8 色板）+ 图案形状（沿用现有 5 个 blob 形状 `shape: 0..4`；默认由 bot id 派生以保持稳定；不再仅靠 hash 不可控）。`BlobAvatar` 按 `color + shape + seed` 渲染；渲染层统一。
  - 新建 Bot 弹窗：在现有 suggest（名字/颜色/workspace）基础上增加图案预览与选择（**5 个 blob 图案**可选，「换一个」同时重掷名字/颜色/图案）；名字/颜色/图案可改；目录预览仍按 D1/D2；提交创建后选中。**已定 #2：本轮只做颜色 + 5 图案，不做自定义图片上传**（列后续）。
  - 编辑 Bot：左栏行/会话头提供「编辑」入口（`SidebarMenuAction` 或右键菜单/头部按钮），弹窗可改名字/颜色/图案（workspace 与 agent 只读展示）。**已定 #3：改名仅改显示名 `meta.name`**，`id`/`workspace` 目录/`hc` 终端名不变，弹窗明示「目录保持不变：{workspace}」；名字仍按合法规则并保持唯一（冲突返回 `-32602 invalid_params`，编辑不自动后缀）；Bot 引用解析保持 id 优先、name 兜底。
  - 新建体验细节：建议加载期间禁用名字/提交（已做）、创建成功 toast + 选中、失败错误定位到字段；编辑成功 toast；新增「复制 Bot 配置新建」？不做（范围外）。
  - 头像自定义图片上传：**不做**（已定 #2），列为后续（需图片裁剪/存储/契约字段）。
- **契约**：
  - `Bot` 增 `avatar: {shape: number}` 或 `avatar_shape: number`（0–4；旧数据缺省由 daemon 派生并回写/读取时计算）。
  - `bots.suggest {color?}` 增返回 `avatar`；`bots.create {name?, color?, avatar?}`；新增 `bots.update {id, name?, color?, avatar?}` → `{bot}` + 事件 `bot.updated {bot}`（订阅方刷新列表/头部）。
  - 校验：`avatar.shape` 整数 0..4（非法 `-32602`）；`name` 规则同 create（非法 `-32003`）；改名冲突返回 `-32602`（已定 #3；与 create 自动后缀不同，编辑不吞并重名）。
  - CLI：`odela bots edit <bot> --name/--color/--avatar`（可选）；MCP 不暴露（Bot 不需要管理自身）。
- **存储**：`meta.json` 增 `avatar_shape`（缺省时为派生值或空，向后兼容读）。
- **入口**：contracts、core（suggest/create/update）、CLI（可选）、desktop（新建弹窗、编辑弹窗、BlobAvatar、列表/头部/QuestionCard 头像）。
- **验收**：
  1. 新建弹窗可选 5 图案/8 色，换一个变化，创建后列表/头部/消息流头像一致；重启后一致。
  2. 编辑改名/色/图案生效并实时刷新列表、头部、通知标题；workspace 路径不变且弹窗有说明。
  3. 编辑重名/非法名/非法 shape → 字段级错误（重名 `-32602`），原值保留；`id/workspace/hc 终端` 不变有提示。
  4. 旧数据（无 avatar_shape）读取正常，派生头像稳定。

### 3.6 全局搜索（Bot + 消息）

- **行为**：
  - 左侧搜索框升级：输入查询（≥1 字符，防抖 ~200ms）→ 结果分区显示「Bots」与「消息」（按 Bot 分组或按时间倒序，显示 Bot 名 + 角色 + 时间 + 匹配片段高亮/截断）；Esc/清除清空回到 Bot 列表；上下键 + Enter 键盘可选结果（参考 shadcn `Command` 模式或列表 roving focus）。
  - 点击消息结果：选中该 Bot、加载/定位到该消息（`MessageScroller` 滚动到 `messageId` 并短暂高亮 ~1.5s）、关闭搜索面板/清空；点击 Bot 结果选中该 Bot。
  - 匹配规则：大小写不敏感子串；范围 = Bot 名 + 消息 `text`（含 question/attachments 文件名可选）；默认每类上限（如 20 Bot/50 消息）并提示「仅显示前 N 条」。
  - 可选：`Cmd/Ctrl+K` 打开命令面板式全局搜索（与侧栏搜索共用结果组件）；如时间紧可只做侧栏搜索升级（仍满足"消息/Bot 搜索"）。
  - 空态：「没有找到匹配的 Bot 或消息」+「清除搜索」；加载错误可重试。
- **契约**：
  - 新增 `search.query {query, botId?, limit?}` → `{bots: Bot[], messages: [{botId, message: Message, snippet?: string}]}`（或拆 `messages.search`/`bots.search`；architect 定）。服务端过滤/截断；空 query `-32602`。
  - CLI：`odela search <query>`（可选）；MCP 不暴露。
- **存储**：只读扫描 `meta.json` + `messages.jsonl`（M2 数据量小；后续可加索引）；不新增索引文件（除非 architect 评估需要）。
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

- **目标**：桌面自动检查/下载更新并在合适时机重启安装；更新源为 `suj1e/odela-releases` 公开 Release；不引入自研更新框架，使用 electron-updater（electron-builder 官方配套，成熟方案）。
- **架构**：
  - main 进程持有 `autoUpdater`（`electron-updater`）；feed 配置进打包产物/运行时（建议 `publish` 配 generic，URL 指向 `https://github.com/suj1e/odela-releases/releases/latest/download`；或 github provider —— architect 定，Q-tech）。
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
  - `apps/desktop` 增依赖 `electron-updater`（运行时依赖；理由：官方 electron-builder 更新客户端；PR 写依赖说明）；`electron-builder.yml` 增 `publish`（generic）与 `generateUpdatesFilesForAllChannels` 等按需；**NSIS `differentialPackage: true`**（生成 `.blockmap`）；**mac 目标增 `zip`**（electron-updater/Squirrel.Mac 需要 zip 元数据；dmg 仍给人工下载）；Linux AppImage 生成 `latest-linux.yml`；`publish` 阶段不自动上传（package.mjs 仍 `--publish never`），由 release.yml 收集 `latest*.yml`、`.blockmap`、mac zip 与安装包一并上传到 `suj1e/odela-releases` Release。
  - `scripts/package.mjs`：构建后保留生成的最新元数据到 `build/desktop/` 并纳入校验/上传清单；`scripts/release-check.mjs`：**删除**"禁止 electron-updater/latest*.yml/blockmap/publish/app-update.yml"断言，改为**要求**：`electron-updater` 依赖存在、`publish` 配置正确、NSIS 有 `.blockmap`+`latest.yml`、mac 有 `zip`+`latest-mac.yml`、Linux 有 `latest-linux.yml`、asar 内 `app-update.yml` 存在且指向 feed；安装包非空校验保留。
  - `.github/workflows/release.yml`：`package` 矩阵上传 `latest*.yml`+`blockmap`+mac `zip`（artifact 上传清单扩展）；`publish` 汇总时校验每个平台的 updater 元数据齐全并上传到 Release；Release notes 增「自动更新」说明（含从 0.1.74 需手动安装一次首个带 updater 版本、未签名/公证限制提示）；`--latest` 保持（feed 取最新）。
  - `docs/release.md`：删除「0.1.74 不做自动更新」决定段，改为自动更新章节（feed 地址、资产清单、平台矩阵、签名限制、回滚：发新 patch，不重用版本）。`docs/tech-design.md`/`docs/decisions/` 增 ADR（自动更新替代旧决定）。
  - 旧决定变更：M1 文档/requirements 中「0.1.74 无应用内自动更新」为历史事实保留在 M1 文档；新产品计划以本计划 + 新 ADR 为准。
- **平台差异与签名**：
  - **Windows（NSIS）**：未签名可自动更新（SmartScreen 仍可能提示安装包）；差分下载走 blockmap；安装退出重启。
  - **macOS（ad-hoc 签名、未公证）**：Squirrel.Mac/electron-updater 对签名与打包有要求；ad-hoc 下 `quitAndInstall` 可能失败或无权限替换 → 捕获后进入 `manual-required`，提示「无法自动安装更新，请前往下载页」（打开 `https://github.com/suj1e/odela-releases/releases/latest`）——**已定 #5**；正式自动更新需 Developer ID 签名+公证（后续引入签名密钥，届时更新本计划/release.md）。
  - **Linux（AppImage）**：electron-updater 支持 AppImage 更新（需可写路径/权限；只读路径或 sandbox 失败 → 提示前往下载页）；`latest-linux.yml`。
  - 版本源仍是 `apps/desktop/package.json`；`latest*.yml` 中版本与此一致（release-check 校验）。
- **验收**：
  1. `just package -- --platform windows/amd64`（及 linux/mac）后 `build/desktop` 出现 `latest.yml`/`latest-linux.yml`/`latest-mac.yml`、`.blockmap`、mac `zip` 与 `app-update.yml`；`release-check` 新规则通过；CI `release.yml` 上传并发布到 odela-releases。
  2. 本机演练（可注入 feed 测试）：模拟发现新版本 → 下载进度 → 已下载 → 重启安装（或 manual-required 提示+下载页）；Settings 各状态文案与按钮正确；失败重试生效；无假状态。
  3. 关闭自动检查开关后启动不自动检查，手动检查仍可用。
  4. 断网/feed 404/校验失败：error 文案 + 重试，不影响正常聊天/daemon。
  5. 从 0.1.74 手动安装首个含 updater 版本后，后续版本自动更新链路成功（发布后验证）。

### 3.9 odela-relay + iOS 原生 App

- **产品目标**：离开电脑后用手机安全查看对话、发消息、回答 QuestionCard、看附件。
- **交付口径（已定 #4）**：代码、本地 e2e（本机回环/容器 relay + 桌面/CLI 模拟）与 CI 构建（含 iOS macOS CI build/test）**本轮都做**；公网部署域名/TLS 与 iOS TestFlight/真机签名**需用户提供服务器与 Apple 开发者账号**（未提供时：relay 只做本地/自托管可配 URL 与文档；iOS 只做模拟器/自签构建验证），在 `docs/runbooks/` 与计划中列明待用户输入项，不假装已上线。
- **R4a odela-relay（Go 服务，`apps/relay`）**：
  - 部署：独立二进制/容器，公网 HTTPS/WSS；用户 VPS 自托管或官方实例（用户提供服务器/域名后定，决策 #4）；配置 TLS 终止或内置证书；不存消息正文（盲中继）或仅短期离线队列（≤20 条/15 分钟 TTL，architect 定），明确日志不落消息内容/不记 token 明文。
  - 配对：桌面 Settings「移动端连接」→ 开启远程访问 → daemon 生成一次性配对码/QR（含 relay URL、daemon/设备标识、配对 token、指纹）；iOS 扫码（或手动输入）→ relay 完成配对；每设备独立 token，可在桌面撤销设备；配对与连接全程 WSS/TLS。
  - 通道：daemon 主动 outbound 连接 relay（NAT 友好）；relay 按 device/daemon 配对路由转发 JSON-RPC 请求/响应与 NDJSON 事件流（现有协议尽量复用；remote 白名单：bots.list/get、messages.list/sendToBot/answer、attachments.read、config.get；禁止 bots.create/delete/update、config.update 等管理面）。鉴权、限流、消息大小限制；断线重连与心跳；daemon 离线时 iOS 有明确状态。
- **R4b iOS 原生 App（Swift + SwiftUI，工程放 `apps/mobile/`）**：
  - 功能：配对页（扫码/手输、错误与重试）；Bot 列表（头像、名字、最近摘要、未读、连接状态）；对话页（日期分隔、气泡、system 提示、QuestionCard 选项/回复、附件图片预览/文件下载/分享）；Composer（发送/回复、错误保留文本、离线禁用）；设置（解除配对、关于、连接/daemon 状态）；后台/重连（前台恢复拉取）。
  - 范围裁剪：M2 默认 iOS 不做 Bot 新建/编辑/删除、不做附件上传（可查看/下载）、不做设置管理（只读或仅解除配对）；只支持配对的 daemon 单用户；推送通知 APNs 需 Apple 开发者账号（决策 #4），无账号时先做前台刷新/本地提示，不伪造远程推送。
  - 工程与验证：SwiftUI + 原生 URLSessionWebSocketTask（避免第三方网络依赖）；iOS 最低版本（建议 iOS 17+，architect 定）；CI macOS runner `xcodebuild build/test`（单元测试覆盖协议编解码/状态机/配对）；**Windows 本机无法编译/运行 iOS**；无 Apple 账号时以 macOS CI 构建 + 模拟器截图/单测为交付证据（标注未做真机/TestFlight）。
- **契约**：新增 relay 配置/配对数据模型（建议放 `contracts/relay/` 或 ADR + schema；复用现有 JSON-RPC 方法与事件，不复制第二套业务语义）；daemon 增远程访问设置/配对 RPC（`remote.status`, `remote.pair.create`, `remote.devices.list/remove`, `remote.enable/disable` — 名称 architect 定）；relay 协议文档与示例。
- **验收**：
  1. 桌面端生成配对二维码，iOS 扫码配对成功；撤销设备后该设备立即失效。
  2. 跨网络（非局域网）iOS 可见 Bot 列表/摘要/未读、打开历史、收实时新消息/事件。
  3. iOS 发消息经 relay → daemon 落盘并 `hc send`；回答 QuestionCard 标 answered + 用户消息回写；附件图片可查看/下载。
  4. daemon 离线/relay 断线：iOS 显示重连状态并恢复后补齐；桌面/其他客户端无影响。
  5. 安全：无效 token 拒绝；未配对不能访问；relay 日志无消息正文与 token；管理面 RPC 从远程被拒。
  6. iOS 工程 macOS CI 构建/测试通过（真机/TestFlight 视用户 Apple 账号，见决策 #4）。

### 3.10 M1 手测与验收固化（R3）

- **真实模型自主调 MCP/skill 手测**：用真实 `hc` + 真实 pi + 已配置 odela skill/MCP：启动 odela → 桌面/CLI 发消息 → leader 自主派 worker/sender 经 odela MCP `send_to_user`/`ask_user` 回复 → 回答回流；记录可复现步骤到 `docs/runbooks/local-acceptance.md`（含失败排查与日志）。
- **真实 desktop ↔ 真实 daemon 隐藏 smoke**：把首轮验收用的隐藏探针能力固化进仓库 `just`（`smoke-desktop` 现有隐藏脚本已通过；扩展：真实 daemon/fake hc 的桌面 e2e、窄窗 860×600、reduced-motion、Tab 焦点自检扩展、重连/通知/附件/未读/搜索/编辑/更新状态机）；纳入 `just check` 或 `just e2e-m1`/CI 夜间；保证测试不弹可见窗口（`--hidden` + `windowsHide` + 测后进程清理）。
- **e2e 扩展**：`just e2e-m1` 增加 M2 能力（未读/搜索/附件/编辑/更新元数据/relay 本地联调），保持隔离临时目录与真实 hc/pi。

## 4. 契约与存储变更总表

| 变更 | 契约文件（contracts/） | 存储（~/.odela） | 主要消费方 | Owner（建议） |
| --- | --- | --- | --- | --- |
| 未读/已读 | `Bot.unread_count`、`messages.markRead`、事件 `bot.unread`、schemas | `meta.json` 增 `last_read_message_id`（或 read.json） | core / desktop / cli | core + contracts |
| 通知配置 | `config.get`（+`config.update`?）+ `config.json` 字段 `notifications_enabled` | `config.json` | core / desktop | core + desktop main |
| 附件 | `Message.attachments`、`sendToBot/sendToUser/askUser` 增 attachments、`attachments.read`（或等价）、schemas/examples | `bots/<id>/attachments/<id>/{meta.json,file}`；`messages.jsonl` 带元数据 | core / cli / desktop | core + cli + desktop |
| 头像/编辑 | `Bot.avatar`、`bots.suggest/create/update`、事件 `bot.updated` | `meta.json` 增 `avatar_shape` | core / desktop / cli | core + desktop |
| 搜索 | `search.query`（或 messages.search/bots.search）、schema/example | 仅读扫描 JSONL/meta | core / desktop / cli | core + desktop |
| 自动更新 | 无 daemon 契约；事件/状态在 desktop 内部 IPC；`app-update.yml`/`latest*.yml`（发布契约） | 无新用户数据（electron-updater 缓存于 userData） | desktop main/renderer + release 脚本 | desktop + release |
| 桌面本地偏好（通知/自动更新/关窗/快捷键） | 无 daemon 契约（desktop main IPC + `preferences.json`） | `userData/preferences.json` | desktop | desktop main（architect 复核边界） |
| relay/远程 | 新 `contracts/relay/`（配对/设备/转发协议）+ core 远程 RPC + `remote` 配置 | `~/.odela/remote.json`（token/设备/relay 配置，权限收紧） | core / relay / mobile | architect + core + relay |
| iOS | 复用 relay/现有 schema；Swift 客户端类型由契约手工对齐测试 | 无 | mobile | mobile + architect |

规则：`contracts/` 为单一事实源；Go 与 desktop `shared` 手工对齐 + 对齐测试；改契约同 PR 改 `docs/` 与 `examples/`；`check-contracts` 必须绿。

## 5. 任务拆解与并行分工（建议）

**Wave 0（先决，~0.5–1 天）**：ADR——① 自动更新启用（替代 M1 决定，含 feed/provider/签名限制/发布资产）；② relay 协议与安全（配对/鉴权/盲中继/离线队列/部署）；③ 头像/编辑语义（决策 #2/#3 已定）；契约草案更新（未读/附件/头像/搜索/更新发布资产/relay）。Owner：architect + product + core/release 评审。

**Wave 1（并行 tracks，可立即开工）**

| Track | 范围 | 主要文件/应用 | 依赖 |
| --- | --- | --- | --- |
| T-A contracts + core 数据面 | 未读游标/markRead/事件、附件存储与 RPC、avatar/update、搜索 RPC、config 通知开关、CLI 对应命令、MCP/CLI 附件；对齐测试 | `contracts/`、`apps/core`、`apps/cli` | Wave0 契约 |
| T-B desktop UI（通知/托盘/未读/快捷键） | 未读 Badge、系统通知（main）、Tray、关闭到托盘、快捷键、单实例、设置开关、权限/降级状态 | `apps/desktop/src/main`、`src/preload`、`src/shared`、renderer features/settings | T-A 未读/config |
| T-C desktop UI（附件/头像/编辑/搜索） | 附件选文件/上传/展示/预览、Attachment 组件 composition、新建头像图案、编辑弹窗、搜索面板+消息定位 | renderer features（chat/bots/settings）、受保护组件（如有新增走 shadcn CLI + lock） | T-A 附件/头像/搜索 |
| T-D 自动更新基建 + 发布 | electron-updater 依赖、electron-builder publish/NSIS blockmap/mac zip、package/release-check/scripts、release.yml、release.md、ADR | `apps/desktop/package.json`、`electron-builder.yml`、`scripts/`、`.github/workflows/`、`docs/release.md` | Wave0 ADR |
| T-E desktop updater main + Settings UI | updater 状态机/IPC/启动检查/静默下载/manual-required 回退、Settings 更新分区、托盘更新提示、测试 | `apps/desktop/src/main`、renderer settings、tests | T-D（可先按接口并行） |
| T-F R3 验收固化 | 隐藏 smoke 扩展（窄窗/焦点/重连/附件/未读/搜索/编辑/更新状态/relay）、`just`/e2e 接入、local-acceptance 手测脚本与文档 | `scripts/`、`apps/desktop/scripts/smoke*.mjs`、`docs/runbooks/`、`justfile` | 与各 track 联调 |
| T-G relay 服务端 | relay 服务（配对/路由/鉴权/心跳/限流/部署/测试）、`contracts/relay`、core outbound 连接与远程白名单 | `apps/relay`、`apps/core`、`contracts/relay` | Wave0 ADR（可与 R2 并行起草） |
| T-H iOS 工程与功能 | SwiftUI 工程骨架、relay 客户端/配对/协议、列表/对话/QuestionCard/附件查看/设置、单测、macOS CI | `apps/mobile/` | T-G 协议（UI 可先 mock 契约） |

**Wave 2**：联调 + 文档/release 更新 + 隐藏 smoke/全量 `just check` + R2/R2-U 验收 → 打包发布（含 updater 资产验证）。
**Wave 3**：relay 本地/自托管联调 + iOS 联调（macOS CI + 模拟器验收；公网部署与真机/TestFlight 依用户提供服务器与 Apple 账号，决策 #4）→ R4 验收。
**Wave 4**：全产品回归（U1–U21 + R2/R2-U/R4 验收矩阵）+ 发布前走查。

## 6. 依赖、顺序与门禁

1. **先契约/ADR 后实现**：Wave 0 的契约与 ADR 合入（或同 PR）后再开对应实现；`contracts/` 改动必须过 `check-contracts`。
2. **每次提交门禁**：`just check`（docs/layout/contracts/components/go/desktop typecheck+vitest）；涉及打包改 `scripts/` 需 `package`/`release-check` 本地验证；隐藏 smoke 不得弹可见窗口（`--hidden`/`windowsHide`），测后清理进程；不 commit/push 除非 leader 指示。
3. **受保护组件**：新增 shadcn/AI Elements 组件必须走官方 CLI 并重建 `components.lock.json`（`node scripts/check-components.mjs --write`）；不手改 `components/ui/**`；`Attachment`/`Command`/`Progress` 等已装或按 CLI 添加。
4. **依赖新增需理由**：`electron-updater`（官方更新客户端）；relay 如需 WebSocket 库需说明（Go 标准库无 WS；优先官方/成熟库）；iOS 用系统框架不引三方。
5. **文档同步**：每项特性 PR 更新 `contracts/`、`docs/`（release/tech-design/roadmap/status/runbooks）；旧结论只在源文件改，不留两处半截。
6. **ADR 清单**：ADR-0026 启用应用内自动更新（feed/资产/签名限制，替代 M1「不做更新」决定）；ADR-0027 relay 协议/配对鉴权/盲中继与部署、iOS 分发；ADR-0028（如采纳）桌面远端偏好与关闭到托盘默认行为。

## 7. 风险与待确认（拍板项）

### 7.1 已拍板决策（leader 2026-12-23，全部写入本计划）

| # | 决策 | 落地要点 |
| --- | --- | --- |
| 1 | **关闭窗口默认最小化到托盘** | 托盘菜单：打开 / 未读 / 退出；Settings「关闭窗口时退出 odela」开关（默认关）；Linux 无托盘降级为正常退出并隐藏托盘项；macOS 关窗隐藏不退出（Dock/⌘Q）。 |
| 2 | **头像：颜色 + 5 个 blob 图案** | `bots.suggest/create/update` 带 `avatar`（shape 0–4）；**不做**自定义图片上传（列后续）。 |
| 3 | **Bot 改名只改显示名** | 仅改 `meta.name`；`id`/`workspace`/`hc` 终端不变，UI 明示；名字合法且唯一，冲突返回 `-32602`；引用解析保持 id 优先、name 兜底。 |
| 4 | **relay/iOS：代码 + 本地 e2e + CI 构建都做** | 公网域名/TLS 与 iOS TestFlight/真机签名需用户提供服务器与 Apple 开发者账号；未提供时 relay 只做本地/自托管可配 URL，iOS 只做模拟器/自签 CI 验证并在清单列明待用户输入。 |
| 5 | **自动更新：启动自动检查 + 静默下载 + 提示重启** | 不强制重启；Settings 有自动检查开关 + 手动检查 + 进度/错误/重试；mac ad-hoc 无法 `quitAndInstall` 时显示「前往下载页」。 |
| 6 | **附件：≤20MB/文件、≤10 个/消息、不做流式** | 存储由 daemon 管；CLI/MCP 收路径由 daemon 复制归档；类型白名单、安全文件名、路径越界校验。 |
| 7 | **契约/存储先落文档/ADR** | unread（last_read 游标/`read.json` 或 meta；`unread_count` 计数定义写清）、attachments 元数据/RPC/事件、`bots.update`/avatar/search RPC、config 与桌面本地设置边界（通知/自动更新开关/关窗行为默认放 desktop 本地设置 `preferences.json`，architect 复核）先写进契约/ADR 再实现。 |

**仅剩开放项（低风险，不阻塞 Wave1）**：桌面「开机自启」是否纳入 R2（建议本轮不做进必选或默认关；待 leader 一句话确认）；其余技术命名见 §7.2。

### 7.2 技术/架构（architect 定稿）
- 未读游标存储位置与 RPC/事件命名；`unread_count` 定义（`role=bot`，是否含 question/system 按 leader 决策 #7 写清）；桌面偏好 `preferences.json` 具体字段（通知/自动更新/关窗/快捷键/自启）。
- 附件传输方式（sourcePath 复制 vs RPC 字节；daemon 读桌面路径的信任边界）、`attachments.read` 返回形态、Bot 侧附件路径与 `hc send` 文本提示格式。
- 头像字段 schema 与旧数据派生；编辑重名错误码；`bots.update` 与 `listing` 解析顺序。
- 搜索 RPC schema/排序/截断（是否需索引）。
- updater provider（generic latest/download vs github）、`publish` 配置、mac zip/blockmap 生成细节、electron-builder 版本兼容、`app-update.yml` 内容、更新源可达性（GitHub release latest 重定向/限速）、未签名校验行为。
- relay 协议/鉴权/依赖/部署形态、core outbound 连接、远程白名单；iOS 工程形态/最低系统版本/CI xcodebuild 步骤；relay 部署域名与 Apple 账号待用户输入（决策 #4）。

### 7.3 风险
- **macOS 自动更新受限**：ad-hoc 未公证无法真正静默更新；需按 `manual-required` 回退下载页，直到引入 Developer ID 签名/公证（本计划不含签名密钥）。
- **Windows/Linux 未签名**：更新可运行但 SmartScreen/安全提示仍在。
- **发布资产/流程耦合**：`release-check`/`release.yml` 与打包矩阵改动需三平台验证（mac runner 依赖 Xcode 26/icon.icon 现有流程）；本地 Windows 只能验证 win 平台打包；relay 公网部署/域名/TLS 需用户提供。
- **iOS 验证环境**：Windows 本机无法编译/模拟器；依赖 macOS CI runner；真机/TestFlight 需用户 Apple 开发者账号（无账号只做模拟器/自签 CI 验证）。
- **组件政策**：附件/搜索/进度条若引入新 shadcn 组件须走 CLI + lock；不手搓。
- **测试与隐藏窗口**：新增 smoke/e2e 必须隐藏运行、清理进程，避免再出现可见窗口干扰。
- **契约漂移**：多 track 并行易冲突 → 先落契约/类型，Go/desktop/shared 对齐测试，小 PR。
- **relay 安全**：公网中继需严格鉴权/限流/日志脱敏；不存消息正文/token 明文；配对码一次性 + 设备可撤销。
- **范围膨胀**：R2 功能多，按 Wave 拆小 PR；open item（开机自启等）不阻塞无关 track。

## 8. 验收矩阵（出口）

### 8.1 R2（体验补齐）出口
- [ ] 未读/已读：多 Bot 场景计数、标读、重启保持、CLI 一致、不计 system/user。
- [ ] 通知：失焦弹、合并节流、点击聚焦+选中+标读、开关与权限降级。
- [ ] 托盘/窗口/快捷键/单实例（+ 若确认自启）：默认关闭到托盘、Settings「关闭窗口时退出 odela」开关、托盘退出、快捷键显示/隐藏、第二实例聚焦、Linux 无托盘降级。
- [ ] 附件：选图/文件发送、多附件、Bot 侧附件、question 附件、预览/打开、失败重试、上限/非法名、删除 Bot 清理、重启后可见。
- [ ] 头像/编辑：新建 5 图案 + 8 色可选、编辑改名/色/图案实时生效、workspace 不变提示、非法输入字段错误、旧数据兼容。
- [ ] 搜索：Bot/消息命中、片段、无结果、点击定位消息并高亮、防抖/键盘操作。
- [ ] 错误/重试细节 + U1–U21 回归（隐藏 smoke、Tab 焦点无壳、窄窗 860×600、reduced-motion、无 console error）。
- [ ] `just check` 全绿；契约/文档/examples 同步；check-components 通过（如需新组件走 CLI）。

### 8.2 R2-U（自动更新）出口
- [ ] `electron-builder.yml`/`electron-updater`/`publish`/NSIS blockmap/mac zip/linux AppImage 配置齐；`package.mjs` 产物含 `latest*.yml`+`.blockmap`（+mac zip）；`just package -- --platform windows/amd64` 本地验证通过；`release-check.mjs` 新规则通过（三平台矩阵由 CI 验证）。
- [ ] `release.yml`：三平台 package 上传 updater 元数据；publish 汇总并发布到 `suj1e/odela-releases`；资产数/校验/版本一致性校验通过；release notes 含自动更新与升级说明。
- [ ] Settings 更新分区：版本、检查/下载进度/重启安装/失败重试/前往下载页、自动检查开关；启动静默检查不阻塞；`manual-required` 在 mac 降级路径正确；无假状态。
- [ ] 失败/断网/404 不崩、可重试；退出时自动安装（若启用）不丢数据。
- [ ] `docs/release.md` + ADR 更新，M1 旧决定标注为历史。

### 8.3 R3（验收固化）出口
- [ ] 真实模型自主调用 odela MCP/skill 的手测记录可复现（步骤/证据/失败排查）。
- [ ] 真实 desktop↔daemon 隐藏 smoke 纳入 `just`（不弹可见窗口、测后无进程残留），覆盖窄窗/焦点/重连/通知/附件/未读/搜索/编辑/更新状态机。
- [ ] `just e2e-m1` 扩展 M2 能力并通过；`local-acceptance.md`、`release.md`、`tech-design.md` 更新。

### 8.4 R4（relay + iOS）出口
- [ ] relay 服务：配对/鉴权/路由/心跳/限流/重连/日志脱敏单测与本地/部署联调。
- [ ] 桌面「移动端连接」：开启远程、二维码/配对码、设备列表撤销、状态展示。
- [ ] iOS：配对、Bot 列表/未读、对话流（气泡/system/QuestionCard/附件查看）、发送、回答、重连、设置；macOS CI 构建/单测通过（真机/TestFlight 依用户 Apple 账号，决策 #4）。
- [ ] 全链路验收（远程/跨网络模拟）：消息落盘 + hc send + 事件推送 + 回答回流；失效 token/未配对/管理 RPC 被拒。
- [ ] 文档：`contracts/relay/`、ADR、`apps/relay`/`apps/mobile` README、部署说明。

### 8.5 全产品发布前走查
- U1–U21 全通过 + R2/R2-U/R4 验收 + 手测记录齐全 + `just check`/`build`/`package`/`release-check` 绿 + 隐藏 smoke 无可见窗口/无残留进程 + 发布 notes 更新。

## 9. 文档更新清单（随实施同步）

- `docs/plans/odela-full-product-plan.md`（本文件）→ `docs/README.md` 索引登记。
- `docs/roadmap.md`：M2/自动更新/relay+iOS 状态从「未开始」改为计划/进行中；`docs/status.md` 同步当前阶段。
- `docs/scope.md`：应用边界更新（mobile/relay 进入 R4 重建；新增自动更新通道与移动端远程访问范围；按规则先 ADR）。
- `docs/tech-design.md` + `docs/plans/odela-tech-design.md`：附件/未读/头像/搜索/autoupdater/relay 架构与模块边界。
- `docs/decisions/`：ADR-0026 自动更新、ADR-0027 relay+iOS（+可选 0028 桌面偏好/托盘）。
- `contracts/`：各 schema/openrpc/examples 与 `contracts/README.md`；relay 契约。
- `docs/release.md`：自动更新与发布资产；`docs/runbooks/`：local-acceptance / rollback / incident 补充；`apps/*/README.md` 更新。
- `options` 变更同步 `AGENTS.md` 中「M1 不引入 PixiJS/托盘」等条款（如与本计划冲突，按源改）。

---

*注：本文件为草案，技术细节以 architect 方案与 `contracts/` 定稿为准；拍板项（§7.1）确认后本文与 roadmap/status 同步更新。*
