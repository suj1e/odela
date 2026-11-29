# desktop

## 职责边界

- Electron 桌面客户端，运行在 macOS 12+、Windows 10/11、Linux（x64/arm64）。
- 技术栈：Electron 45 + electron-vite 6 + React 19.3 + TypeScript；Tailwind CSS 4；shadcn/ui（new-york，Radix）；Motion 14；pnpm 11。
- 负责桌面交互与本地能力：窗口、菜单、托盘（后续）、文件、通知、更新入口。
- core 持有 session 与 harness 进程；desktop 走本地 IPC，不直接连 harness。
- 启动时探测并拉起 core，窗口关闭不结束 core；core IPC 见 [ADR-0006](../decisions/0006-core-host-and-ipc.md)。
- CLI 控制面由 Electron main 提供；CLI 见 [ADR-0005](../decisions/0005-cli-control-plane.md)。
- relay 只服务 mobile（M2）。

## 进程模型

| 进程 / 目录 | 负责 | 禁止 |
| --- | --- | --- |
| `src/main` | 窗口、菜单、core 客户端、renderer IPC 转发、控制 socket、browser 宿主、文件服务、更新 | 不写 React 组件；不把 token 交给 renderer |
| `src/preload` | 窄 `contextBridge`，把指定 IPC 方法暴露给 renderer | 不暴露任意 `invoke(channel)`；不写业务逻辑 |
| `src/renderer` | React UI、布局、本地 UI 状态 | 不 import Node / Electron / main 源码；不读文件系统 |
| `src/utility` | 终端等隔离 Node 进程（`node-pty`） | 不承载 UI；不持有 core token |
| `src/shared` | 生成的协议类型、共享 IPC 类型与常量 | 不放逻辑 |

- 令牌只在 main 与 core 之间流转；renderer 只看到 workspace 数据。
- main 负责把 workspace 事件转成 renderer 可消费的 IPC 消息；renderer 不直接连 core。
- main 的 control server 与 core IPC 是两套 socket，权限与生命周期独立。

## UI 形态

- shell + 内置 panes：shell 管布局、命令总线、焦点与生命周期；chat、browser、files、terminal 是内置 pane，subagents 是按需 surface。
- 三列布局：左侧栏、chat、右侧 dock；Chat 顶栏只有左侧栏 toggle、居中标题、右侧栏 toggle，不放大状态点或 `...`。
- 文件树图标使用官方 `vscode-icons`：`vscode-icons-js` 只做文件/目录到图标名的映射，`@iconify-json/vscode-icons` 提供图标数据，`@iconify/react` 渲染；lucide 只做通用动作图标，不维护手写扩展名映射。
- 语言识别、字节/相对时间格式化和下载文件名清洗分别使用 CodeMirror language-data、pretty-bytes/Intl、filenamify；文件树图标数据和右侧 pane 按需加载；见 ADR-0010。
- 左侧栏：`Agents` / `Projects` 使用 shadcn `ToggleGroup`；`Agents` 按 OSC 7501 的 `Working` / `Blocked` / `Done` / `Idle` / `Error` 分组，`Projects` 按 workspace 目录分组；行状态用圆点，OMP/Pi 用官方品牌图形。
- 右侧 dock：一条 tab strip + 一个 active surface，工具以实例名显示；`+` 只列未打开的 surface，`...` 提供 tab 操作，支持最大化/还原和宽度拖拽；关闭 tab 只隐藏 pane。当前是右侧 dock，不声称四向 docking 已完成。
- 右侧 dock 默认约 workspace 的 55%，最小 360px、最大 70%，由 shadcn `ResizablePanelGroup` 管理；窄于 960px 改为右侧 sheet。
- 组件来源、AI Elements 完整安装、受保护目录、禁止手改与 hash 校验见 [design/component-policy.md](../design/component-policy.md)；布局和交互见 [design/ui-ux-standard.md](../design/ui-ux-standard.md)。
- AI 界面：Chat、Message、Prompt Input、Context、Reasoning、Chain of Thought、Tool、Plan、Queue、Subagent、Checkpoint、Sources、Inline Citation、Stack Trace、Test Results、Suggestion 等 patterns 已接入；其余 patterns 使用同一套 shadcn 基础组件 composition。
- session tree/checkpoint：desktop main/preload 暴露 `session.tree` 与 `session.navigate`；checkpoint 条用 Marker + Restore，数据来自 harness session tree。
- workspace 契约新增可选 `message.sources`、`tool.stack`、`tool.testResults`、`session-state.suggestions`；客户端在字段存在时渲染 Sources / Inline Citation / Stack Trace / Test Results / Suggestion。
- composer 是单一 surface；上下文用量使用 AI Elements Context pattern（HoverCard + Progress）放在 composer 工具栏，不在 chat header 另做胶囊。
- composer 的权限控件复用审批 popover；模型与推理分别走 harness 模型目录与 `thinking.set`；不支持模型目录的 harness 回退为手动输入 model id。
- OMP 的 `ask` 表单在 chat 内用 shadcn 表单控件渲染；提交以 `ui.response` 的 `data` 回传 core。
- composer 的 `/` 菜单使用 harness 原生命令目录；工具卡按类别显示终端、文件/diff、搜索、todo、任务、memory 和媒体。
- 界面默认中文；文案、空状态、加载、错误、禁用都要有具体文案。

## Browser pane

- 唯一远程内容面：Electron `WebContentsView`，由 main 创建和管理；renderer 只发显示、隐藏、移动、加载等意图。
- 每个标签页一个 view，只显示当前页；历史、下载记录由 main 持久化。
- 按标准浏览器做：多标签、地址栏、前进/后退/刷新、历史、下载、查找、缩放、页面交互。
- 安全默认：独立 session 分区、`contextIsolation` 开启、`nodeIntegration` 关闭、不加载应用 preload；页面拿不到应用服务、权限或秘密。
- 导航只允许 `http/https`；地址栏输入先在 main 校验；`window.open` 与下载由 main 明确处理。
- 原生视图位于 DOM 之上：全局模态、命令面板、菜单打开时，main 必须隐藏或挂起 browser view；不能靠 CSS `z-index` 覆盖。
- 页面内查找、缩放、截图（`capturePage`）由 main 完成；renderer 只展示结果。
- 缺失或崩溃时只影响该 pane；给出可读错误与重开入口，不退回其他运行模式。

## Terminal pane

- 当前实现：Electron main 持有 `node-pty`，renderer 用 xterm.js；main 转发数据、resize 与 exit。终端 tab strip 用 shadcn `Tabs`，xterm 只负责终端渲染与输入。
- 后续隔离：把 pty 移到 utility process，main 只做监督；接口保持不变。
- 关闭 pane 时结束进程；异常退出给出退出码与原因。
- 终端 I/O 不进 core 的 workspace transcript；需要给 agent 看的内容由 harness 工具产生。

## CLI 控制面

- `odela --skills [--json]` 输出能力清单：参数、权限、app 是否在运行；不需要 app 运行。
- M1 命令：`status`、`pane`、`browser`、`files`；browser 支持 tabs/history、open/navigate/reload/back/forward/find/zoom/click/fill/type/press/snapshot/screenshot/eval/content；详见 ADR-0005。
- CLI 连 Electron main 的用户级本地 socket；0600 token；不开 TCP。
- browser pane 内容按 untrusted 处理；`browser open` 只允许 http/https。
- CLI 不提供 shell 执行、坐标点击或秘密读取。
- 安装器把 CLI 放进 PATH；core 启动 harness 时注入该 PATH，OMP / Pi 可直接 `odela ...`。
- 同一套 handler 以后可注册成 host tools，CLI 与 host tools 不写两遍。

## 状态与数据

- 本地数据放应用数据目录；session 索引与 transcript 缓存可重建；native session 文件是事实源。
- 令牌进系统凭据存储（Electron `safeStorage` 或系统凭据存储），不落配置文件、不进 renderer。
- 与服务端的协议只来自 `contracts/`；TS 类型生成到 `src/shared/protocol`。
- 设置、布局、快捷键、pane 顺序/可见性是普通应用设置。

## 会怎么坏

- core 未启动或崩溃：main 显示断线状态并可重试拉起；session 由 core 恢复。
- browser view 崩溃：只影响该标签页；提供 reload / 关闭。
- 终端进程退出：pane 显示退出码；不影响其他 pane。
- 原生视图与 DOM 层叠：忘记隐藏 view 时会出现遮挡；评审和验收都要覆盖。
- 安装包未签名：macOS Gatekeeper / Windows SmartScreen 警告；不是运行时缺陷。
- 窗口关闭后 desktop 进程退出；session 由 core 继续持有。

## 怎么验证

- `just check`（含 desktop typecheck/test 与退役名称扫描）。
- `pnpm --dir apps/desktop typecheck`、`pnpm --dir apps/desktop test`。
- 启动冒烟：开窗、打开/切换/关闭 pane、退出。
- core 冒烟：desktop 拉起 core、关窗重开 attach、core 重启后恢复 session。
- browser pane 冒烟：打开外部页面、导航、点击/填表、截图、关闭；打开全局模态验证视图被隐藏/挂起。
- files pane 冒烟：打开文件、编辑、保存、看 diff；保存失败有可读错误。
- 需真机跑的平台见 `docs/milestones/m1.md` 的 P1 列表。
