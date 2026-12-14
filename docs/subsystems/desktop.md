# desktop

## 职责边界

- Electron 桌面客户端，运行在 macOS 12+、Windows 10/11、Linux（x64/arm64）。
- 技术栈：Electron 45 + electron-vite 6 + React 19.3 + TypeScript；Tailwind CSS 4；shadcn/ui（radix-vega，Radix）；CSS / WAAPI + PixiJS 效果层；pnpm 11。
- 负责桌面交互与本地能力：窗口、原生菜单（macOS 顶部，Windows/Linux 汉堡弹出）、系统托盘、文件、通知、更新入口。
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
| `src/shared` | 生成的协议类型、共享 IPC 类型与常量 | 不放逻辑 |

- 令牌只在 main 与 core 之间流转；renderer 只看到 workspace 数据。
- main 负责把 workspace 事件转成 renderer 可消费的 IPC 消息；renderer 不直接连 core。
- main 的 control server 与 core IPC 是两套 socket，权限与生命周期独立。
- 诊断开关在 `userData/diagnostics.json`：`mainLog`、`crashDumps`、`chromiumLog`；`ODELA_DIAGNOSTICS=0` 一键关闭，`ODELA_MAIN_LOG` / `ODELA_CRASH_DUMPS` / `ODELA_CHROMIUM_LOG` 可单项覆盖。
- `mainLog` 写 `userData/logs/main.log`：renderer/GPU 退出、unresponsive、did-fail-load、display metrics、power resume/unlock 与窗口状态；renderer 崩溃时自动 reload（60 秒内最多 2 次）。日志只记事件与元数据，不记 URL 路径或用户内容；`just support` 会带上 `logs`。
- `crashDumps` 用 `crashReporter` 在本地保存 dump，不上传；dump 可能含用户内容，不自动进 support。`chromiumLog` 默认关，开启后写 `userData/diagnostics/chromium.log`（Chromium 日志可能含 URL），用于排查 renderer CHECK。

## UI 形态

- shell + 内置 panes：shell 管布局、命令总线、焦点与生命周期；chat、browser、files、terminal 是内置 pane。
- 4 个 layout slot、2 个 column：SidebarTopBar、SidebarContent、WorkspaceTopBar、WorkspaceContent。没有 island、圆角、阴影或 gutter；WorkspaceTopBar 下方、Sidebar / Workspace、Chat / RightPanel 之间都是 1px，统一使用 `--divider`。
- Sidebar 展开时 topbar 与 content 共用 `surface-sidebar`，内部不画线；收起时只保留 topbar，背景与 WorkspaceTopBar 一致，横线贯通整行，WorkspaceContent 使用整行宽度。
- 顶栏 44px：两个 topbar 共用 `ChromeBar` 的高度、中心线、padding 和拖拽规则；SidebarTopBar 放菜单和侧栏 toggle，WorkspaceTopBar 放会话标题（靠左）、右侧栏 toggle，并按平台留出原生窗口控制安全区。macOS 原生 traffic lights 与该行垂直居中；全屏时收起这些安全区。chat 没有独立 header。
- 背景只有 Sidebar / Workspace 两个 column。WorkspaceTopBar 透明；所有右侧 dock tab、Settings、Dialog、Sheet、Popover、Composer 和 onboarding 面板复用 Workspace material（`surface-control` 是别名）；Browser 原生网页是唯一无法控制的内容例外。页面不再写裸背景 token。
- composer 在 chat 内，不另套卡片；browser 的 `WebContentsView` 跟随 workspace 内容区，native bounds 随内容区收窄。设置等大型 modal 仍使用 modal surface。
- 文件树图标使用官方 `vscode-icons`：`vscode-icons-js` 只做文件/目录到图标名的映射，`@iconify-json/vscode-icons` 提供图标数据，`@iconify/react` 渲染；lucide 只做通用动作图标，不维护手写扩展名映射。
- 语言识别、字节/相对时间格式化和下载文件名清洗分别使用 CodeMirror language-data、pretty-bytes/Intl、filenamify；文件树图标数据和右侧 pane 按需加载；见 ADR-0010。
- 左侧栏：固定动作区是 `New session`、`Plugins`，下方用 `PROJECTS / 项目` 标签分隔，不加分割线；项目按 workspace 目录分组，支持拖动排序和 `Pin to top`，顺序持久化到设置。文件夹头显示 Folder / FolderOpen、目录名、置顶 Pin 和项目管理菜单；拖拽柄 hover/focus 显示。会话行只显示状态点、harness 图标和标题；working 时右侧操作槽显示转圈，hover/focus 切回会话菜单。右侧操作槽统一 24×24，hover 用 `state-hover`、选中用 `state-active`。
- `Plugins` 打开完整插件目录页；页面按 manifest 的 `category` 分组，显示 `description` 与 `icon`（缺省用 monogram），提供搜索、状态筛选、启用开关、更新/回滚/卸载菜单和独立安装 dialog。右侧面板与通知入口在该页隐藏。
- 会话按 cwd 分组；文件名用目录名，完整路径放 tooltip；项目管理菜单保留 Add session / Remove folder。
- 会话行菜单：Rename / Fork session / Archive / Remove，以及 Session details、Export as HTML、Copy last reply；Fork session 调 `session.fork`（无 entryId），core 用 Pi `clone`；Session details 用 Dialog，导出走系统保存对话框。
- 从空白 tab 打开工具时，已打开则跳转，未打开则原地替换当前空白 tab，不额外新增；Files 重新激活时自动刷新（含 Changes 视图）；插件通过 Tab contribution 注册多实例 tab，文件链接/文件树按路径匹配 contribution，同路径聚焦已有 tab；关闭最后一个 tab 关闭右侧 dock；Browser / Terminal 保持页面或终端状态不重载。
- Files 的 Changes 视图：右栏只显示整栏文件清单；点击文件打开居中 shadcn `Dialog`，支持上一个/下一个、自动换行、全部/已暂存切换；窄右栏不做列表 + diff 双栏。
- 右侧 dock：所有标签页（含多个空白新标签页）在同一条隐藏滚动条的横向滚动行里；每个 tab 占固定 148×34px 槽位，切换不移动其他 tab，相邻 tab 间最多 1px 分隔线；超长标题省略，hover 通过 title 显示完整标题、surface 类型和快捷键；active tab 使用 4px 圆角矩形（边框/背景/右侧 pin 和关闭），quiet tab 无背景、只显示 muted 图标和标题，hover 时显示 pin/关闭；pin 后把 tab 移到已 pin 组末尾；`+` 紧贴最后一个 tab，每次追加一个新的空白标签页并激活；最后一个普通 tab 关闭时原地替换为新空白 tab，右栏保持打开；关闭最后一个 tab（含普通/文件/插件 tab）直接关闭右侧 dock，不创建空白 tab；File/插件 tab 支持多实例、未保存关闭确认；支持最大化/还原和宽度拖拽。最大化保留 sidebar，只隐藏 chat。当前是右侧 dock，不声称四向 docking 已完成。
- 展开时布局采用嵌套 `ResizablePanelGroup`：外层 sidebar + workspace，内层 chat + 右侧 dock；收起时用顶栏行 + 全宽 content 的两个 slot，不再保留 sidebar 列。右侧展开/收起/拖拽只改变内层 chat 宽度，不重排 sidebar。sidebar 默认约 16%、最小 220px、最大 360px；chat 默认 60%、右栏默认 40%（均相对 workspace）；窄于 960px 改为右侧 sheet。
- 组件来源、AI Elements 完整安装、受保护目录、禁止手改与 hash 校验见 [design/component-policy.md](../design/component-policy.md)；布局和交互见 [design/ui-ux-standard.md](../design/ui-ux-standard.md)。
- AI 界面：Chat、Message、Prompt Input、Context、Reasoning、Chain of Thought、Tool、Plan、Queue、Sources、Inline Citation、Stack Trace、Test Results、Suggestion 等 patterns 已接入；其余 patterns 使用同一套 shadcn 基础组件 composition。
- session tree/checkpoint：main/preload 暴露 `session.tree` / `session.navigate`；当前没有 tree/checkpoint UI，`get_tree` 只用于 compaction timeline；`session.fork` 只做标准会话 clone，不暴露消息级 fork。
- workspace 契约新增可选 `message.sources`、`tool.stack`、`tool.testResults`、`session-state.suggestions`；客户端在字段存在时渲染 Sources / Inline Citation / Stack Trace / Test Results / Suggestion。
- composer 使用 `surface-control`；上下文用量使用 10 段 Context 分段条 trigger + 居中 Context Dialog（620px）。Dialog 头部是 used/limit 与模型/effort，中部是点阵 Radial/Bars composition 图与分类列表（hover 联动），底部是 latest turn / session total 两列真实 token 明细。Pi 无 composition 时只显示真实 used/free 环和 Used/Free 列表，不补分类；Canvas `aria-hidden`，列表是数据源，reduced motion 静态。
- composer 不提供审批模式控件；审批/压缩策略由 harness 拥有。模型选择只有一个紧凑 Popover：搜索、全部过滤模型滚动列表、底部固定推理滑块；触发器 28px，显示模型名与文字等级，不显示上下文窗口。推理滑块圆钮内部为随档位变化的星核/双轨道 Canvas，档位切换有阻尼弹簧，拖动拉伸轨道，最高档坍缩为微型光子环；外层拖尾与高挡位爆发仍由轨道 Canvas 负责。写 `model.set` / `thinking.set`；不支持模型目录的 harness 回退为手动输入 model id。
- Pi extension 的 `select` / `confirm` / `input` / `editor` 在 chat 内用 `UiRequestCard` 渲染；回答以 `ui.response` 回传 core。`/compact` 是客户端 slash，直接调 core `session.compact`；自动重试由 `retry.updated` 驱动 composer 上方 RetryBar，Stop 发 `session.control abort-retry`。
- composer 的 `/` 菜单使用 harness 原生命令目录；工具卡按类别显示终端、文件/diff、搜索、todo、任务、memory 和媒体。
- 界面支持中文 / English，默认英文；语言在设置中切换并持久化，主进程和渲染进程同步；文案、空状态、加载、错误、禁用都要有具体文案。
- 设置页分三类：应用（常规、外观、通知、快捷键）、智能体（Agents）、系统（远程访问、更新）；外观保留工具折叠（`groupResearch`，默认开启）；设置弹窗固定 820×660，只通过 X、Esc 或点击遮罩关闭，页脚 Done 按钮与重置区已删除；不再提供右下角 resize grip，导航列 184px；不再提供应用内“减少动效”或“紧凑布局”。系统 `prefers-reduced-motion` 仍然生效。
- 设置持久化在 main 进程的 `app.getPath('userData')/settings.json`，原子写、`0o600`、schema 校验；renderer 通过窄 IPC 读写，不使用 localStorage；文件缺失或损坏回默认值。
- 首次启动 onboarding 是全屏两步：Welcome（真实 Pi 状态）→ 内联官方安装 → Open odela。不创建项目或 session；结束后进入空工作台。onboarding 不再覆盖全局背景：它继承 `BackgroundLayer` 与统一 surface system，只保留 onboarding veil；空会话在 native 背景模式下仍可使用 `OceanBackdrop`（Pixi）打水漂。已有用户可在设置 → 更新（About）重新查看。
- 智能体页由 main 扫描 PATH 与常见安装目录，显示 Pi 的真实路径和版本；Install 必须展示官方命令和来源，用户确认后执行官方安装脚本，不自动提权。安装后重新扫描；进程 PATH 未刷新时提示重启。
- 通知由 main 监听 core 事件：`session.updated(status=done)` 和审批类 `ui.requested`。仅在窗口未聚焦时发系统通知；点击通知聚焦窗口并打开对应会话。设置里的开关通过 IPC 同步给 main。
- 外观页的「工具折叠 / Collapse tool calls」（`groupResearch`）默认开启：工具/检索步骤收进「工具调用 / Tool calls」分组；关闭后按顺序内联。Todo、Thinking 不受影响。
- Chat Markdown 表格的展开操作使用居中 Dialog，不使用 Streamdown 的全屏表格浮层。
- Chat 行内数学启用 `singleDollarTextMath`；用户消息用 KaTeX 只渲染公式片段，其余文本保持原样。
- 用户消息底部保留复制；assistant 每轮只在最后一段正文底部显示一个复制（常显，运行中不出现，复制该段正文）；不提供消息编辑按钮。
- composer 空输入按 ArrowUp/ArrowDown 遍历当前会话已发送的用户 prompt 历史，ArrowDown 回到原草稿。
- 会话加载用单环加载器；turn 运行但没有可见输出时，在当前 assistant 消息内容之后（pending-reply 阶段为消息流末尾）只显示一行与工具行同节奏的状态（16px LoaderCircle + 14px muted `Working` 文字 shimmer，等待 350ms 才出现，140ms 淡入淡出），不在流式文本、工具执行或审批等待时重复。
- assistant 文本或 thinking 流式追加时，在最后一段流式文本末尾显示 1.5px 竖线光标；工具/thinking 等待、报错或输出结束后隐藏。
- assistant trace 按 part 顺序渲染，正文在 trace 之后；between-steps 的活动指示器跟在当前消息内容之后，pending-reply 才作为消息流末尾的独立项。
- Assistant 回复完成时，若消息起点不可见则滚到该条 assistant 消息起点；目标包含 thinking/tool 卡片，不只定位正文。
- working 时 composer 用伪元素显示品牌强调色渐变描边 + 呼吸光（单条 1px 描边，不与真实 border 叠加），不使用纯色常亮边框；非运行态聚焦时只用 1px 品牌强调色描边，不再叠加 3px focus ring。

## Chat 附件

- 从文件管理器、桌面或其他应用拖文件进 odela 时，整个 chat pane 是投放区；`ChatDropSurface` 显示 Landing 欢迎页，不需要对准 composer 或虚线卡。
- 外部文件 drop 必须 `preventDefault`，避免 Electron 尝试导航到 `file://`；文件拖到 sidebar/dock 不触发聊天附件。
- 支持图片、PDF、文本/代码，最多 6 个；图片走 `prompt.images`，文本/PDF 由 main 读取并由 desktop 转成 `<file name=...>` 文本块。core / harness 协议没有新增附件类型。
- 文件类型与大小在 renderer 先校验，main 读取时再校验一次；错误显示在对应 chip 上并阻止发送。图片上限 10 MB、文本 512 KB、PDF 25 MB。
- 拖入或选择后先显示可移除 chip；发送成功才清空。`Esc`、Cancel、发送、移除都走同一套状态。
- PDF 文本提取使用 `pdfjs-dist` 在 main 完成；PDF 无可提取文本时明确报错，不发送空附件。
- 行内 `<file>` 块只用于发送给 harness；用户消息、rail preview、composer 历史会剥离块内容，只显示文件名和大小。

## Browser pane

- 唯一远程内容面：Electron `WebContentsView`，由 main 创建和管理；renderer 只发显示、隐藏、移动、加载等意图。
- 每个顶层 Browser tab 对应一个 `WebContentsView` 页面；可以同时存在多个 Browser tab，每个只显示自己的页面，不需要内部 tab strip。
- toolbar 为单行：后退、前进、刷新、地址栏、agent 状态徽标、外部打开。agent 徽标是纯状态；agent 触发 pane 打开或控制已有 Browser tab 时标记该顶层 tab。
- 安全默认：独立 session 分区、`contextIsolation` 开启、`nodeIntegration` 关闭、不加载应用 preload；页面拿不到应用服务、权限或秘密。
- 导航只允许 `http/https`；地址栏输入先在 main 校验；`window.open` 与下载由 main 明确处理。
- 原生视图位于 DOM 之上：全局模态、命令面板、菜单打开时，main 必须隐藏或挂起 browser view；不能靠 CSS `z-index` 覆盖。
- 页面查找、缩放、截图（`capturePage`）能力仍在 main；当前 Browser toolbar 原型按设计图只展示导航、地址栏、agent 状态和外部打开。
- 缺失或崩溃时只影响该 pane；给出可读错误与重开入口，不退回其他运行模式。

## Terminal pane

- 每个顶层 Terminal tab 对应一个 `node-pty` + xterm 实例；可以同时开多个 Terminal tab，无内部 tab strip。main 转发数据、resize 与 exit，关闭顶层 tab 即结束该终端进程。
- 当前 PTY 在 main 的 `TerminalHost`；后续把 pty 移到 utility process，main 只做监督，接口保持不变。
- 关闭 pane 时结束进程；异常退出给出退出码与原因。
- 终端 I/O 不进 core 的 workspace transcript；需要给 agent 看的内容由 harness 工具产生。

## Composer shell (!)

- 在 composer 输入 `!command` 运行 Pi `bash`；`!!command` 透传 `excludeFromContext`，卡片标记 `Excluded`。
- 输出通过 `shell.updated` 流式追加到 transcript 底部的 `ShellRunCard`；最终 response 提供 exit code、cancelled、truncated、fullOutputPath。
- 一次只跑一条；Stop 调 `abort_bash`；非交互式，不支持 stdin 或交互程序。
- 命令和输出不写日志；Pi 的 `bashExecution` 会进入 native session，重连后通过 snapshot `shells` 恢复为历史卡片。不再提供独立 shell 右栏 tab。
- 带附件时拒绝 `!`；harness 没有 `session.shell` 能力时 `!` 按普通文本处理。

## CLI 控制面

- `odela --skills [--json]` 输出能力清单：参数、权限、app 是否在运行；不需要 app 运行。
- M1 命令：`status`、`pane`、`browser`、`files`；browser 支持 tabs/history、open/navigate/reload/back/forward/find/zoom/click/fill/type/press/snapshot/screenshot/eval/content；详见 ADR-0005。
- CLI 连 Electron main 的用户级本地 socket；0600 token；不开 TCP。
- browser pane 内容按 untrusted 处理；`browser open` 只允许 http/https。
- CLI 不提供 shell 执行、坐标点击或秘密读取。
- 安装器把 CLI 放进 PATH；core 启动 harness 时注入该 PATH，Pi 可直接 `odela ...`。
- 同一套 handler 以后可注册成 host tools，CLI 与 host tools 不写两遍。

## 状态与数据

- 本地数据放应用数据目录；session 索引只保存元数据，native session 文件是事实源；窗口获焦时请求 `session.refresh` 对账。
- 令牌进系统凭据存储（Electron `safeStorage` 或系统凭据存储），不落配置文件、不进 renderer。
- 与服务端的协议只来自 `contracts/`；TS 类型生成到 `src/shared/protocol`。
- 设置、布局、快捷键、pane 顺序/可见性是普通应用设置。

## 会怎么坏

- core 未启动或崩溃：main 显示断线状态并可重试拉起；session 由 core 恢复。
- browser view 崩溃：只影响该标签页；提供 reload / 关闭。
- 终端进程退出：pane 显示退出码；不影响其他 pane。
- 原生视图与 DOM 层叠：忘记隐藏 view 时会出现遮挡；评审和验收都要覆盖。
- 安装包未公证：macOS 为 ad-hoc 签名，首次打开需在系统设置放行；Windows SmartScreen 警告；不是运行时缺陷。
- macOS 自动更新需要 Developer ID 签名；ad-hoc 构建只提示新版本并打开下载页，不能应用内安装。
- 窗口关闭后 desktop 进程退出；session 由 core 继续持有。

## 怎么验证

- `just check`（含 desktop typecheck/test 与退役名称扫描）。
- `pnpm --dir apps/desktop typecheck`、`pnpm --dir apps/desktop test`。
- 启动冒烟：开窗、打开/切换/关闭 pane、退出。
- core 冒烟：desktop 拉起 core、关窗重开 attach、core 重启后恢复 session。
- browser pane 冒烟：打开外部页面、导航、点击/填表、截图、关闭；打开全局模态验证视图被隐藏/挂起。
- files pane 冒烟：搜索、打开文件、Markdown/Mermaid 预览与源码切换、相对图片、相对链接、编辑、保存、撤销、图片预览、在文件管理器中显示；保存失败有可读错误。
- 需真机跑的平台见 `docs/milestones/m1.md` 的 P1 列表。
