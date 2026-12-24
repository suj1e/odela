# desktop

odela 桌面客户端（Electron 45 + electron-vite + React 19 + TypeScript + Tailwind CSS 4）：左栏 Bot 列表/搜索 + 右栏对话流 / QuestionCard / Composer / 附件 / 头像编辑 / Settings（偏好 + 自动更新）；数据全部来自本地 daemon（JSON-RPC 2.0 + NDJSON 事件流）与主进程窄 IPC。

## 结构

- `src/main/`：窗口（原生 frame，min 860×600）、`desktop-runtime.ts` 运行时装配、`daemon-*`（socket/JSON-RPC/事件重连/严格契约解析/自动拉起 odelad）、`ipc.ts` + `ipc-args.ts`（窄 IPC 与参数校验）、`preferences.ts`（`userData/preferences.json` 原子写/损坏回退）、`tray.ts` + `tray-menu.ts`、`shortcuts.ts`、`single-instance.ts`、`notifications.ts`（系统通知/2s 合并/5s 窗口）、`attachments-service.ts` + `attachment-protocol.ts`（`attachments.import/read/discard`、`odela-attachment://`、临时副本打开/定位）、`updater/`（`electron-updater` 状态机/平台能力/日志）、`app-icon.ts`（旧图标资源）。
- `src/preload/index.ts`：只暴露 `window.odela` 窄 `contextBridge` 接口（固定通道，无任意 invoke/Node/路径）。
- `src/renderer/src/`：React UI（`App.tsx`、`features/**`、`state/**`、`bridge/**`）；`components/ui/**`、`lib/utils.ts`、`hooks/use-mobile.ts` 为 shadcn/ui 受保护生成文件。
- `src/shared/`：按 `contracts/{openrpc.json,schemas,examples}` 手工对齐的 M2 协议类型与常量（`preferences.ts`、`updater.ts`、`protocol.test.ts` / `daemon-wire.test.ts` 严格校验）。
- `scripts/smoke.mjs` + `smoke-*.mjs`：隐藏窗口（`--hidden`/`ODELA_SMOKE_HIDDEN=1`）+ 临时 M2 mock daemon 冒烟/截图；不进产品包。
- `components.lock.json`：受保护组件 sha256 清单（31 文件），由仓库根 `node scripts/check-components.mjs --write` 生成，`node scripts/check-components.mjs` 校验。
- `resources/`：沿用 main 分支旧应用图标（`icon.ico`、`icon.icns`、`icon.png`、`icon-linux.png`、`icon-mac.png`、`icon.icon/`）；`src/renderer/src/assets/odela-icon.png` 同步恢复。

## R2/M2 + 自动更新能力

- **偏好/窗口/托盘/快捷键/单实例（ADR-0028）**：`userData/preferences.json` 版本 1 五个字段 `closeToTray`（默认 true）/`notificationsEnabled`/`globalShortcutEnabled`/`autoCheckUpdates`/`showBotInHerdrApp`（默认 true；无 `launchAtLogin`/`quitOnClose`）；主进程单写者原子写、损坏回退默认；`requestSingleInstanceLock` 二次启动聚焦；Tray 复用旧图标，菜单包含显示/隐藏、未读数量、设置、检查/重启更新、退出；关窗默认最小化托盘（Linux 无托盘降级退出、mac 关闭隐藏可 Dock 恢复、Cmd+Q/托盘退出真正退出）；`CommandOrControl+Shift+O` 显示/隐藏，注册失败提示且可关闭；窗口失焦/隐藏时收到 `role=bot` 新消息且开启通知才发系统通知（标题 Bot 名、正文摘要/question 前缀/纯附件文案，同 Bot 2s 静默合并、最长 5s，点击显示窗口+选中+标读；失败/不支持显式提示）。
- **未读/已读**：Bot `unread_count`/`last_read_message_id`、`messages.markRead`、`bot.unread`；渲染器显示未读 Badge（>99 `99+`，选中行不显示）；窗口聚焦且查看该 Bot 时防抖 200ms 单飞 markRead，选择/新消息/加载/聚焦/通知点击均可触发；重连与重启从 daemon 拉取恢复。
- **附件**：Composer `+` 与 QuestionCard 回复经 Electron dialog 选择多文件（≤10/≤20MB 前置校验），main 调 `attachments.import` 导入，chips 显示上传中/失败重试/移除；发送/回答带附件 id；消息内用受保护 `Attachment/AttachmentGroup` 渲染图片缩略图（`odela-attachment://<botId>/<attachmentId>` 由 main 分块 `attachments.read` 返回，不暴露主机路径）与文件卡（打开/在文件夹显示 via main 临时副本 + `shell`），图片预览 Dialog，失败显示「附件不可用」可重试；`role=system` 用红色 Marker。
- **头像 + 编辑**：`Bot.avatar`（`blob-0..blob-4`）；`BlobAvatar` 按 `color + avatar` 选形状，旧数据缺省按契约 FNV-1a(id) 派生（测试向量 `odela`→`blob-4`）；新建/编辑弹窗 8 色板 + 5 图案选择器，新建/换一个走 `bots.suggest` 返回 avatar；编辑弹窗可改显示名/颜色/图案（调用 `bots.update`，明示目录/hc 终端名不变，重名 `-32602` 字段级提示，成功后列表/头部同步 `bot.updated`）。
- **搜索**：侧栏输入防抖 200ms 调 `search.query`，用 shadcn `Command` 分区显示 Bots / 消息（片段高亮、键盘上下/Enter/点击）；点消息结果调 `messages.context` 载入窗口并 `MessageScroller.scrollToMessage` 定位 + 短暂高亮，失败可重试；空/加载/错误/无结果/清除齐全；不再使用本地过滤 fallback。
- **自动更新（ADR-0026）**：`electron-updater@^6.8.11` 为运行时依赖（`dependencies`）；main `updater/` 状态机 `disabled/idle/checking/not-available/available/downloading/downloaded/manual-required/error`，启动约 5s 自动检查（`autoCheckUpdates` 开关、6h 间隔）、静默下载、`autoInstallOnAppQuit=false`、运行期 `disableDifferentialDownload=true`（Win/Linux），mac ad-hoc 经 `codesign` 检测进入 `manual-required` 仅显示下载页（不伪造成功），Linux AppImage 可写性检测，日志写 `userData/logs/updater.log`；Settings 更新分区展示版本/自动检查开关/手动检查/进度/重启安装确认/重试/下载页/错误文案；托盘菜单同步 downloaded/manual 项；renderer 通过窄 `updater:*` + `updater-state` 事件，不 import electron-updater。
- **herdr-app 可选集成**：`herdr-integration.ts` 只用官方 `herdr-app` CLI：`ls` 检查终端是否已有 pane（已在则幂等跳过）、`do terminal.keep --terminal <ref> --place tab` 把当前各 Bot `terminal_ref` 放入显示、`do terminal.park --terminal <ref>` 仅收回本会话由 odela keep 成功的 terminal；Bot 创建/编辑（terminal_ref 变化）/删除/重连全量刷新/开关切换都会同步；herdr-app 未运行/命令失败静默降级并记录真实状态（`idle/synced/disabled/unavailable/error`），Settings「桌面偏好」开关默认开启并显示状态；不调用 space/tab/pane 关闭或 terminal.kill，不碰用户已有 pane。注意：官方 `terminal.keep` 无 focus/space 参数，放入当前显示的 space；`terminal.park` 仅针对记录的 owned terminal。
- **主题/组件**：`styles.css` 深色 token（背景 #232323、侧栏 #1b1b1b、弹窗 #1e1e1e、气泡 #303030/#f1f1f1、品牌 #3ecf9a）；`app.css` 只放布局变量、细滚动条、reduced-motion、焦点中和（unlayered 覆盖受保护组件 ring，仅自身 1px 边框/淡背景，新增 attachment/command/switch/高亮规则）与侧栏 avatar svg 尺寸；`components/ui` 新增 `attachment/progress/switch/command`（官方 CLI 安装并更新 lock）；图标只用 Lucide。
- **组件 lock 口径**：shadcn preset 基础样式来自 `shadcn/tailwind.css`、`tw-animate-css` 等依赖，由 `pnpm-lock.yaml` 锁定；`styles.css` 是产品主题、`app.css` 是布局/焦点中和，均为非受保护文件。`components.lock.json` 保护 `components/ui/**`、`lib/utils.ts`、`hooks/use-mobile.ts`（31 文件）。
- **依赖说明**：renderer 库（react/radix/lucide/sonner/cmdk/next-themes 等）在 `devDependencies`（Vite 打包进 renderer，不进 asar）；`next-themes` 因受保护 `sonner.tsx` 调 `useTheme` 保留；`electron-updater` 是 main 运行时依赖，必须留在 `dependencies`（electron-builder 随包收集）。

## 命令与验证

```bash
cd apps/desktop
pnpm install
pnpm typecheck   # tsc node + web
pnpm test        # vitest：契约/偏好/托盘菜单/通知/快捷键/附件协议/更新状态机/未读/搜索/头像/编辑/设置等
pnpm build       # electron-vite build
pnpm dev         # Electron 开发模式（需 odelad，或自动拉起）
pnpm smoke       # 隐藏窗口 + 临时 M2 mock daemon -> out/smoke/*.png
pnpm package     # 交给 scripts/package.mjs（release worker）
```

仓库根：`node scripts/check-contracts.mjs`、`node scripts/check-components.mjs`、`node scripts/check-layout.mjs`、`node scripts/check-docs.mjs`、`just check`。`justfile` 已含 `check-components`/`check-desktop`/`build-desktop`/`test-desktop`/`dev-desktop`；`smoke-desktop` 可接 `node apps/desktop/scripts/smoke.mjs`（隐藏窗口，不弹可见窗口；截图输出 `apps/desktop/out/smoke/`：`01-odela-question.png`、`02-search-results.png`、`03-search-jump.png`、`04-new-bot.png`、`05-edit-bot.png`、`06-image-preview.png`、`07-settings.png`、`07a-settings-herdr.png`、`07b-settings-update.png`、`08-question-answered.png`、`09-delete-confirm.png`）。

## 连接与协议适配

- socket 端点：`ODELA_SOCKET` > Unix `<ODELA_HOME>/odela.sock`（`ODELA_HOME` 默认 `~/.odela`）/ Windows `\\.\pipe\odela`。
- 请求连接与 `events.subscribe` 连接独立；断线 500ms 起指数退避重连（上限 5s），连上后全量重拉 `bots.list` 与各 Bot `messages.list`；`messages.sendToBot`/`messages.answer`/`attachments.import` 用 120s 长超时（其余 20s）。
- 仅连接失败（`ECONNREFUSED`/`ENOENT`）触发自动拉起 `odelad serve`：`resources/bin` → 同目录 → PATH，先探活 socket，spawn 显式注入 `ODELA_SOCKET` + `windowsHide:true`；单次 outage 只尝试一次，手动重试重置；失败文案不暴露内部路径。
- 事件按 `contracts/events.md` 裸 NDJSON 解析（`bot.updated`/`bot.unread` 等 6 种）；`daemon-wire.ts` 严格解析 `avatar/unread_count/last_read_message_id/attachments/空 text` 规则，不臆造默认值；`-32010..-32015` 映射中文文案。
- 隐藏验收：`--hidden` 或 `ODELA_SMOKE_HIDDEN=1` 时 BrowserWindow `show:false`/`skipTaskbar` 且 `ready-to-show` 不 show，仍可 CDP 截图；smoke 所有子进程（pnpm/electron/taskkill）带 `windowsHide:true`，使用临时 `APPDATA` 隔离偏好/更新日志，退出清理 Electron 子进程树。

## herdr-app 集成手测

1. 启动 `odelad` 与桌面（默认偏好 `showBotInHerdrApp: true`），并确保 herdr-app 窗口已运行（不要用裸 `herdr-app` 启动/抬升窗口；验证前用 `herdr-app ls` 只读查看现状）。
2. 打开 Settings → 桌面偏好：确认「在 herdr-app 中显示 Bot 终端」默认开启，状态显示真实同步结果（如「已同步到 herdr-app：N 个 Bot 终端」）。
3. 用 `herdr-app ls` 检查每个 Bot 的 `terminal_ref` 是否以标签页形式出现（`terminal.keep --place tab`）；已存在的 pane 不会被重复放入或改动。
4. 新建/删除 Bot 或 daemon 重拉导致 terminal_ref 变化后：新建/变更的终端会重新放入；被删除/替换且由 odela 放入的终端会通过 `terminal.park` 收回（仅记录的 owned terminal，不动用户其它 space/tab/pane）。
5. 关闭开关：Settings 显示已关闭；由 odela 放入的显示被 park；Bot 终端/daemon 继续运行。重新开启会再次同步。
6. 不启动 herdr-app 或临时设置 `HERDR_APP_HOME` 指向空目录：Settings 显示「herdr-app 未运行或不可用」，桌面聊天/附件/更新等功能不受影响（静默降级、不启动可见窗口）。
7. 限制：官方 `terminal.keep` 无 focus/space 参数，会把新标签放入当前显示的 herdr-app space，可能切换当前显示标签；odela 不主动调用 `space.select`/`pane.focus`，也不关闭用户 pane。
