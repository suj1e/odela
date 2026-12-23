# desktop

odela 桌面客户端（Electron 45 + electron-vite + React 19 + TypeScript + Tailwind CSS 4）：左栏 Bot 列表 + 右栏对话流 / QuestionCard / Composer；数据全部来自本地 daemon（JSON-RPC 2.0 + NDJSON 事件流）。

## 结构

- `src/main/`：窗口（原生 frame，min 860×600）、daemon socket 客户端（`daemon-rpc.ts` / `daemon-events.ts` / `daemon-client.ts`）、契约解析（`daemon-wire.ts`）、自动拉起 odelad（`daemon-launcher.ts`）、窄 IPC（`ipc.ts`）、旧图标加载（`app-icon.ts`）。
- `src/preload/index.ts`：只暴露 `window.odela` 窄 `contextBridge` 接口（无 Node/Electron API 给 renderer）。
- `src/renderer/src/`：React UI（`App.tsx`、`features/**`、`state/**`、`bridge/**`）；`components/ui/**`、`lib/utils.ts`、`hooks/use-mobile.ts` 为 shadcn/ui 受保护生成文件。
- `src/shared/`：按 `contracts/{jsonrpc,events,storage}.md` 手工对齐的协议类型与常量（`protocol.test.ts` / `daemon-wire.test.ts` 校验）。
- `scripts/smoke.mjs` + `scripts/smoke-daemon.mjs`：仅用于 smoke 截图/冒烟的临时 mock daemon（不进产品包）。
- `components.lock.json`：受保护组件 sha256 清单；由仓库根 `node scripts/check-components.mjs --write` 生成，`node scripts/check-components.mjs` 校验。
- `resources/`：沿用 main 分支的旧应用图标（`icon.ico`、`icon.icns`、`icon.png`、`icon-linux.png`、`icon-mac.png`、`icon.icon/`）；`src/renderer/src/assets/odela-icon.png` 同步恢复。

## 组件来源与主题

- 栈：Electron 45 + electron-vite + React 19 + TS + Tailwind CSS 4（ADR-0025）。
- shadcn/ui preset `radix-vega`（official CLI 安装）：Button、Dialog、AlertDialog、Input、Textarea、InputGroup、Field、Label、Badge、Item、Empty、Skeleton、Alert、Separator、Tooltip、ToggleGroup、Sidebar、Spinner、Sonner、MessageScroller/Message/Bubble/Marker（AI Elements chat patterns 的 composition）。
- AI Elements patterns 落在 `features/` 作为 composition（消息行、气泡、日期 Marker、system 消息 Marker、QuestionCard、Drafting 状态）；不采用 CopilotKit / AG-UI。
- 图标只用 `lucide-react`；Bot blob 头像为产品图形（`features/bots/blob-avatar.tsx`），颜色/种子来自 daemon 数据。
- 主题 token 在 `styles.css`（深色单主题：背景 #232323、侧栏 #1b1b1b、弹窗 #1e1e1e、气泡 #303030/#f1f1f1、品牌强调 #3ecf9a）；`app.css` 只放布局变量、细滚动条、`prefers-reduced-motion` 与焦点中和规则（unlayered 覆盖受保护组件的 ring，仅保留控件自身 1px 边框/淡背景），并修正侧栏内 `[data-blob-avatar] svg` 尺寸（受保护 `SidebarMenuButton` 有 `[&_svg]:size-4`）。
- 组件 lock 口径：shadcn preset 基础样式来自 `shadcn/tailwind.css`、`tw-animate-css` 等依赖，由 `pnpm-lock.yaml` 锁定；`styles.css` 是产品主题 token，`app.css` 是布局/焦点中和，均为非受保护应用文件。`components.lock.json` 保护 `components/ui/**`、`lib/utils.ts`、`hooks/use-mobile.ts`（及后续官方 hooks/高亮 lib）。
- Bot blob 头像（`features/bots/blob-avatar.tsx`）是产品自有插画而非 UI primitive：由 Bot `id` 的确定性 FNV-1a 哈希选出 5 个 blob 路径/旋转/眼睛间距，`color` 取 daemon 的 Bot 配色；`data-blob-avatar` 供布局样式定位。
- `next-themes` 仅因受保护 `components/ui/sonner.tsx` 调 `useTheme` 而保留（`App` 包一层 `ThemeProvider` 固定深色）；不引入第二套主题/组件库。
- 状态：`working` 仅在对话区显示 Drafting（`role=status`），列表行尾显示品牌色小点 + sr-only「Drafting」；`blocked`/`error` 在列表行尾显示 `Badge variant="destructive"`「已阻塞」/「出错」；`idle`/`done`/`null` 无任何指示。
- 弹窗与写入数据：`config.get`（Settings 真值）、`bots.suggest`（新建弹窗随机名/色/目录预览）、`bots.create`/`bots.delete`、`messages.sendToBot`/`messages.answer`；`role=system` 消息以红色 Marker 呈现；-32006 等冲突刷新时间线并提示；新建/删除提交中忽略 Esc/遮罩关闭。
- 版本号：`resolveProductVersion` 打包态用 `app.getVersion()`，开发态读 `apps/desktop/package.json`（不显示 Electron 版本）。

## 命令

```bash
cd apps/desktop
pnpm install
pnpm typecheck   # tsc node + web
pnpm test        # vitest（protocol/reducer/store/时间线/组件/严格解析）
pnpm build       # electron-vite build（out/main, out/preload, out/renderer）
pnpm dev         # Electron 开发模式（需 odelad 在运行，或自动拉起）
pnpm smoke       # node scripts/smoke.mjs -> out/smoke/*.png（隐藏窗口 + 临时 mock daemon，不弹可见窗口）
pnpm package     # electron-vite build && electron-builder（release worker 统一管理打包配置）
```

仓库根：`node scripts/check-layout.mjs`、`node scripts/check-docs.mjs`、`node scripts/check-components.mjs`。`justfile` 已有 `check-components`/`check-desktop`/`dev-desktop`/`build-desktop`/`test-desktop`；`smoke-desktop` 仍占位，可接 `node apps/desktop/scripts/smoke.mjs`（隐藏窗口，截图输出 `apps/desktop/out/smoke/`）。

## 连接与协议适配

- socket 端点：`ODELA_SOCKET` > Unix `<ODELA_HOME>/odela.sock`（`ODELA_HOME` 默认 `~/.odela`）/ Windows `\\.\pipe\odela`（`src/main/daemon-endpoint.ts`）。
- 请求连接与 `events.subscribe` 连接分开；断线按 500ms 起指数退避重连（上限 5s），重连/重订阅成功后 renderer 重新拉取 `bots.list` 与每个 Bot 的 `messages.list`。
- 连接失败（`ECONNREFUSED`/`ENOENT`）时按需自动拉起 `odelad serve`：优先 `resources/bin/odelad[.exe]`，再应用同目录、PATH；spawn 前探活 socket，显式注入 `ODELA_SOCKET` 且 `windowsHide:true`，启动后短轮询等待；单次 outage 只尝试一次，手动「重试/立即重试」重置后允许再次尝试。
- 隐藏验收：`--hidden` 或 `ODELA_SMOKE_HIDDEN=1` 时 BrowserWindow `show:false`/`skipTaskbar` 且 `ready-to-show` 不 show，仍可 CDP 截图；默认正常启动仍显示原生窗口。smoke 所有子进程（pnpm/electron/taskkill）都带 `windowsHide:true`，退出时清理 Electron 子进程树。
- `events.subscribe` 后续行为 `contracts/events.md` 的裸 NDJSON 事件（`type` 字段，无 JSON-RPC 信封）；`daemon-wire.ts` 严格解析字段，不臆造默认值，缺字段/未知状态拒绝。
- 事件 `message.created` 带 `questionId` 时本地标记问题已答；RPC 回答结果 `{question,message,delivered,notice?}` 同样用于回执与 `notice` 系统提示去重。
