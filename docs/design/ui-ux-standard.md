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
| 图标 | Lucide；OMP/Pi 只用官网品牌 SVG |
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

- 全局只有三个表面角色：`canvas`（shell 底面）、`surface`（island 与真正抬升面）、`overlay`（模态遮罩）。标题栏使用 `canvas`；sidebar、chat、right dock 使用 `surface` island；Dialog、Sheet、Popover、Dropdown、Composer 使用 `surface`。不再为每个组件新增近黑/近白实色。
- light canvas 为 `#f3f0e8`，light surface 为 `#fffdf8`；窗口背景与 browser view 背景必须同步 canvas。
- 主题变量在 `apps/desktop/src/renderer/src/styles.css` 定义：`--canvas`、`--surface`、`--overlay`、`--state-hover`、`--state-active`、`--border-subtle`、`--border-strong`、`--shadow-raised`、`--terminal-*`。组件只消费 `bg-canvas`、`bg-surface`、`bg-state-*` 和语义 token，不在 `features/**` 写背景 hex。
- shadcn 角色映射：`--background`、`--card`、`--sidebar`、`--popover`、`--muted`、`--accent`、`--secondary` 由上述角色派生；Dialog / Popover / Sheet 等受保护 primitive 通过宿主 token 统一，不 fork 组件。
- 设置弹窗、菜单和 Popover 必须比 `canvas` 亮一档；输入框和 Composer 属于 `surface`，不额外叠第三种黑。hover/selected 只用透明 `state-*`，不再写固定 `#27272b`。
- 原生标题栏 `setTitleBarOverlay` 和窗口 `backgroundColor` 必须与 `--canvas` 同步；终端背景使用 `--terminal-background`，浏览器远程内容不强行套主题。
- 以后加主题只换 token 包：需要全平面时把 `--surface` 设为 `--canvas`，需要分层时给 `--surface` 一个更高一档的值。组件不应感知主题名称。
- 交互光标由全局契约统一：可点击控件是 `pointer`，禁用态是 `default`；输入框/终端保持 `text`，分栏与拖拽区保留各自的 resize/grab 光标。不在 feature 中零散写 `cursor-pointer`。

## 2. 整体布局

```txt
┌ canvas ──────────────────────────────────────────────────────┐
│ 36px window drag strip                                      │
│  ┌ sidebar ───┐  ┌ chat ──────────────┐  ┌ dock ─────────┐  │
│  │ Agents     │  │ 58px header        │  │ 58px tabs     │  │
│  │ Projects   │  │ title centered     │  │ + ... max     │  │
│  │ sessions   │  ├────────────────────┤  ├───────────────┤  │
│  │            │  │ MessageScroller    │  │ Active surface│  │
│  │            │  │                    │  │ Tabs/panes    │  │
│  │            │  │                    │  │               │  │
│  │            │  ├────────────────────┤  │               │  │
│  │ Settings   │  │ Composer           │  │               │  │
│  └────────────┘  └────────────────────┘  └───────────────┘  │
└──────────────────────────────────────────────────────────────┘
```

### 窗口

- 顶部 36px 是原生窗口拖拽区，`-webkit-app-region: drag`。
- 主体是 canvas + 三块 surface 区域：外沿与列间默认 1.2px（设置 → 外观可调，0.5–4px），列间用透明 `ResizableHandle`；不画 1px 分隔线。chat / right dock 默认是 island；左侧栏默认 full-bleed，可在外观开启 island。
- island 统一 12px 圆角、默认 1.2px border（跟随设置）、`--shadow-raised`；chat 的 header、消息流和 composer 仍在同一个 island 内，不把 composer 再套成卡片。
- 设置等大型 modal 使用 canvas 外壳 + 导航/内容/底部操作 island；设置弹窗可从右下角拖拽调整大小，默认 820×660、最小 720×520，尺寸记忆，双击 grip 恢复默认；导航列 184px，`Remote access` 不得截断。不要保留旧的整块 border-r / border-t 平面分栏。
- browser pane 的 `WebContentsView` 在 island 内容区内 inset 4px，native bounds 随内容区收窄；CSS 不能裁切原生视图的角。
- 窄屏或专注时收起 sidebar / right dock，让 chat island 占满剩余宽度；不做四向 docking。
- 右侧 dock 关闭时，聊天列占满剩余宽度。
- 右侧 dock 最大化时保留 sidebar、隐藏聊天列，dock 占满剩余宽度；`Restore` 还原。
- Chat 顶栏 toggle 与右栏 tab strip 的标题、关闭、`+`、最大化、隐藏图标共用同一垂直中心线，不靠 `mb-*` 或 `self-end` 各自偏置。

### Chat 顶栏

- 左侧：左侧栏 toggle。
- 中间：会话标题 + 所在文件夹名，绝对居中；不随两侧按钮宽度漂移；不显示 harness 名、model 或状态。
- 右侧：右侧栏 toggle。
- 只有这两个图标。状态点、`...`、上下文胶囊都不放在这里。
- 左侧栏 toggle 固定 `PanelLeft`，右侧固定 `PanelRight`，不切换 close glyph。

### Composer

- 固定在聊天列底部，独立于右侧 dock 宽度。
- 外层是单一 `InputGroup` surface；输入区、附件、上下文、模型、推理、发送/停止在同一 surface 内。
- 附件使用 `AttachmentGroup` / `Attachment` / `AttachmentMedia` / `AttachmentActions`。
- 上下文使用 `ContextMeter`：Button trigger + 居中 `Dialog` + WebGL2 水试管 + Progress，显示 `62% context` 和 token/window 明细；试管只做视觉，不承载数据交互。
- 模型与推理先打开紧凑 `Popover`：当前模型 + 短列表 + 离散推理滑块 +「浏览全部模型」；完整目录再打开 `Dialog` 的 18×7 周期表。模型写 `model.set`，推理写 `thinking.set`。触发器位于发送按钮左侧，显示模型名与文字等级。
- 建议 prompts 使用 `SuggestionsBar`，位于输入框下方；没有数据时不伪造。
- 运行中输入框边缘显示品牌强调色渐变呼吸描边，不使用纯色常亮边框。
- Composer 顶部有可拖拽高度手柄：默认随内容自动增高，拖拽后进入手动高度，双击或 Enter 恢复自动；高度只在当前 session 内记忆。

## 3. 左侧栏

- 宽度 280px；宽窗 300px（`min-[1180px]`）。
- 可收起/展开；收起状态由 Chat 顶栏的 left toggle 控制。
- 顶部 `Agents` / `Projects` 使用 shadcn `Tabs` composition（`TabsList` / `TabsTrigger`）。
- `Agents` 按 OSC 7501 状态分组：`Working` → `Blocked` → `Done` → `Idle` → `Error`。
  - 状态值直接使用协议值：`working` / `blocked` / `done` / `idle` / `error`。
  - `done` / `error` 表示结果已完成但用户尚未查看；只有用户点击会话行（含点击当前行）或显式选择时才发 `session.seen`，启动自动选中和 `SessionView` 挂载不发。
  - `blocked` 只由待处理的审批/问题触发；`connected=false` 的空闲会话仍在 `Idle` 分组，可用 tooltip/aria 提示「未连接」，不进入 `Blocked`。
  - 分组圆点与行内圆点使用同一个 `STATUS[status].dot`，不维护第二套颜色。
- `Projects` 按 workspace 目录分组；同名目录用短路径消歧。
- 左侧栏搜索框上方保留一行 app 级 `插件` 入口；点击打开 Plugin Center，不在侧栏内铺插件列表。
- Plugin Center 分 `内置` / `外部`；外部插件支持 GitHub/npm/URL 安装、启用/禁用、卸载；本地目录只用于开发。
- 安装前先预览 manifest、来源与 SHA-256，确认后才安装；取消要丢弃暂存包。
- 外部插件提供 `更新`；有上一版本时提供 `回滚到 vX`；本地插件不显示更新，重新加载目录即可刷新，替换过托管版本时仍可回滚。
- `minAppVersion` 不满足时，已安装插件显示为禁用并给出原因；启用开关不可用。
- 安装区必须常驻信任警告：插件与应用同权限，可读写文件、运行终端、控制浏览器；只安装可信插件。
- 插件的加载/激活错误必须显示在对应插件行；不能只写 console。
- 每个 session 行：
  - 左侧状态小圆点
  - 官方 harness mark（OMP 渐变方块；Pi 彩色几何 mark）
  - 标题；不显示时间、model 或 status 文案
  - working 时右侧操作槽显示转圈；hover/focus 切回 `MoreVertical`，保留会话菜单入口
  - hover 出现 session menu
- 底部只保留 projects/working 摘要、Settings 图标、常驻通知铃铛和更新按钮；Settings 文字只做 tooltip/aria，不占横向空间；不放身份行。
- 铃铛常驻，未读时显示圆点/数字；点击向上打开通知 Popover，不自动清空未读。通知只收审批、会话完成、后台导出失败等可回看事件，不收复制、推理切换等微反馈。
- 应用内 toast 放顶部居中、标题栏下方，使用中性 surface 与语义小图标；成功类微反馈优先内联，不堆叠全局 toast。

## 4. 右侧 dock

- 采用嵌套 `ResizablePanelGroup`：外层 left sidebar + workspace，内层 chat + right dock；右侧展开/收起/拖拽只重排 chat，不改变 sidebar。左栏默认约 20%、最小 220px、最大 360px；内层 chat 默认 70%、右栏默认 30%，右栏最小 360px、最大 70%（均相对 workspace）。
- `< 960px` 改为 shadcn `Sheet`，不挤压聊天。
- tab strip：所有标签页（新标签页、Files、Browser、Terminal 等）都在同一条横向滚动行里，没有固定入口；每个 tab 占固定 148×34px 槽位，切换激活态不移动其他 tab；相邻 tab 之间不留 gap，分隔线本身只占 1px。
- 横向滚动条隐藏；激活 tab 变化时滚动到该 tab，若它是最后一个同时把 `+` 滚入视野。
- tab 标题超长时用 `truncate` 显示省略号；`title` 提供完整标题、surface 类型和快捷键，hover 可查看。
- active tab 在槽位内绘制完整胶囊：12px 圆角、12px 横向内边距、关闭按钮固定右侧；quiet tab 不套胶囊，只显示 muted 图标和标题。

- active tab 全圆角，不再与内容区连成浏览器式页签；相邻 quiet tab 之间用一条细竖线分组，激活 tab 两侧不画线。
- 视觉边框和背景只能由外层 tab 容器绘制一次；`TabsTrigger` 不得再叠背景、边框、阴影、focus ring 或下划线，避免双层轮廓。
- 新标签页是普通可关闭标签页，空白 surface 列出所有可打开工具；可以同时存在多个新标签页。
- 从空白标签页打开工具时：普通工具已打开则跳到已有 tab，未打开则原地替换当前空白 tab；Browser / Terminal 例外，每次都创建新的顶层实例。
- 只有 active tab 显示关闭按钮，关闭按钮固定在胶囊右侧内边距处；quiet tab 先点击激活再关闭。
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
| Context | `ContextMeter` | `Dialog` + `Progress` + `Button` + 独立 WebGL2 水试管；OMP 上下文构成来自 `session.query` 的 `/context` 输出，Input/Output/Reasoning 来自最近一条 assistant message 的 usage |
| Reasoning | `ThinkingBlock` | `Trace` + `TraceCollapsible`；运行时 Thinking，完成后 Thought |
| Chain of Thought | `ChainOfThought` | 多个工具的 `Trace` + 嵌套 `TraceCollapsible` |
| Tool | `ChainOfThought` step | `Trace` + 分类图标 + `ToolDetails`；running / error 由 TraceLine 表达 |
| Terminal | `ChainOfThought` shell step | `Trace` + `CodeBlock`；读取 tool result / partialResult 的 stdout 内容；交互终端仍是 xterm |
| Stack Trace | `ToolResults` | `Trace` + 解析 app frames / internal frames + `CodeBlock` |
| Test Results | `ToolResults` | `Trace` + suite 分组 + failed test CodeBlock；`testResults` 支持 `suite` |
| Plan | `TodoCard` | `Trace` + `TraceCollapsible`；当前协议只有 phase 字符串，全部显示 pending |
| Task | `TaskCard` | `Trace` + title + nested step rows；由 `SubagentCard` 的 child steps 使用 |
| Queue | `TodoQueue` | 从 `todo` tool result 的 `details.phases` 渲染 pending / completed / abandoned 组 |
| Message Queue | `QueueBar` | `Trace` + steering / follow-up actions |
| Subagent | `SubagentCard` / `SubagentsPane` | `TaskCard` + child transcript；消息内联绑定 `parentToolId`，side panel 保留全局列表 |
| Checkpoint | `CheckpointBar` | `Marker` separator + `Button`；数据源是 `session.tree`，Restore 走 `session.navigate` |
| Sources | `SourcesBlock` | 所有带 sources 的 assistant 消息；`Trace` + 可折叠 source links |
| Inline Citation | `InlineCitation` | `Button secondary xs` + `HoverCard`；嵌在最后一条正文里 |
| Suggestion | `SuggestionsBar` | 横向滚动 `Button outline sm`；点击填入 composer，不自动发送 |
| New Session | `NewSessionDialog` | shadcn `Dialog` + `ToggleGroup` + `Input`；core `session.open` 新建 |
| Session History | `HistoryDialog` / `HistoryPane` | Header 入口；`DropdownMenu` + entry rows；restore / branch / fork / label |
| Goal | `GoalPane` | Goal create/resume/pause/drop |
| Side questions | `BtwPane` | BTW ask/cancel/history |
| Accounts | `SettingsDialog` | OMP auth providers / accounts |
| Word Prediction | `ChatComposer` | debounce `predict_word`，Tab 接受 |
| File Tree | `FileTree` | `Collapsible` + `Button` rows；folder trigger `asChild`，Chevron 按 state 旋转，选中文件 `aria-current` |
| Confirmation | `ApprovalItem` / `UiRequestDialog` | 审批用消息流内 `Item` + `Button`；问题/表单仍用 `Dialog` |
| Compaction | `CompactionNotice` / `CompactionDialog` | 聊天时间线内紧凑分隔行；点击打开压缩详情，不生成 assistant/system 消息 |
| Model Selector | `ModelPicker` | `InputGroupButton` + 紧凑 `Popover`（短列表 + 滑轨）+ `Dialog` 18×7 周期表 + 详情井 + Radix Slider；PixiJS 只做效果层 |

### Chat

`SessionView` + `ChatComposer` 是 Chat pattern 的业务落地，不复制官网 demo 的 `useChat` 数据层：

- 消息流用 `MessageScrollerProvider` + `MessageScroller`；用户消息带 `scrollAnchor`，窗口 resize 后仍能定位到用户输入。
- 空会话使用 shadcn `Empty`：`EmptyHeader` + `EmptyMedia` + `EmptyTitle` + `EmptyDescription`，不手写裸 `<p>` 空状态。
- 空会话背景是 `SessionEmptyBackdrop` 的 Pixi 装饰性字符场：独立 background Application 动态加载，字符 Sprite 铺满整个 chat 列（消息区与 composer 背后），中心留 calm zone 保证文案可读；空闲时完全静止，不自动播放，只有点击空白处才触发效果。Canvas `aria-hidden` 且不承载业务交互；`prefers-reduced-motion` 时冻结动画，初始化失败时保留 CSS 光晕。字符场只做视觉，不代表上下文或 token 数据。
- 新会话背景在「设置 → 外观 → 新会话背景」配置三种模式：`打水漂`（默认）、`波纹`、`无`。打水漂是一次点击生成一颗石子，随机向任意方向跳 3–5 下；每次落点只做字符局部提亮、椭圆水环和卡通水花，不注入波纹模式的径向波源，最后沉入并淡出。波纹是一次点击生成一个缓慢扩散的椭圆水环和局部字符提亮，不移动整个字符场；无则不挂载背景 canvas。切换立即作用于当前空会话。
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
- Composer textarea 聚焦时，默认 `Shift+Tab` 循环当前模型的推理等级；快捷键可在设置 → 对话显示中从预设下拉选择或关闭，不支持 `cycle-thinking` 的模型不拦截按键。
- 所有数据来自 `WorkspaceSession` / `WorkspaceMessage` 和 core IPC，不引入客户端聊天 SDK 或 scripted transport。

### Session Approval

- odela 是 GUI 壳子，不提供审批模式切换，也不替 harness 选择审批策略。
- OMP 不传 `--approval-mode`，使用 OMP 自身配置/默认值；Pi 不注入自定义 permission extension，遵循 Pi 的标准 OS/容器/扩展策略。
- 若 harness 仍发出 `extension_ui_request`，`confirm` 用消息流内 `ApprovalItem`，`select` 用 `UiRequestDialog`；未回答不自动放行。

### New Session

- Chat 的会话操作菜单打开 `NewSessionDialog`。
- 使用 shadcn `Dialog` / `ToggleGroup` / `Input`，选择 OMP 或 Pi、工作目录、可选模型。
- 调用 core `session.open`（不带 `sessionFile`）创建新 native session；创建后刷新 session list 并选中。
- 不使用旧的 dead `SpacesList` 路径承载新会话。

### Session History

- Header 的 History 按钮打开 `HistoryDialog`；树节点按 parent 深度缩进。
- 节点操作：Restore → `session.navigate`，Branch → `session.branch`，Fork → `session.fork`，Label → `session.label`。
- `branch/fork` 按 capabilities 显示；Pi 不显示 branch。
- 操作后刷新 tree + snapshot，并通过 `onSessionChanged` 重载当前 SessionView。

### Goal

- 右侧 `Goal` tab；订阅 `goal.updated`。
- 支持 get/create/resume/pause/drop；create 支持 objective 和 token budget。
- 没有 goal 时显示创建表单；有 goal 时显示状态、tokens 和操作。

### Side questions

- Header 的 Side question 按钮打开 `BtwDialog`；订阅 `btw.record` / `btw.delta`。
- 支持 ask/cancel/history；记录不写入主 transcript。
- 运行中显示 streaming answer，可取消。

### Accounts

- Settings → 账号；OMP 通过 `auth.providers` / `auth.accounts` 加载。
- Login 打开 OMP 的 open_url；完成后刷新。
- Logout 按 provider + credentialId 移除；Pi 没有 auth，显示空状态。

### Word Prediction

- `ChatComposer` 在 `wordPrediction` capability 为真时 debounce 调用 `predict_word`。
- 预测文本显示在 composer 下方；Tab 接受并追加。
- 运行中、空 draft、无 capability 时不请求。
- OMP RPC 19.3 只暴露 `predict_word`；TUI 的“回复后预测下一句”没有 RPC，见 `subsystems/omp-rpc.md`，桌面不伪造。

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

### Terminal

Terminal pattern 分两层：

- chat 内的 shell tool 由 `ChainOfThought` step + `ToolDetails` 展示，使用 `CodeBlock` 输出命令结果。
- 输出优先读 `tool.result`，运行中读 `tool.partialResult`；同时兼容直接 `stdout/stderr/text` 和 OMP 的 `content[]` 结构。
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

Queue 映射到 OMP 的 `todo` 工具，而不是把消息队列混成 todo 队列：

- `TodoQueue` 从 `WorkspaceTool.result.details.phases` 读取真实任务状态：
  - `pending` / `in_progress` → “N to do”
  - `completed` → “N completed”
  - `abandoned` → “N abandoned”
- 每组用 `TraceCollapsible`，内部 `Trace` + `TraceLine`；图标按状态切 Circle / CircleDot / CircleCheck / CircleSlash。
- 只处理 `todo`（兼容 `writeTodos`）工具，且必须有 `details.phases`；否则仍走普通 tool card。
- 有真实 todo queue 时，底部 `TodoCard` 的 phase fallback 不重复显示。
- `QueueBar` 继续负责真正的消息队列：steering / follow-up，不伪装成 completed todo。

### Attachment

- 附件区在 `ChatComposer` 的 `InputGroupAddon align="block-start"`，不挂在 composer 外面。
- 外部文件拖入时，整个 chat pane 是投放区：`ChatDropSurface` 显示 Landing 欢迎页，松手在聊天区域任意位置都算；`Esc` 取消。
- 支持图片、PDF、文本/代码，最多 6 个；图片走 `PromptImage`，文本/PDF 由 main 转成 harness 可读的 `<file>` 文本块，不假装 core 原生支持任意文件。
- 图片、PDF、文本/代码在发送前显示可移除 chip；不支持的类型或超限文件显示具体错误并阻止发送。
- 文件选择器、拖入、粘贴、移除都走同一套分类与限制；空附件不占位；发送后清空。

### Message Queue

- `QueueBar` 只处理真实消息队列：`steering` / `followUp`。
- 操作走 `queue.remove` / `queue.promote` / `queue.clear`；不把 TodoQueue 当消息队列。
- 和 `TodoQueue` 的 pending/completed/abandoned 分开命名。

### Prompt Input

Prompt Input 按 pattern 使用 form 语义。运行中额外显示队列模式：

- `form onSubmit` 负责发送，Enter / Shift+Enter 由 textarea 处理；slash command 菜单打开时 Enter 优先选命令。
- 运行时 composer 显示“插入当前 / 下一轮”队列模式，分别发送 `streamingBehavior=steer/followUp`；Stop 单独保留。
- QueueBar 的 remove/promote/clear 由 `capabilities.queueRemove/queuePromote/queueClear` 控制；Pi 只显示 clear。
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

Model Selector 分两层，使用真实 core 数据，不复制 demo 的静态 provider 列表：

- trigger 用 `InputGroupButton size="sm" variant="outline"`：模型名 + 紧凑推理刻度环 + 当前会话上下文窗口，例如 `Opus 4.6 ◔ 200K`；环的 `title`/`aria-label` 给出「推理：中」，不在胶囊里重复等级文字。没有推理档位时省略环，没有 `contextUsage` 时省略窗口。
- 第一层是紧凑 `Popover`，宽度约 332px：当前模型置顶的 8 行短列表、行内等级、离散推理滑块和「浏览全部模型」。标题栏显示总数与当前会话上下文窗口；短列表顺序稳定，点击模型后不重排；不显示静态假标签。
- 第二层是 `Dialog`，主体是 18×7 周期表；槽位由 `provider/id` 的 FNV-1a 哈希决定，冲突线性探测，模型集稳定时槽位稳定。
- 盲格可见但不可聚焦、不可点击；只点亮真实模型。超过 126 个模型时表格只放前 126 个，并提示用搜索查找其余模型；周期表外匹配项在搜索时列出。
- 搜索在本地过滤已加载 catalog，非匹配格变暗但不移动；匹配数显示在标题栏。打开时请求真实 `model.picker`（空 query），没有静态假模型列表。
- 点击模型立即切换，面板保持打开；悬停只预览详情，不写状态。切换失败回滚选中态并显示原因。
- 滑块轨道 28px、圆钮 28px、命中区 44px；轨道用 Prism 的 22 颗确定性 DOM 星尘、energy 渐变覆盖层和到达档位刻度（3px，已到达亮白）。星尘/渐变由 CSS/DOM 完成，不塞进 Pixi；拖动时关闭圆钮过渡，点击/键盘换档使用弹簧过渡。
- 快速拖动时轨道填充必须保持 999px 圆角：填充层同时设置 `border-radius` 与 `clip-path: inset(0 round 999px)`，`pointerdown` 同步写 `data-dragging` 禁止宽度 transition；不要只依赖 React 状态，否则首帧会露出方角。
- 详情井显示名称、provider/id、角色、上下文超限和 badge；选中行额外显示当前会话上下文窗口；右侧是离散推理滑块，左侧「推理等级」，右侧文字值。
- 每个模型的 `thinking` 独立决定档位数量、吸附点和标签；绝不使用全局 `thinkingLevels`。只有 `thinking` 包含 `auto` 才显示自动档；无档位时显示“不支持调节”。
- 详情井滑块来源显示「已记住 / 会话当前 / 模型默认」；拖动预览，松手提交；点击轨道、键盘左右键都可提交；失败回滚并内联报错。紧凑面板不显示来源，避免重复占高。
- 切换模型后按目标模型重新确定等级并调用 `model.set` / `thinking.set`。
- 周期表键盘：roving tabindex；方向键移动、Home/End 到行首行尾、Enter/Space 切换、Esc 关闭。从完整表关闭后焦点回到 composer 模型触发器。
- 动效对齐 Prism：单元格入场 175ms、可用格 24ms 错峰且最多 72ms；hover 120ms、按下 scale(.93)、详情交换 140ms；面板打开 230ms、关闭 200ms。PixiJS 只负责周期表的聚光、选中粒子和冲击波；滑块星尘/渐变是 DOM/CSS，与 Prism 原实现一致。canvas `aria-hidden` 且不接指针，DOM 是唯一交互面。初始化失败或 WebGL 丢失时保留 CSS 动效。
- `prefers-reduced-motion` 时关闭 Pixi ticker 和装饰动画。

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

- trigger 显示 `round(percent)% context`，点击打开居中 `Dialog`（约 560px），不是 HoverCard/Popover；关闭后焦点回到 trigger。
- 左侧 rail 显示 `round(percent)%`、独立 WebGL2 水试管和 `used / limit`；右侧显示 `used / limit tok`、上下文进度条、当前模型、思考等级和用量明细。
- 水试管只表达真实百分比：水位 = `contextUsage.percent`，刻度 = `contextWindow` 的 25/50/75%。水面、波纹、气泡、悬停涟漪和拖动/点击反馈都是装饰动画，不编码未提供的上下文构成。
- 试管优先 WebGL2（固定步长浅水波 + 玻璃/弯月面/焦散/悬浮微粒）；上下文丢失时降级 2D canvas 和 CSS 试管。`prefers-reduced-motion` 冻结水面、气泡和面板动画。
- 上下文构成通过 `session.query` 的 `op: "context"` 请求 OMP 内置 `/context` 命令；core 只转发并解析 OMP 的 `command_output`，不在前端重算 token。分类、token、百分比和 Auto-Compact Buffer / Free Space 都按 OMP 返回的原值显示；没有该输出的 harness（如 Pi）隐藏整段，不补零、不猜分类。
- OMP 的 `/context` 输出可能是汇总分类（System prompt / System tools / System context / Instruction files / Skills / Messages / Auto-compact / Free），也可能是更细的 TUI 行；解析器支持已知标签、缩进的子项和 `<0.1%` 显示。不要根据 token 反推缺失的子分类。
- Input / Output / Reasoning / Cache Read / Cache Write 行来自最近一条 assistant message 的 `usage`；缺失的字段直接隐藏，不显示 0 或假数据。
- 会话累计只汇总真实 message usage；缓存字段存在时才显示。当前 OMP/Pi 都不提供 TTFT、TPS、quota window；这些行不显示。
- 没有 message usage 时只显示窗口总量、进度条、模型和思考等级，并显示「暂无本轮用量」。
- `contextUsage` 仍只负责 tokens / contextWindow / percent；上下文构成是独立的只读查询，打开面板时获取，不写入会话状态。

### Confirmation

Confirmation 分两种 UI，不能把所有 `ui.request` 都塞进 modal：

- `kind === "approval"`：在消息流末尾渲染 `ApprovalItem`，用 `Item variant="outline" size="sm"` + `ItemActions` + “拒绝/允许”按钮。
- `kind === "question"` 或其他 select / ask / input / editor / form / open_url：继续用 `UiRequestDialog`。
- 审批项不是 Trace activity；它需要用户显式回答，不能折叠进 “Thought/Researched” 里。
- 按钮调用 `core.respondUi(..., { confirmed })`；请求在收到 `ui.resolved` 前仍然存在，core 负责 fail closed，不在 UI 层假装已批准。
- 当前数据源是 `WorkspaceUiRequest`，不是外部 tool approval part；不新增客户端 SDK 依赖。
- 审批项没有关闭按钮；未回答的审批不能通过关闭弹层绕过。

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
- 摘要：运行中 `Researching`，完成 `Researched in N steps`，失败时带 `M failed`。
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
- `Sidebar.tsx`：Agents/Projects 分组、状态、harness mark、session 行。
- `SidePanel.tsx`：右栏 tab strip、宽度拖拽、surface 切换、空状态。
- `SessionView.tsx`：聊天状态、消息流、drop surface、提交/停止、checkpoint；时间线分组由 `timeline.ts` 生成。
- `ChatComposer.tsx`：composer 状态、slash command、模型选择、建议、队列菜单。
- `ChatDropSurface.tsx` / `ChatDropOverlay.tsx`：外部文件拖入的 Landing 欢迎页与整栏投放区。
- `useComposerAttachments.ts` / `ComposerAttachmentTray.tsx`：附件分类、限制、预览、移除与发送前准备。
- `ApprovalItem.tsx`：消息流内审批项；只处理 approval，问题/表单仍走 `UiRequestDialog`。
- `InlineCitation.tsx`：正文末尾的来源 chip 与 HoverCard；`SourcesBlock` 只做无正文 fallback。
- `MessageActions.tsx`：消息 footer 的复制动作；编辑、like/dislike/retry 未接入。
- `TodoQueue.tsx`：从 `todo` tool details 读取真实任务状态，渲染 pending / completed / abandoned。
- `TaskCard.tsx`：可复用的 task 标题 + 步骤卡；由 `SubagentCard` 使用。
- `MessageBody.tsx`：消息 part → Message/Bubble/Tool/Thinking/Sources。
- `ContextMeter.tsx`、`ThinkingBlock.tsx`、`ChainOfThought.tsx`、`ToolDetails.tsx`、`ToolResults.tsx`、`TodoCard.tsx`、`QueueBar.tsx`、`CheckpointBar.tsx`、`SourcesBlock.tsx`、`SuggestionsBar.tsx`、`WorkingRow.tsx`、`ModelPicker.tsx`、`UiRequestDialog.tsx`。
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
| canvas | `#f3f0e8` | shell 底面、窗口背景 |
| surface | `#fffdf8` | sidebar / chat / dock islands、Dialog、Composer |
| overlay | `rgb(37 35 30 / 22%)` | 模态遮罩 |
| border | `rgb(37 35 30 / 10%)` | island 默认 1.2px（可调）/ card 1px border |
| muted-foreground | `#8a867c` | 次要文字 |
| primary | `#25231e` | 主要文字/按钮 |
| brand-1 | 派生自调色板，默认 `#0f766e` | 强调边框/图标/渐变起点 |
| brand-2 | 派生自调色板，默认 `#0891b2` | 渐变终点/次级强调 |
| brand-soft / brand-strong | 派生自调色板 | 浅色背景/深色强调 |

- 字体沿用系统无衬线；代码/终端用 mono。
- 调色板在「设置 → 外观」中配置：默认薄荷 `#14b8a6`，支持预设和自定义 hex；`react-colorful` 只负责色域/Hue 选择，外层用 shadcn Popover/InputGroup composition。所有 `brand-*`、图表强调色、Pixi 效果色由同一个 accent 派生；状态色（working/blocked/done/error）和 Context 分类色使用独立变量，不随 accent 混色。OMP 官方品牌渐变固定，不参与调色板。
- 圆角：控件 6–10px，主要 surface 12–16px；不使用大圆角卡片套卡片。
- 阴影只用于浮层，不用于静态分栏。
- preset 使用 `radix-vega`，`styles-vega.css` 提供 `cn-*` 组件样式。
- 图标来自 Lucide；OMP/Pi 是官方 SVG，不能替换。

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

- 只有两个 Chat header toggle；图标按钮都有 `aria-label` 和 title。
- 菜单/弹层用 Radix：Esc 关闭、焦点返回触发控件。
- tab/row 有 active 状态；关闭 tab 后保留 pane 状态。
- 附件、suggestion、checkpoint restore、test/stack 展开都必须可键盘操作。
- 滚动使用浏览器原生 + message scroller 的 scroll anchor；不每帧写 `scrollTop`。
- 空、加载、错误、禁用都有具体文案。
- `prefers-reduced-motion` 下不播放装饰动画。

## 10. 响应式

| 宽度 | 行为 |
| --- | --- |
| ≥1180 | sidebar 300px，右栏默认 460/可拖至 70% |
| 960–1180 | sidebar 260px，右栏约 55% workspace |
| <960 | 右栏变 sheet，不压缩聊天 |
| 800×700 | 验证 sheet、tab 溢出、composer、空状态 |

## 11. 验证

- `just check`：docs/layout/component hash/contracts/Go/typecheck/Vitest。
- `just check-components`：42 个受保护文件与 lock 一致。
- 实际 Electron smoke：窗口、左侧栏、右侧 dock、browser 原生视图、terminal、settings。
- 入口：`pnpm --dir apps/desktop dev` 或打包后的 `/Applications/odela.app`。
