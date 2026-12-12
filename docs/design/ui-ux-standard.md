# 桌面 UI/UX 标准

平台级窗口、菜单、右键、选择、外链和系统集成契约见 [`desktop-standard.md`](./desktop-standard.md)。

本页是 odela 桌面端的完整 UI/UX 说明。组件来源、受保护目录和 hash 规则见 [`component-policy.md`](component-policy.md)。旧设计稿、原型和截图已清理，不再作为实现来源。

## 1. 技术底座

| 层 | 选型 |
| --- | --- |
| 运行时 | Electron 45 |
| 构建 | electron-vite 6 + Vite 8 |
| UI | React 19 + TypeScript + Tailwind CSS 4 |
| 基础组件 | shadcn/ui，preset `radix-vega` |
| AI 界面 | AI Elements patterns（页面当前 patterns），以 composition 形式落在 `features/` |
| 图标 | Lucide；Pi 只用官网品牌 SVG |
| 动效 | CSS/Tailwind + `tw-animate-css`；不手写 rAF 动画 |

`apps/desktop/src/renderer/src/components/ui` 是受保护目录，禁止手改；`just check-components` 对照 `apps/desktop/components.lock.json` 的 sha256。

当前 AI Elements 依赖的 17 个基础组件已经安装，preset 支撑文件也已纳入 lock；官方 AI Elements 页面是 patterns，不是 20 个可直接安装的组件文件，pattern 代码在 `features/` 做 composition。

### 字体与排版

- 默认 UI 字体是打包的 Geist，中文走打包的 Noto Sans SC（按 unicode-range 子集加载），代码走 Geist Mono；`System` 保留为本机字体选项。
- 字体只通过 `--font-ui` / `--font-code` 变量应用，不写死 font-family；自定义字体名经过白名单过滤，永远追加 Noto Sans SC 与系统 fallback。
- 字号：聊天正文 14–15px、行高 1.65；中文标签不小于 12px，拉丁小标签 11px + `.06em`；token、耗时、百分比统一 `tabular-nums`。
- 代码连字默认开启，设置关闭后通过 `data-font-ligatures` 生效。
- 界面支持中文 / English，默认英文；用户内容、harness 原文、路径、命令、工具名和品牌名不翻译。
- 换字体不能改变布局骨架：列表、标题、按钮都必须已有 truncate / 换行策略。

### 表面与主题

- 视觉上只有两个背景：`surface-sidebar` 和 `surface-workspace`。`surface-base` 是窗口底，`surface-control` 只是 workspace surface 的语义别名，不是第三种颜色。
- 除左侧 Sidebar 外，所有内容页、tab、设置、Dialog、Sheet、Popover、通知、模型选择、Context Dialog、输入框和 onboarding 面板都使用 `surface-workspace` / `surface-control` 的同一背景；需要浮起的层只增加 shadow/blur，不换颜色。
- light canvas 为 `#f3f0e8`，light surface 为 `#fffdf8`；窗口背景与 browser view 背景必须同步 shell 底色。
- 主题变量在 `apps/desktop/src/renderer/src/styles.css` 定义：`--surface-*`、`--surface-alpha`、`--surface-blur`、`--divider`、`--overlay`、`--state-hover`、`--state-active`、`--border-subtle`、`--border-strong`、`--shadow-raised`、`--terminal-*`。`features/**` 不写背景 hex，也不写裸 `bg-canvas` / `bg-surface` / `bg-background`。
- shadcn 角色映射：`--background`、`--card`、`--sidebar`、`--popover`、`--muted`、`--accent`、`--secondary` 由 surface role 派生；Dialog / Popover / Sheet 等受保护 primitive 通过 `surface-control` 统一映射，不 fork 组件。
- 设置、通知中心、模型选择、Context Dialog、输入框、右栏 tab 和 onboarding 卡片都使用 Workspace material；Composer 不额外铺底色，只保留 border/shadow；不需要再叠一层 sidebar 色。Chat、表格、代码块和 Composer 都透出 Workspace；Browser 原生网页是唯一无法由 CSS 控制的内容例外。代码块不使用 Shiki 自带的黑色背景；无语言 fence 显示 `Plain text`。hover/selected 只用透明 `state-*`。
- 原生标题栏 `setTitleBarOverlay` 和窗口 `backgroundColor` 必须与 shell 底色同步；终端背景使用 `--terminal-background`，浏览器远程内容不强行套主题。
- 以后加主题只换 surface token 包；组件不应感知主题名称，也不应自行决定透明度。
- 交互光标由全局契约统一：可点击控件是 `pointer`，禁用态是 `default`；输入框/终端保持 `text`，分栏与拖拽区保留各自的 resize/grab 光标。不在 feature 中零散写 `cursor-pointer`。
- 键盘焦点只改控件自身的 1px 边框、淡背景或下划线，不在外层再画 3px ring；指针聚焦不显示 focus ring。输入框用现有边框变色表达焦点，Composer 继续用品牌色 hairline。

## 2. 整体布局

```txt
┌ canvas ──────────────────────────────────────────────────────┐
│ 44px topbar                                                  │
│ ┌ surface ───┐  ┌ canvas workspace ────────────────────────┐ │
│ │ menu       │  │ session title       right toggle          │ │
│ │ sidebar    │  ├──────────────────────┬────────────────────┤ │
│ │ New session│  │ chat                 │ right dock         │ │
│ │ Plugins    │  │ no header            │ 58px tabs          │ │
│ │ folders    │  │ transcript           │ active pane        │ │
│ │ sessions   │  │ composer             │                    │ │
│ └────────────┘  └──────────────────────┴────────────────────┘ │
└──────────────────────────────────────────────────────────────┘
```

### 窗口

- 顶部 44px 是原生窗口拖拽区，`-webkit-app-region: drag`；按钮和输入区必须 `no-drag`。
- 顶栏分两段：左侧灰色区域与 sidebar 同宽，放菜单和侧栏开关；右侧 workspace 区域放会话标题、右侧面板开关和原生窗口控制安全区。
- 主界面只有两个 column：sidebar（`surface-sidebar`）和 workspace（`surface-workspace`）。chat 与 right dock 共用 workspace surface，中间只有 1px 分隔线；没有 island、圆角、阴影、gutter。
- 结构线统一为 1px `--divider`：Workspace topbar 底部、Sidebar / Workspace、Chat / RightPanel；Sidebar 展开时 topbar 与 content 之间不画线。没有 1.2px 外沿，也没有透明 handle。
- 原生窗口控制由 Electron 负责：Windows/Linux 右侧留 caption buttons 安全区，macOS 左侧留 traffic lights 安全区；不在 React 里重画最小化/最大化/关闭。
- 设置等大型 modal 使用 `surface-control`；Header、导航、内容只用 1px `--divider`，不设页脚，不拆 island，不叠加内层圆角/边框。
- 设置弹窗固定 820×660，只通过 X、Esc 或点击遮罩关闭，不设完成页脚；不再提供右下角 resize grip 或尺寸记忆；导航列 184px，`Remote access` 不得截断。
- browser pane 的 `WebContentsView` 跟随内容区 native bounds；CSS 不能裁切原生视图的角。
- 窄屏或专注时先收起 right dock，再收起 sidebar，让 chat 保持主宽度；不做四向 docking。
- 右侧 dock 关闭时，聊天列占满 workspace。
- 右侧 dock 最大化时保留 sidebar、隐藏聊天列，dock 占满剩余 workspace；`Restore` 还原。

### 顶层栏

- 高度 44px；SidebarTopBar 与 WorkspaceTopBar 共用 `ChromeBar` 的高度、中心线和 padding，不写页面级顶栏尺寸。
- 左侧：非 macOS 菜单按钮、侧栏 toggle；macOS 留 traffic lights 安全区。
- 右侧：会话标题靠左、右侧栏 toggle；不显示项目名、harness、model 或状态。
- 会话标题必须 truncate；不能挤压右侧窗口控制安全区。
- chat 没有独立 header，内容直接从顶栏下方开始；右侧 dock 仍保留自己的 58px tab strip。
### Composer

- 固定在聊天列底部，独立于右侧 dock 宽度。
- 外层是单一 `InputGroup` surface；输入区、附件、上下文、模型、推理、发送/停止在同一 surface 内。
- 附件使用 `AttachmentGroup` / `Attachment` / `AttachmentMedia` / `AttachmentActions`。
- 上下文使用 `ContextMeter`：10 段 Button trigger（分段进度条，不显示文字）+ 居中 `Dialog`；Dialog 620px，头部显示 used / contextWindow 与模型/推理等级，中部是点阵 composition 图（Radial / Bars 切换 + 分类列表，hover 联动），底部是 Latest turn / Session total 两列真实 token 明细。hover 显示百分比与 token，click 打开 Dialog。
- 模型与推理只打开一个紧凑 `Popover`：顶部搜索、全部模型滚动列表、底部固定离散推理滑块；不再有完整模型 Dialog。模型写 `model.set`，推理写 `thinking.set`。触发器 28px，显示模型名与文字等级，不显示上下文窗口。
- 建议 prompts 使用 `SuggestionsBar`，位于输入框下方；没有数据时不伪造。
- 运行中输入框边缘显示品牌强调色渐变呼吸描边，不使用纯色常亮边框。
- Composer 顶部有可拖拽高度手柄：默认随内容自动增高，拖拽后进入手动高度，双击或 Enter 恢复自动；高度只在当前 session 内记忆。

## 3. 左侧栏

- 宽度由外层 `ResizablePanel` 决定：默认约 16%、最小 220px、最大 360px；顶栏左侧 cap 同步同一宽度。
- 顶部是固定动作区：`New session`、`Plugins`，下方用 10px 大写 `PROJECTS / 项目` 标签分隔，不加分割线；项目列表滚动时动作区保持固定。
- 项目顺序可手动拖动，并持久化到设置；`Pin to top` 把项目放到 Projects 下第一位，`Unpin` 回到原顺序。新项目追加到末尾。
- 文件夹头显示 Folder / FolderOpen 图标、目录名、置顶 Pin 和项目管理菜单；拖拽柄 hover/focus 才显示，24×24 槽位；点击目录名折叠或展开，会话数只放在 title 提示里。
- 右侧操作槽统一为 24×24：文件夹 ⋮ / 拖拽柄、会话 ⋮ / spinner 共用同一中心；文件夹行右侧保留两个槽位，会话保留一个。
- 会话 hover 用 `state-hover`，选中用 `state-active`，两者不再同色。
- 每个文件夹下的会话保持最近顺序；不按 OSC 状态分组。
- `Plugins` 打开完整 workspace 插件目录页，不再使用弹窗，也不在侧栏内铺插件列表；顶栏标题切到 Plugins，右侧面板和通知入口隐藏。
- 插件目录页分 `Installed` / `Built-in`；Installed 按 manifest `category` 分组，每组两列；搜索覆盖名称、id、描述、来源和分类，筛选支持全部 / 已启用 / 已停用。
- 插件行使用 manifest `icon`；缺省时用名称首字母 monogram。名称、`description`、source、version、`minAppVersion` 和 blocked 原因都在行内；加载/激活错误必须显示在对应行。
- 行内只保留启用开关和 `MoreHorizontal` 菜单；更新、回滚、卸载进菜单。卸载必须确认，确认前不能删除。
- Add plugin 使用独立 focused dialog：来源输入、本地目录、manifest/来源/SHA-256 预览、确认安装；取消要丢弃暂存包。
- 安装 dialog 必须常驻信任警告：插件与应用同权限，可读写文件、运行终端、控制浏览器；只安装可信插件。
- `minAppVersion` 不满足时，已安装插件显示为禁用并给出原因；启用开关不可用。
- 每个 session 行：
  - 官方 Pi 品牌 mark（彩色几何）
  - 标题；不显示状态点、时间、model 或 status 文案
  - working 时右侧操作槽显示转圈；非 working 时 hover/focus 显示 `MoreVertical`，保留会话菜单入口
- 底部只保留 Settings 行（图标 + 文案）和更新按钮；不显示 projects/working 摘要，不放身份行。通知入口在顶栏。
- 铃铛常驻，未读时显示圆点/数字；点击向上打开通知 Popover，不自动清空未读。通知只收审批、会话完成、后台导出失败等可回看事件，不收复制、推理切换等微反馈。
- 应用内 toast 放顶部居中、标题栏下方，使用中性 surface 与语义小图标；成功类微反馈优先内联，不堆叠全局 toast。

## 4. 右侧 dock

- 展开时采用嵌套 `ResizablePanelGroup`：外层 left sidebar + workspace，内层 chat + right dock；收起时 Sidebar 只保留 topbar，WorkspaceContent 占满整行。右侧展开/收起/拖拽只重排 chat，不改变 sidebar。左栏默认约 16%、最小 220px、最大 360px；内层 chat 默认 60%、右栏默认 40%，右栏最小 360px、最大 70%（均相对 workspace）。
- `< 960px` 改为 shadcn `Sheet`，不挤压聊天。
- tab strip：所有标签页（新标签页、Files、Browser、Terminal 等）都在同一条横向滚动行里，没有固定入口；每个 tab 占固定 148×34px 槽位，切换激活态不移动其他 tab；相邻 tab 之间不留 gap，分隔线本身只占 1px。
- 横向滚动条隐藏；激活 tab 变化时滚动到该 tab，若它是最后一个同时把 `+` 滚入视野。
- tab 标题超长时用 `truncate` 显示省略号；`title` 提供完整标题、surface 类型和快捷键，hover 可查看。

- 圆角 token：控件/标签页/模型选择/菜单项统一 `--radius-control`（4px），输入 composer 使用 `--radius-composer`（6px）；不要在组件里写死 px。
- tab 不采用胶囊或浏览器式页签；相邻 quiet tab 之间用一条细竖线分组，激活 tab 两侧不画线。
- 视觉边框和背景只能由外层 tab 容器绘制一次；`TabsTrigger` 不得再叠背景、边框、阴影、focus ring 或下划线，避免双层轮廓。
- 新标签页是普通可关闭标签页，空白 surface 列出所有可打开工具；可以同时存在多个新标签页。
- 从空白标签页打开工具时：普通工具已打开则跳到已有 tab，未打开则原地替换当前空白 tab；Browser / Terminal 例外，每次都创建新的顶层实例。
- active tab 一直显示 pin 和关闭；hover 到 quiet tab 时同样显示 pin 和关闭，可直接点击，不需要先激活。
- pin 切换后把该 tab 移到已 pin tabs 的末尾（最前一组）；pin 图标使用 12px，关闭图标使用 14px。
- 右侧操作槽距 tab 右边缘 4px，避免和边框隔太远。
- `+` 紧贴最后一个 tab 的右侧，每次点击追加一个新的空白标签页并激活；它随 tab 行一起横向滚动。
- 关闭 tab 只移除该 tab；最后一个普通 tab 关闭时原地替换为新空白 tab，右栏保持打开；只有关闭最后的新空白 tab 才关闭右侧 dock。
- 空状态直接列出全部可用工具。
- tab strip 使用 shadcn `Tabs` composition；拖拽排序和关闭按钮是 `SidePanel.tsx` 的外层 composition，不自建 tab primitive。

### 右侧 surface

| surface | 内容 |
| --- | --- |
| Files | 文件树（搜索）、Git 状态、刷新、在文件管理器中显示；Changes 是同一 surface 内的视图，列出 git status，点击文件打开居中 Diff Dialog（上一个/下一个、自动换行、全部/已暂存切换）；点击文件打开独立 File tab；不提供文件/文件夹操作入口 |
| File | 每个文件由 Tab contribution 打开，多实例；文本实时编辑，PDF/DOCX 等由各自插件渲染；同一路径复用已有 tab，关闭未保存 tab 先确认 |
| Browser | 每个顶层 tab 一个网页；单行 toolbar：后退/前进/刷新、地址栏、agent 状态、外部打开；无内部 tab strip |
| Terminal | 每个顶层 tab 一个 xterm + node-pty 终端；无内部 tab strip |
| Pi Shell | 独立 tab；命令输入、Run/Stop、流式输出、exit/truncated、full output；不是 PTY |
| Subagents | 子代理状态、任务、当前工具、token/context |

Files 在重新激活时自动刷新数据；Changes 是 Files 内的视图，不再占独立 tab；File/插件 tab 各自保留编辑状态；Browser / Terminal 保持当前页面和会话，不因切 tab 重载。关闭最后一个 tab 直接关闭右侧 dock，不创建空白 tab。

Files 的 Changes 视图不在窄右栏里做文件列表 + diff 双栏；列表是唯一主视图，详情通过 shadcn `Dialog` 覆盖窗口，详情宽度不受右栏宽度限制。

Browser 是原生视图，位于 DOM 之上；全局弹层/模态时由 main 隐藏或挂起，不能靠 CSS `z-index` 覆盖。

## 5. AI Elements pattern 映射

官方页面当前是 **patterns**，不是组件包。下表是当前 app 的落地位置；AI Elements 是 pattern composition，不创建组件空壳目录。

| Pattern | 落点 | 组合 |
| --- | --- | --- |
| Chat | `SessionView` | `MessageScrollerProvider` + `MessageScroller` + `Empty`; 用户消息 `scrollAnchor`，流式时 `aria-busy` |
| Message | `MessageBody` / `MessageActions` | `Message` + `Bubble` + `MessageContent` + `MessageFooter`；用户消息提供复制，assistant 每轮只在最后一段正文提供复制 |
| Prompt Input | `ChatComposer` | `form` + `InputGroup` + `InputGroupTextarea` + `InputGroupAddon`；附件在 block-start |
| Attachment | `ChatComposer` + `ChatDropSurface` | `InputGroupAddon align="block-start"` + `Attachment`；图片、PDF、文本/代码；外部拖入先显示 Landing 投放页 |
| Context | `ContextMeter` | `Dialog` + 点阵 Radial/Bars 图 + 10 段 Button；composition 来自 Pi，缺失时只显示真实 used/free；Input/Output/Reasoning 来自最近一条 assistant message 的 usage |
| Reasoning | `ThinkingBlock` | `Trace` + `TraceCollapsible`；运行时 Thinking，完成后 Thought |
| Chain of Thought | `ChainOfThought` | 多个工具的 `Trace` + 嵌套 `TraceCollapsible` |
| Tool | `ChainOfThought` step | `Trace` + 分类图标 + `ToolDetails`；running / error 由 TraceLine 表达 |
| Terminal | `ChainOfThought` shell step | `Trace` + `CodeBlock`；读取 tool result / partialResult 的 stdout 内容；交互终端仍是 xterm |
| Stack Trace | `ToolResults` | `Trace` + 解析 app frames / internal frames + `CodeBlock` |
| Test Results | `ToolResults` | `Trace` + suite 分组 + failed test CodeBlock；`testResults` 支持 `suite` |
| Plan | `TodoCard` | `Trace` + `TraceCollapsible`；当前协议只有 phase 字符串，全部显示 pending |
| Task | `TaskCard` | `Trace` + title + nested step rows；由 `SubagentCard` 的 child steps 使用 |
| Queue | `TodoQueue` | 从 `todo` tool result 的 `details.phases` 渲染 pending / completed / abandoned 组 |
| Message Queue | `ComposerQueueShelf` | Composer block-start shelf + per-item next/remove |
| Subagent | `SubagentCard` / `SubagentsPane` | `TaskCard` + child transcript；消息内联绑定 `parentToolId`，side panel 保留全局列表 |
| Checkpoint | `CheckpointBar` | `Marker` separator + `Button`；数据源是 `session.tree`，Restore 走 `session.navigate` |
| Sources | `SourcesBlock` | 所有带 sources 的 assistant 消息；`Trace` + 可折叠 source links |
| Inline Citation | `InlineCitation` | `Button secondary xs` + `HoverCard`；嵌在最后一条正文里 |
| Suggestion | `SuggestionsBar` | 横向滚动 `Button outline sm`；点击填入 composer，不自动发送 |
| New Session | `NewSessionDialog` | shadcn `Dialog` + 单选项 `Select`（Pi）+ 44px 文件夹选择 Button；无 model 输入；core `session.open` 新建 |
| File Tree | `FileTree` | `Collapsible` + `Button` rows；folder trigger `asChild`，Chevron 按 state 旋转，选中文件 `aria-current` |
| Confirmation | `UiRequestCard` | 四种 extension 请求统一消息流内卡片；不用 modal |
| Compaction | `CompactionNotice` / `CompactionDialog` | 聊天时间线内紧凑分隔行；点击打开压缩详情，不生成 assistant/system 消息 |
| Model Selector | `ModelPicker` | 28px `Button` + 单个紧凑 `Popover`（搜索 + 全部模型滚动列表 + 固定 Radix Slider）；不再有完整模型 Dialog 或 Pixi 效果层 |

### Chat

`SessionView` + `ChatComposer` 是 Chat pattern 的业务落地，不复制官网 demo 的 `useChat` 数据层：

- 消息流用 `MessageScrollerProvider` + `MessageScroller`；用户消息带 `scrollAnchor`，窗口 resize 后仍能定位到用户输入。
- 空会话使用 shadcn `Empty`：`EmptyHeader` + `EmptyMedia` + `EmptyTitle` + `EmptyDescription`，不手写裸 `<p>` 空状态。
- 空会话在 native 背景模式可使用 `OceanBackdrop` 的 Pixi 海面效果；onboarding 不再覆盖全局背景，直接继承 `BackgroundLayer` 和 surface system，并用 onboarding veil 保证可读性。独立 background Application 动态加载，铺满 chat 列（消息区与 composer 背后）；海面只做视觉，不代表上下文或 token 数据。Canvas `aria-hidden` 且不承载业务交互；`prefers-reduced-motion` 时冻结动画，初始化失败时保留 CSS 光晕。
- 新会话背景在「设置 → 外观 → 新会话背景」配置两种模式：`打水漂`（默认）、`无`。打水漂只在 native 背景模式使用空会话海面，点击水面生成石子跳跃；自定义背景模式由统一 `BackgroundLayer` 负责，无则不挂载背景 canvas。切换立即作用于当前空会话。
- `MessageScrollerContent` 的 `aria-busy` 跟随当前 turn 的运行状态。
- 消息内容与 composer 共用 `.chat-rail`：宽度取 `min(max(30vw, 60cqw), 860px, calc(100cqw - 32px))`，以 chat 列为容器连续变化；消息区使用双侧 scrollbar gutter，保证 composer 与消息 rail 同宽同左缘；消息内容不再加水平内边距，用户气泡右缘和输入框外框对齐。窄列保留至少 16px 边距，宽屏不超过 860px。空会话背景铺满整个 chat 列（含 composer 背后），只有内容与输入框落在 rail 内。
- slash command 列表的最大高度为 `min(300px, 45dvh)`，长列表在面板内用滚轮/触控板滚动，不把整个 composer 顶出窗口。
- 输入框空时按 ArrowUp/ArrowDown 在已发送的用户 prompt 历史中移动；ArrowUp 取更旧，ArrowDown 取更新或恢复原草稿。
- assistant 文本或 thinking 流式追加时，在最后一段流式文本末尾显示竖线光标；工具/thinking 等待、报错或输出结束后隐藏，避免和三点打字波同时出现。
- assistant 正文 inline code 中指向本机文件的路径保持普通代码高亮；hover/focus 才出现下划线，点击新建或聚焦独立 File tab。相对路径按当前 session cwd 解析，绝对路径和 `~` 按本机解析；workspace 内外都可编辑保存。文件不存在、目录或普通代码不做链接；不自动弹出右栏。关闭未保存的 File tab 时先确认。
- assistant 的 thinking、subagent、todo、tool trace 按 `parts` 出现顺序渲染；正文统一收在 trace 之后，避免新 thinking 被错误插到已折叠工具前面。
- failed 工具/命令/子代理详情在输出完成后保留错误摘要，延迟 2 秒自动折叠详细内容；hover、focus、选中文本或手动展开会取消自动折叠。
- 工具/thinking 交接且没有活动 spinner、审批或流式文本时，在正文与引用之后显示三点“等待下一步”（单条光带从左到右扫过三点，不跳动），避免折叠块之间被误读为卡住。
- 压缩用时间线内的 `CompactionNotice`：进行中显示 spinner，结束后显示 token 前后变化；点击用 `CompactionDialog` 查看 reason、method/action、summary、warning/error。
- 压缩历史从 session tree 的 `compaction` entry 重建，不把 summary 伪装成 assistant 消息。
- 回复完成后若该条 assistant 消息起点不可见，滚到消息起点；目标包含 thinking/tool 卡片，不只定位正文。
- composer 用 `InputGroup`；`+` 直接触发隐藏 image file input，不伪造 Deep Research / Web Search 能力。
- Enter 发送，Shift+Enter 换行；slash command 菜单打开时 Enter 优先选择命令；Cmd/Ctrl+Enter 仍可发送。
- Composer textarea 聚焦时，默认 `Shift+Tab` 循环当前模型的推理等级；快捷键在设置 → 快捷键中配置或关闭，不支持 `cycle-thinking` 的模型不拦截按键。
- 所有数据来自 `WorkspaceSession` / `WorkspaceMessage` 和 core IPC，不引入客户端聊天 SDK 或 scripted transport。

### Session Approval

- odela 是 GUI 壳子，不提供审批模式切换，也不替 harness 选择审批策略。
- Pi 不注入自定义 permission extension，遵循 Pi 的标准 OS/容器/扩展策略。
- 若 harness 仍发出 `extension_ui_request`，`confirm` / `select` / `input` / `editor` 统一用消息流内 `UiRequestCard`；未回答不自动放行。

### New Session

- Chat 的会话操作菜单打开 `NewSessionDialog`。
- 使用 shadcn `Dialog` + 单选项 `Select`（当前只有 Pi）+ 44px 文件夹选择 Button；不显示模型输入，创建后由 harness 默认模型接管。
- 调用 core `session.open`（不带 `sessionFile`）创建新 native session；创建后刷新 session list 并选中。
- 不使用旧的 dead `SpacesList` 路径承载新会话。

### Tool

Tool 是 ChainOfThought 内的单步，不复制 demo 的静态 command 数据：

- 每步图标按工具类别选择：Terminal / FileCode / Search / Bot / ListTodo / FlaskConical / Wrench。
- 状态由 `TraceLine status` 和 title 的 Running / Ran / Failed 表达，不额外叠一个通用状态图标。
- 内容由 `ToolDetails` 渲染，包括 input preview、output / partialResult、diff、test results、stack 和 media。
- running shell 输出自动展开；失败默认展开。
- 多个工具仍由 `ChainOfThought` 分组，避免每条工具都生成独立根节点。

### Test Results

Test Results 使用真实 `tool.testResults`：

- `testResults` item 现在可带 `suite`；contract 已扩展为 `{suite?, name, status, durationMs?, message?}`。
- raw `result.suites` 或 `result.testResults` 的 suite 形状会在 desktop 归一成带 suite 的扁平项。
- 外层标题显示 `Ran N tests[, M failed][, K skipped]`。
- 有 suite 时按 suite 嵌套，suite 标题显示 `file, N tests[, M failed]`。
- 有失败时默认展开；failed test 默认展开，message/error 用 `CodeBlock` 显示。
- passed / skipped 行使用 Check / CircleDashed，skipped 标题加 `Skipped`。
- 没有 suite 的旧数据仍按扁平列表渲染，不伪造 suite。

### Pi Shell

Pi Shell 是 Pi-owned shell，不是 Terminal：

- 独立右栏 tab，用 `InputGroup` + `ScrollArea` + `Badge` + `Empty` + `Button` 组成，不使用 xterm。
- 命令输入显式 Run；运行中只保留 Stop；一次只跑一条。
- `excludeFromContext` 用 `Checkbox`/`Switch` 明示；运行中不可切换。
- 输出按纯文本流式追加；ANSI 清理；上滚暂停跟随并显示 Jump to latest。
- 有 full output path 时打开 Files；不把完整输出一次性塞进 DOM。
- 不支持 stdin/交互式程序，不把 Pi Shell 伪装成终端。

### Terminal

Terminal pattern 分两层：

- chat 内的 shell tool 由 `ChainOfThought` step + `ToolDetails` 展示，使用 `CodeBlock` 输出命令结果。
- 输出优先读 `tool.result`，运行中读 `tool.partialResult`；同时兼容直接 `stdout/stderr/text` 和 Pi 的 `content[]` 结构。
- 有运行中的 shell tool 时 Chain 自动展开，输出随 `tool.updated` 流式更新；失败 step 默认展开。
- 命令标题使用 `toolTitle()`，包含 Running / Ran / Failed 和 command summary。
- 交互式终端仍是右侧 `TerminalPane` 的 xterm，不复用 chat 的只读输出卡。
- 不复制 demo 的 `data-terminal` part；真实输出来自 `Tool.partialResult/result`。

### Task

Task 使用可复用 `TaskCard`：

- `TaskCard` 结构：`TraceCollapsible` + `TraceLine` 标题 + 嵌套 `Trace` steps。
- 状态映射：running / done / error / pending，对应 Loader / CircleCheck / CircleAlert / Circle。
- 当前真实 task steps 来自 subagent transcript 的 child tool parts；`SubagentCard` 把 child tool rows 作为 Task steps。
- 没有 child tool 时使用 `currentTool` / intent 作为单步；不伪造未发生的步骤。
- `WorkingRow` 继续作为没有 task 结构时的单行 running fallback。
- 不复制 demo 的 `data-task` part；task 从 core subagent/transcript 数据构造。

### Suggestion

Suggestion 使用真实 session suggestion，不复制 demo 的假回复：

- 位于 composer 上方，单行横向滚动；`Button variant="outline" size="sm"`，不换行。
- 按钮显示 suggestion 的完整 `text`，不使用短 label 替代。
- 点击只把 suggestion 填入 composer 并聚焦，不自动发送；用户可以改完再发。
- 数据来自 `sessionState.suggestions`；为空时用 slash command 目录生成 fallback。
- 没有 Replay 或 scripted reply。

### Subagent

Subagent 同时支持 message 内联和右侧 pane：

- 数据来自 `sessionSnapshot.subagents` 和 `subagent.updated` 事件。
- core 为每个 subagent 提供归一化 `parentToolId`；`MessageBody` 用它把 subagent 绑定回主消息中的 tool part。
- 绑定的 tool 不再进入普通 `ChainOfThought`，改渲染 `SubagentCard`。
- 状态映射：
  - running → 旋转 Loader + Running
  - completed → CircleCheck + Ran
  - failed / aborted → CircleAlert + Failed
  - pending → Loader + Queued
- 展开显示 task、currentTool / intent、tokens、context 百分比。
- core 已接 `subagent.messages`；desktop 通过 `window.odela.core.subagentMessages` 读取 child transcript，card 展开时显示 assistant/user 文本记录。
- message part 现在可带 `toolName` / `toolArgs`；card 把 child tool parts 渲染成工具行，bash 优先展示 `command`。
- child tool 的最终输出只在 transcript 有对应文本时显示；不伪造不存在的 stdout。
- 右侧 `SubagentsPane` 保留为全局 live 状态列表；内联 card 和 pane 共享同一份 normalized state。

### Stack Trace

Stack Trace 从 `WorkspaceTool.stack` 解析，不把整段 stack 直接丢进一个 code block：

- 第一行作为 error line，标题显示 `Failed: ...`。
- `at name (file:line:column)` 解析为 frame。
- app frame 显示 `name in file:line`，使用 `FileCode` 图标。
- `node_modules` / `node:` frame 归到 `N framework frames`，默认折叠，内部用 `CodeBlock` 展示。
- 当前没有 source navigation callback，所以 app frame 不做假链接；只有文本和图标。
- 空 stack 返回 null；error line 仍保留。
- 测试结果仍由 `TestResultsBlock` 独立渲染，不和 stack trace 混在一起。

### Sources

Sources 是正文后的完整来源列表，和正文里的 Inline Citation 并存：

- `SourcesBlock` 从 `WorkspaceMessage.sources` 取数据，按 URL 去重，只保留 http/https。
- 标题是 `Used N sources`，默认展开；每行显示 title，右侧 `ArrowUpRight`。
- 链接 `target="_blank"` + `rel="noreferrer"`，并带 screen-reader 的“opens in a new tab”。
- Inline Citation 是正文里的紧凑 chip，SourcesBlock 是完整可展开列表；两者用途不同，不互相替代。
- 没有 sources 时不渲染；没有正文的 tool-only 消息也照样显示 SourcesBlock。

### Reasoning

Reasoning pattern 保持 trace 语义，不伪造耗时：

- `ThinkingBlock` 运行中显示 `Thinking`，结束后显示 `Thought`。
- 运行中默认展开；结束后收起；用户手动展开后保持。
- 没有 reasoning part 的耗时字段，所以不显示 demo 的 `Thought for 5s`，也不根据消息时间猜时长。
- 不显示字符数；trace 标题只保留状态。
- 空 reasoning 只渲染标题行，不生成空折叠区。
- `activePart` 区分 text / thinking 流式状态；tool 或 UI 等待会同时挂起两种光标，thinking 结束后不再持续显示 running。

### Queue

Queue 只表达消息队列（core 持有的 followUp + Pi 的 steering / clear_queue），不混成 todo 队列：

- `TodoQueue` 从 `WorkspaceTool.result.details.phases` 读取真实任务状态：
  - `pending` / `in_progress` → “N to do”
  - `completed` → “N completed”
  - `abandoned` → “N abandoned”
- 每组用 `TraceCollapsible`，内部 `Trace` + `TraceLine`；图标按状态切 Circle / CircleDot / CircleCheck / CircleSlash。
- 只处理 `todo`（兼容 `writeTodos`）工具，且必须有 `details.phases`；否则仍走普通 tool card。
- 有真实 todo queue 时，底部 `TodoCard` 的 phase fallback 不重复显示。
- `ComposerQueueShelf` 继续负责真正的消息队列，挂在 composer 内部上方；不伪装成 completed todo，也不占用 transcript。

### Attachment

- 附件区在 `ChatComposer` 的 `InputGroupAddon align="block-start"`，不挂在 composer 外面。
- 外部文件拖入时，整个 chat pane 是投放区：`ChatDropSurface` 显示 Landing 欢迎页，松手在聊天区域任意位置都算；`Esc` 取消。
- 支持图片、PDF、文本/代码，最多 6 个；图片走 `PromptImage`，文本/PDF 由 main 转成 harness 可读的 `<file>` 文本块，不假装 core 原生支持任意文件。
- 图片、PDF、文本/代码在发送前显示可移除 chip；不支持的类型或超限文件显示具体错误并阻止发送。
- 文件选择器、拖入、粘贴、移除都走同一套分类与限制；空附件不占位；发送后清空。

### Message Queue

- `ComposerQueueShelf` 只处理真实消息队列：`steering` / `followUp`。
- 位置在 composer 的 `InputGroupAddon align="block-start"`，不进入 transcript；最多显示 3 行，超出滚动。
- 默认新提交在运行中进入 core 持有的 `followUp`（Next）；每条 `Next` 行提供小图标立即 `queue.promote`，并提供单条删除。
- Pi 自己的 steering / 外部队列只读，不伪造单条编辑；`clear` 同时清理 core 本地队列和 Pi 队列。
- 不再有全局 Next 模式下拉；操作走 `queue.remove` / `queue.promote` / `queue.clear`；不把 TodoQueue 当消息队列。
- Header 使用 `Queued · N` 和 `Clear all`；不做橙色外框、嵌套 Trace 或大卡片。
- 和 `TodoQueue` 的 pending/completed/abandoned 分开命名。

### Prompt Input

Prompt Input 按 pattern 使用 form 语义。运行中使用 composer 上方的队列 shelf：

- `form onSubmit` 负责发送，Enter / Shift+Enter 由 textarea 处理；slash command 菜单打开时 Enter 优先选命令。
- 运行时 composer 默认把新输入排入下一轮（`streamingBehavior=followUp`）；不再显示全局队列入队模式。Stop 单独保留。
- ComposerQueueShelf 的 remove/promote/clear 由 core 聚合后的 `capabilities.queueRemove/queuePromote/queueClear` 控制；Pi 外部队列只读，core 本地 Next 行可编辑。
- 附件放在 `InputGroupAddon align="block-start"` 内，不再挂在 InputGroup 外面。
- 图片走 core 的 `PromptImage`；文本/PDF 在 main 转成 `<file name=...>` 文本块，因为 harness RPC 只接受图片附件。不支持的文件在 chip 上显示错误，不静默丢弃。
- `+` 直接打开文件选择器；不复制 demo 的静态 model/effort 数据，模型和推理选择仍走 `ModelPicker` 的真实 core 数据。
- 发送按钮是 `type="submit"`；存在图片或文件附件时可以只发附件；附件准备失败时保留草稿和 chip，允许重试。
- composer 聚焦时只把 1px 边框换成品牌强调色（亮色 `brand-1` 混 border，暗色 `brand-2`），不显示 3px focus ring；运行态描边由 `thinking-neon` 接管。

### Plan

Plan 的结构照 AI Elements，但状态不伪造：

- `TodoCard` 读取 `sessionState.todoPhases`，用 `Trace` + `TraceCollapsible` + 嵌套 `Trace` 展示。
- 标题是 `Plan`，description 显示 `N steps`。
- 当前协议 `todoPhases: string[]` 只有阶段名，没有 `done / running / pending` 状态；所以所有步骤如实显示为 pending，不按运行中猜步骤。
- 官方 demo 的 `data-plan` part 带 status；要支持 `CircleCheck / CircleDot / Circle` 三种图标，需要先扩展 core / contracts 的 plan 数据结构，再由 harness 提供状态。
- 不复制 demo 的 Replay 按钮；当前 plan 来自真实 session state，不是 scripted transcript。

### Model Selector

Model Selector 只有一个紧凑 Popover，使用真实 core 数据，不复制 demo 的静态 provider 列表：

- trigger 用 28px `Button variant="outline"`：模型名 + 推理等级**文字** + Chevron；不显示刻度环，也不显示上下文窗口。没有推理档位时省略等级文字。
- Popover 宽约 368px：顶部固定搜索，初始显示 8 个模型，底部 `More models` 展开全部；搜索时直接列出全部匹配项。列表按 Pi 返回顺序稳定展示，点击模型后不重排；模型行不显示头像/代码块。
- 搜索在本地过滤已加载 catalog；匹配数显示在标题栏。打开时请求真实 `model.picker`（空 query），没有静态假模型列表；无匹配时显示当前 query 的空状态。
- 点击模型立即切换，面板保持打开；切换失败回滚选中态并显示原因。
- 当前模型行高亮并显示 Check；超上下文模型显示警告。打开时滚动到当前行。
- 滑块轨道 28px、圆钮 28px、命中区 44px；轨道用 CSS 星尘和 energy 渐变，圆钮为玻璃球（亮边 + 暗芯），内部 Canvas 绘制星核、双轨道和随档位增多的微尘；档位切换走阻尼弹簧，拖动时轨道轻微拉伸并回弹，最高档坍缩为微型光子环与吸积环；外层 Canvas 仍负责拖尾/高挡位爆发。基础布局与状态仍由 DOM/Radix 控制。两层 Canvas 都 `aria-hidden`、`pointer-events: none`，并遵守 `prefers-reduced-motion`。
- 快速拖动时轨道填充必须保持 999px 圆角：填充层同时设置 `border-radius` 与 `clip-path: inset(0 round 999px)`，`pointerdown` 同步写 `data-dragging` 禁止宽度 transition；不要只依赖 React 状态，否则首帧会露出方角。
- 每个模型的 `thinking` 独立决定档位数量、吸附点和标签；绝不使用全局 `thinkingLevels`。只有 `thinking` 包含 `auto` 才显示自动档；无档位时显示“不支持调节”。
- 紧凑面板不显示等级来源，避免重复占高；拖动预览，松手提交；点击轨道、键盘左右键都可提交；失败回滚并内联报错。
- 切换模型后按目标模型重新确定等级并调用 `model.set` / `thinking.set`。
- 键盘：搜索输入保持焦点，↑/↓ 在列表中移动，Enter 选择，Esc 关闭；关闭后焦点回到 composer 模型触发器。
- 动效只使用 CSS：Popover 打开 180ms、关闭 150ms；列表滚动条为细 overlay；`prefers-reduced-motion` 时关闭弹出/收起动画。

### Message

Message pattern 的 footer 只放真实可用的动作：

- `MessageBody` 渲染消息内容，`MessageActions` 渲染 `MessageFooter`。
- “复制”使用 `navigator.clipboard`，成功后图标切到 Check，2 秒恢复。
- 用户消息和 assistant 消息都只提供复制；不提供编辑按钮。
- 没有加 demo 的 like/dislike 和 retry：当前 core 没有反馈持久化或 regenerate API，按钮会变成假动作。需要时先补 core 能力，不在 UI 里假装成功。
- demo 的 Markdown 渲染仍不引入；footer 不依赖 Markdown。

### Inline Citation

Inline Citation 不伪造 source 在正文里的字符位置：

- 当前 `WorkspaceMessage.sources` 只有 url / title / snippet，没有 offset 或 anchor。
- `InlineCitation` 把当前消息的 source 去重后，作为 `Button variant="secondary" size="xs"` 追加到最后一条 text part 的末尾。
- 正文后仍显示 `SourcesBlock` 的完整来源列表；它是 Inline Citation 的展开列表，不是互相替代。
- HoverCard 显示 title、snippet 和 hostname 链接；`rel="noreferrer"`、`target="_blank"`。
- 没有正文的 tool-only 消息仍使用 `SourcesBlock`；有正文时 SourcesBlock 仍作为完整列表显示。
- 只渲染 http/https source；非法 scheme 不生成链接。
- 要做句子级 citation，需要协议给 source 增加 offset/anchor，不能靠字符串匹配猜位置。

### File Tree

File Tree 保留真实文件系统的异步展开，同时使用 AI Elements 的 composition：

- 文件夹用 `Collapsible` + `CollapsibleTrigger asChild`，trigger 是 `Button variant="ghost" size="sm"`。
- Chevron 使用 `group-data-[state=open]/folder:rotate-90`，不手动切换 ChevronDown / ChevronRight。
- 子节点用 `ml-4` 嵌套缩进，不再用 depth 计算 padding。
- 文件行用同一个 Button primitive；选中项 `bg-accent text-accent-foreground`，并设置 `aria-current="true"`。
- 异步加载、reveal 自动展开、git badge、空目录和 loading 状态不变；这些是业务能力，不复制 demo 的静态 FileNode 数据。

### Context

Context 的百分比和总量来自 `sessionState.contextUsage`，明细不伪造：

- trigger 是 10 段蓝/灰分段条，不显示文字；hover 显示百分比与 token，点击打开居中 `Dialog`，关闭后焦点回到 trigger。
- Dialog 为 620px：头部是 used / contextWindow 与模型/effort；中部是点阵 composition 图（Radial / Bars 两档，hover 分类行联动高亮）；底部是 Latest turn / Session total 两列 token 明细。整体百分比只在图中心显示一次。
- composition 仍来自打开面板时的只读 `sessionQuery('context')`，不写入会话状态。Pi 返回 depth-0 分类时按分类 token 画点阵；没有 composition 时只画真实的 used/free 环，列表只显示 Used / Free space，并写 `Composition unavailable`，不补零、不猜分类。
- 点阵图是装饰性 Canvas（`aria-hidden`），分类列表是数据源；hover 列表行高亮对应段，Canvas 不承载焦点/键盘。`prefers-reduced-motion` 下 420ms 展开动画直接结束。
- Input / Output / Reasoning / Cache Read / Cache Write 行来自最近一条 assistant message 的 `usage`；缺失的字段直接隐藏，不显示 0 或假数据。
- 会话累计只汇总真实 message usage；缓存字段存在时才显示。Pi 不提供 TTFT、TPS、quota window；这些行不显示。
- 没有 message usage 时只显示窗口总量、图、模型和思考等级，并显示「暂无本轮用量」。
- `contextUsage` 仍只负责 tokens / contextWindow / percent；上下文构成是独立的只读查询。

### Confirmation

Confirmation 统一为消息流内 `UiRequestCard`，不允许把 extension 请求做成第二个 modal 系统：

- `confirm` / `select` / `input` / `editor` 都渲染在 transcript 末尾；`confirm` 用 `Item variant="outline" size="sm"` + `ItemActions`，其余用同卡片的选项、输入和编辑区。
- 一次只显示 `uiRequests[0]`，顶部显示 `1 of N`；resolved 后显示下一个，不堆叠多张卡。
- 请求不是 Trace activity；它需要用户显式回答，不能折叠进 “Thought/Tool calls” 里。
- 按钮调用 `core.respondUi`；请求在收到 `ui.resolved` 前仍然存在，core 负责 fail closed，不在 UI 层假装已批准。
- 当前数据源是 `WorkspaceUiRequest`，不是外部 tool approval part；不新增客户端 SDK 依赖。
- 取消必须显式发送 `cancelled`，不能只隐藏卡片；confirm 的 Enter 不批准，只有 Deny / Allow 明确点击才生效。
- timeout 显示 `Expires in Ns`；最后 5 秒 warning；到 0 禁用所有操作，等待 core 的 `ui.resolved(timeout)`。
- 请求 pending 时 composer 只禁发送，保留编辑、滚动和 Stop。
- 删除 `UiRequestDialog`、`AskQuestions`、`FormFields` 以及 ask / form / open_url 分支；Pi 1.8 没有这些请求。

### Checkpoint

Checkpoint 不照抄官网 demo 的 `data-checkpoint` message part：

- demo 把 checkpoint 存在 assistant message 的 part 里，恢复只是 `setMessages(slice)`。
- 当前协议的消息 part 只有 text / thinking / tool，没有 data-checkpoint；checkpoint 的唯一事实源是 `session.tree`。
- `CheckpointBar` 读取树里最新的非 leaf entry，在消息流末尾用 `Marker variant="separator"` 显示 label 和 Restore。
- Restore 调用 `session.navigate`，随后重新拉 `snapshot` 和 `tree`；不直接改桌面消息数组。
- demo 的 “Continue” 是 scripted transcript 的下一轮；当前 app 没有假下一轮，继续操作走 composer / queue。
- 不新增 data-checkpoint part；要支持逐消息内联 checkpoint，先改 `contracts/` 和 core 事件，而不是只在 UI 里伪造。

### Chain of Thought

`ChainOfThought` 是 `ChainOfThought.tsx` 的业务 composition，不复制官网 demo 的 `useChat` 数据层：

- `MessageBody` 收集当前 assistant message 的 tool parts。
- 任何 tool 都进入 `ChainOfThought`；单个 tool 显示为 1 step，多个 tool 显示为多步。`Step` 没有可展示详情时只渲染标题行。
- 顺序是 thinking → ChainOfThought → 最终文本；tool parts 不再重复渲染。
- 摘要：运行中 `Tool calls`，完成 `Tool calls · N steps`，失败时带 `M failed`。
- 运行中自动展开；完成后收起；用户手动展开/收起后保持。
- 每个 step 的标题由 `toolTitle()` 生成；内容由 `ToolDetails` 渲染 command/input、diff、output、test results、stack 和 media。
- 失败的 step 默认展开；`TraceLine status="error"` 由工具状态映射。
- 所有数据来自现有 `WorkspaceTool`，不新增客户端 SDK 依赖。

## 6. 哪些是 shadcn/AI 组件，哪些是手写

### 受保护组件（不手改）

`components/ui` 下由 shadcn 安装的组件，例如：

- 输入：`input-group`, `input`, `textarea`, `attachment`
- 对话：`message`, `message-scroller`, `bubble`, `marker`
- 展示：`trace`, `code-block`, `hover-card`, `progress`, `badge`, `item`, `empty`
- 浮层：`dialog`, `dropdown-menu`, `popover`, `tooltip`
- 基础：`button`, `collapsible`, `separator`, `skeleton`, `switch`, `tabs`, `resizable`

它们与 `styles-vega.css`、`lib/highlighter.tsx`、`hooks/use-highlighted-code.ts` 一起由 `apps/desktop/components.lock.json` 校验。

### Feature composition（业务组合，允许）

- `App.tsx`：shell 布局、sidebar 开关、右栏状态、快捷键、最大化。
- `Sidebar.tsx` / `SidebarProjects.tsx` / `SessionRow.tsx`：folder 分组、new session、plugins、harness mark、session 行。
- `SidePanel.tsx`：右栏 tab strip、宽度拖拽、surface 切换、空状态。
- `SessionView.tsx`：聊天状态、消息流、drop surface、提交/停止、checkpoint；时间线分组由 `timeline.ts` 生成。
- `ChatComposer.tsx`：composer 状态、slash command、模型选择、建议、队列菜单。
- `ChatDropSurface.tsx` / `ChatDropOverlay.tsx`：外部文件拖入的 Landing 欢迎页与整栏投放区。
- `useComposerAttachments.ts` / `ComposerAttachmentTray.tsx`：附件分类、限制、预览、移除与发送前准备。
- `UiRequestCard.tsx`：消息流内请求卡，统一处理 confirm / select / input / editor；替换 `ApprovalItem` 与 `UiRequestDialog`。
- `InlineCitation.tsx`：正文末尾的来源 chip 与 HoverCard；`SourcesBlock` 只做无正文 fallback。
- `MessageActions.tsx`：消息 footer 的复制动作；编辑、like/dislike/retry 未接入。
- `TodoQueue.tsx`：从 `todo` tool details 读取真实任务状态，渲染 pending / completed / abandoned。
- `TaskCard.tsx`：可复用的 task 标题 + 步骤卡；由 `SubagentCard` 使用。
- `MessageBody.tsx`：消息 part → Message/Bubble/Tool/Thinking/Sources。
- `ContextMeter.tsx`、`ThinkingBlock.tsx`、`ChainOfThought.tsx`、`ToolDetails.tsx`、`ToolResults.tsx`、`TodoCard.tsx`、`ComposerQueueShelf.tsx`、`CheckpointBar.tsx`、`SourcesBlock.tsx`、`SuggestionsBar.tsx`、`WorkingRow.tsx`、`ModelPicker.tsx`、`UiRequestCard.tsx`。
- `FilesExplorerPane.tsx` / `PluginTabHost.tsx` / 插件 tab 实现 / `FileTree.tsx` / `FileEditor.tsx` / `ChangesPane.tsx` / `DiffView.tsx`。
- `BrowserPane.tsx`、`TerminalPane.tsx`、`SubagentsPane.tsx`、`SettingsDialog.tsx`、`ReleaseHistory.tsx`、`OnboardingFlow.tsx`、`SpacesList.tsx`。

这些文件只能组合受保护组件、写业务状态和布局，不能复刻 primitive/focus trap/菜单关闭/滚动物理。

### 手写 UI（已收敛）

- `SidePanel` tab strip 已使用 shadcn `Tabs` / `TabsList` / `TabsTrigger`；关闭、拖拽和实例标题仍由业务层组合。
- `SidePanel` 宽度拖拽已使用 shadcn `ResizablePanelGroup` / `ResizableHandle` / `ResizablePanel`。
- `Sidebar` segmented tab 已使用 shadcn `ToggleGroup` / `ToggleGroupItem`。
- `FileTree` 的展开结构使用 `Collapsible`；树节点与文件数据是业务 composition。
- `CheckpointBar` 使用 shadcn `Marker` + `Button`；Restore 走真实 session tree IPC。
- `SessionView`、`Sidebar`、`SidePanel` 等仍是业务 composition，不复制 primitive。
- `TerminalPane` 的 tab strip 已使用 shadcn `Tabs` / `TabsList` / `TabsTrigger`；实际终端仍用 xterm，不替换成 AI Elements Terminal 的展示 pattern。AI Terminal pattern 只用在 shell 工具 trace。

## 7. 主题与视觉 token

当前 light 主题（`styles.css`）：

| token | 值 | 用途 |
| --- | --- | --- |
| surface-base | `#f3f0e8` | 窗口底、背景层 |
| surface-sidebar | `#fffdf8`（glass） | Sidebar topbar/content |
| surface-workspace | `#f3f0e8`（glass） | Workspace topbar/content/chat/right dock |
| surface-control | 与 `surface-workspace` 相同 | 所有 tab、设置、Dialog、Popover、Composer、onboarding 卡片 |
| overlay | `rgb(37 35 30 / 22%)` | 模态遮罩 |
| border | `rgb(37 35 30 / 10%)` | 区域分隔和控件 1px border |
| muted-foreground | `#8a867c` | 次要文字 |
| primary | `#25231e` | 主要文字/按钮 |
| brand-1 | 派生自调色板，默认 `#0f766e` | 强调边框/图标/渐变起点 |
| brand-2 | 派生自调色板，默认 `#0891b2` | 渐变终点/次级强调 |
| brand-soft / brand-strong | 派生自调色板 | 浅色背景/深色强调 |

- 字体沿用系统无衬线；代码/终端用 mono。
- 调色板在「设置 → 外观」中配置：默认薄荷 `#14b8a6`，支持预设和自定义 hex；`react-colorful` 只负责色域/Hue 选择，外层用 shadcn Popover/InputGroup composition。所有 `brand-*`、图表强调色、Pixi 效果色由同一个 accent 派生；状态色（working/blocked/done/error）使用独立变量；Context 分类色使用 `context-chart.ts` 的固定调色板，不随 accent 混色。Pi 官方品牌色固定，不参与调色板。
- 圆角：控件 6–10px，主要 surface 12–16px；不使用大圆角卡片套卡片。
- 阴影只用于浮层，不用于静态分栏。
- preset 使用 `radix-vega`，`styles-vega.css` 提供 `cn-*` 组件样式。
- 图标来自 Lucide；Pi 是官方 SVG，不能替换。

## 8. 状态与数据流

```txt
core ── workspace events ──> Electron main ── contextBridge ──> renderer
                                                       ├─ App: sessions/right dock
                                                       └─ SessionView: transcript/tools
```

- core 持有 session、harness 进程、transcript 事实源。
- renderer 不直接连 core；main 转发事件，token 不进入 renderer。
- App 持有 sessions、activeSession、右侧 dock、sidebar/max 状态。
- SessionView 持有 chat snapshot、streaming、tools、queue、ui requests、draft/images。
- `session.tree` / `session.navigate` 用于 checkpoint 读取和 Restore。
- `message.sources`、`tool.stack`、`tool.testResults`、`session-state.suggestions` 是新增的可选契约字段。
- browser 原生视图由 main 管理 bounds/可见性；renderer 只发意图。

## 9. 交互与可访问性

- 顶栏只有左侧栏 toggle 和右侧栏 toggle 两个全局 toggle；图标按钮都有 `aria-label`；自定义 `Hint` 只给 icon-only 控件，可见标签/路径/行内容用原生 `title`。
- 菜单/弹层用 Radix：Esc 关闭、焦点返回触发控件。
- tab/row 有 active 状态；关闭 tab 后保留 pane 状态。
- 附件、suggestion、checkpoint restore、test/stack 展开都必须可键盘操作。
- 滚动使用浏览器原生 + message scroller 的 scroll anchor；不每帧写 `scrollTop`。
- 空、加载、错误、禁用都有具体文案。
- `prefers-reduced-motion` 下不播放装饰动画。

## 10. 响应式

| 宽度 | 行为 |
| --- | --- |
| ≥1180 | sidebar 16%（min 220 / max 360）；right dock 默认关闭，打开时占 workspace 40% 且 min 360 |
| 960–1180 | sidebar 走 min 220；right dock 仍按 workspace 40% 但会被 min 360 约束 |
| <960 | 窗口最小宽度 960；不支持更窄的主窗口，避免 chat 过窄 |
| 800×700 | 不适用主窗口；移动端走 mobile 应用 |

## 11. 验证

- `just check`：docs/layout/component hash/contracts/Go/typecheck/Vitest。
- `just check-components`：42 个受保护文件与 lock 一致。
- 实际 Electron smoke：窗口、左侧栏、右侧 dock、browser 原生视图、terminal、settings。
- 入口：`pnpm --dir apps/desktop dev` 或打包后的 `/Applications/odela.app`。

## 背景与玻璃

- 背景只来自 `native`、`ambient` 或受管理的 `image`；不把原始绝对路径交给 renderer。
- 玻璃效果由系统材质和 Chromium `backdrop-filter` 提供，不用 Canvas/shader 自绘。
- 侧栏、顶栏、workspace 共用一套玻璃 token；弹窗和浏览器 pane 保持可读的实色。
- 纯 alpha=0 全透明不是默认；表面不透明度为 0 时必须提示可读性风险。
- 自定义图片由 main 进程复制到 userData，支持替换、删除和缺失处理；第一版不做每项目背景。
