# Pi RPC 能力清单与 odela 接入

## 阅读方式

| 标记 | 含义 |
|---|---|
| ✅ | 已接，用户能在界面使用 |
| ◐ | adapter 已接，但 UI 没入口或只展示 |
| ○ | 未接 |
| — | Pi 没有这个能力 |

官方基线：Pi `1.8.0`。官方来源：[RPC Commands](https://pi.dev/docs/latest/rpc-commands)、[JSON Event Stream](https://pi.dev/docs/latest/json)、[RPC Extension UI](https://pi.dev/docs/latest/rpc-extension-ui)。

口径：命令 = 官方 RPC Commands；事件 = 官方 JSON Event Stream；UI = 官方 RPC Extension UI。`session` header 只属于 JSON 模式，不算 RPC 事件。

## 1. 用户界面总览

### 组件来源口径

桌面端是 Electron + React + shadcn/ui（Radix）。除 Browser 页面内容外，主界面都是 renderer 的 DOM；Browser 是 main 管理的 `WebContentsView`。

| 标签 | 含义 |
|---|---|
| shadcn/ui + Radix | 仓库内的组件源码与可访问行为 |
| AI Elements 模式 | 聊天、消息、工具卡等 AI 界面组合方式 |
| Electron main | 窗口、系统对话框、通知、剪贴板、原生视图 |
| 原生视图 | Browser pane 的 `WebContentsView` |
| terminal host | main 的 `TerminalHost` + `node-pty`；utility 隔离待做 |

| 界面 | 实现 | 它负责什么 |
|---|---|---|
| Shell / Sidebar | shadcn `Tabs` / `Command` / `Button` + Radix | 窗口布局、Spaces、会话列表、右栏 dock |
| Header | shadcn `Button` / `DropdownMenu` / `Popover` | 标题、Session tree、Compact 入口 |
| Composer | 编辑器 + shadcn `Button` / `Popover` | 输入、附件、图片、模型/推理/权限、发送/停止 |
| Running line | renderer 组件 + CSS / WAAPI | 剑标、计时、当前动作、Working 流光 |
| Transcript | 原生滚动容器 + Markdown 渲染 + shadcn 卡片 | 用户消息、Markdown、thinking、工具卡、错误、完成 |
| 请求卡 | shadcn `Item` / `Button` / 表单控件 + Radix | 审批、单选、文本输入、编辑器；消息流内卡片，不用 modal |
| Queue strip | DOM 列表 + shadcn `Badge` | steer/follow-up chips |
| Session tools | shadcn `Popover` / `Command` / `Checkbox` | 会话树、Compact、工作区信息 |
| Subagents pane | 列表 + 原生滚动 | 从工具结果和 `pi-subagents` widget 观察子代理 |
| Files pane | 文件树 + 编辑器 + diff 视图 | 文件树、编辑、diff、预览 |
| Browser pane | main `WebContentsView` + renderer 标签/地址栏 | 标签、地址栏、导航、页面内容 |
| Terminal pane | main 的 `TerminalHost` + `node-pty` + renderer 终端组件 | 终端 |
| Settings | shadcn `Tabs` / `Select` / `Switch` / `Slider` | 智能体、外观、通知、对话显示、Accounts（CLI-only） |
| 系统交互 | Electron `dialog` / `Notification` / `clipboard` | 选目录、系统通知、粘贴图片/文件 |

## 2. UI/UX 是怎么接进来的

| 用户操作 | 实现 | 背后发生什么 |
|---|---|---|
| 输入后发送 | Composer 编辑器 + shadcn `Button` | renderer 经 main 发 workspace `prompt` → core → Pi `prompt`；成功后清空草稿并进入工作态 |
| 运行中停止 | Composer `Button` | workspace `abort` → Pi `abort`；运行行和 Composer 动效停止 |
| 附件/图片 | Electron `dialog` / drop / `clipboard` + renderer 缩略图 | 图片 → workspace `prompt.images` → Pi `prompt.images`；文本/PDF 由 desktop 转 `<file>` 文本块，不走 RPC 附件 |
| 审批/选择/输入 | shadcn 表单控件 + Radix | Pi `extension_ui_request` → `ui.requested` → 聊天末尾卡片 → 回答回 Pi |
| 模型切换 | shadcn `Popover` + `Command` | Pi `get_available_models` 读列表，`set_model` 切换 |
| 推理切换 | shadcn `Popover` / `Switch` | Pi `set_thinking_level`；没有 auto |
| 权限 | —（不注入） | Pi 标准：不做内建审批；依赖 OS/容器/project trust/用户扩展 |
| slash 命令 | shadcn `Command` | `get_commands` → slash 菜单 |
| 工具调用 | 工具卡 + diff 视图 | Pi `tool_execution_*` → 工具卡；可能打开 diff、Files、Browser |
| 完成/失败 | Electron `Notification` | `agent_end` + `agent_settled` → 结束运行行、Composer 反馈、通知 |
| 会话树 | shadcn `Popover` / `Command` / `Checkbox` | `get_entries` / `get_tree` / `fork` / `clone` |
| Compact | shadcn `Popover` / `Button` | Pi `compact` |
| 子代理 | 列表 + 原生滚动 | `task` 工具结果 + `pi-subagents` 的 `setWidget` |
| 登录 | shadcn `Button` / 表单 | Pi 没有 auth RPC；Settings 显示 CLI-only |
| Working state | renderer + CSS / WAAPI | Composer 渐变描边/呼吸光；不是设置项 |

## 3. Pi 官方命令

> `UI 组件` 使用第 1 节的界面名；`—` 表示没有界面入口。

### 3.1 Prompting

| 能力 | odela | UI 组件 |
|---|---|---|
| `prompt` 发送输入 | ✅ Composer 输入、附件、图片 | Composer |
| `steer` 运行中注入 | ✅ Composer 队列模式 | Composer |
| `follow_up` 运行后排队 | ✅ Composer 队列模式 | Composer |
| `abort` 停止 | ✅ Stop 按钮、双击 Esc | Composer Stop |
| `clear_queue` 清空队列 | ✅ QueueBar（按 capability） | Queue strip |
| `new_session` 新会话 | ◐ adapter 方法已接；新会话仍由 core/Spaces 负责，缺 workspace 命令 | — |

### 3.2 State

| 能力 | odela | UI 组件 |
|---|---|---|
| `get_state` 状态 | ✅ 模型、thinking、session file、context；JSONL 上限提升到 64 MiB | Composer |
| `get_messages` 全量消息 | ✅ `session.query` | —（API） |

### 3.3 Model

| 能力 | odela | UI 组件 |
|---|---|---|
| `set_model` 切模型 | ✅ 模型 chip/popover | Composer → Model |
| `get_available_models` 模型列表 | ✅ 桌面模型列表 | Composer → Model |
| `cycle_model` 循环模型 | ✅ 会话菜单 → 运行控制；`null` 表示无模型可切 | 会话操作 → 运行控制 |

### 3.4 Thinking

| 能力 | odela | UI 组件 |
|---|---|---|
| `set_thinking_level` 切推理 | ✅ reasoning chip | Composer → Reasoning |
| `cycle_thinking_level` 循环推理 | ✅ 会话菜单 → 运行控制；`null` 表示模型不支持 thinking | 会话操作 → 运行控制 |
| `get_available_thinking_levels` 可用等级 | ◐ adapter 方法已接；界面仍用模型目录里的 levels | — |

### 3.5 Queue modes

| 能力 | odela | UI 组件 |
|---|---|---|
| `set_steering_mode` steering 策略 | ✅ 会话菜单 → 运行控制 | 会话操作 → 运行控制 |
| `set_follow_up_mode` follow-up 策略 | ✅ 会话菜单 → 运行控制 | 会话操作 → 运行控制 |

### 3.5.1 Approval and compaction boundary

- odela 不注入 Pi permission extension，也不提供审批模式；Pi 按自己的 project trust / OS/容器隔离运行。用户扩展若发出 `extension_ui_request`，odela 只桥接 `confirm`/`select` 等请求，不改变 Pi 策略。
- Pi 的 `compaction.enabled` 默认开启；odela 不覆盖默认值，只提供手动 `compact` 和运行控制里的 `set_auto_compaction`。压缩方法仍只有 Pi 的 LLM 总结路径。`compaction_start/end` 映射为 workspace `compaction.updated`；chat 时间线 marker 统一，tokensAfter 只有估算值时标“约”。

### 3.6 Compaction

| 能力 | odela | UI 组件 |
|---|---|---|
| `compact` 压缩 | ✅ HeaderActions 手动压缩 | Header → Compact |
| `set_auto_compaction` 自动压缩 | ✅ 会话菜单 → 运行控制；初始值取 Pi `get_state.autoCompactionEnabled` | 会话操作 → 运行控制 |

### 3.7 Retry

| 能力 | odela | UI 组件 |
|---|---|---|
| `set_auto_retry` 自动重试 | ✅ 会话菜单 → 运行控制；Pi 的 `get_state` 不返回初始值，确认后才有状态 | 会话操作 → 运行控制 |
| `abort_retry` 停止重试 | ✅ 会话菜单 → 运行控制；取消产生的 `Retry cancelled` 不算错误 | 会话操作 → 运行控制 |

### 3.8 Shell

| 能力 | odela | UI 组件 |
|---|---|---|
| `bash` RPC shell | ○ API 可用；目标独立 Pi Shell tab；在 Pi 上下文中执行，输出进入模型上下文，不是独立 Terminal pane | Pi Shell |
| `abort_bash` 停止 shell | ○ API 可用；目标 Pi Shell 的 Stop | Pi Shell |

### 3.9 Session

| 能力 | odela | UI 组件 |
|---|---|---|
| `get_session_stats` 统计 | ○ API 可用；目标 Session details | 会话菜单 → Session details |
| `export_html` 导出 | ○ API 可用；目标 HTML 导出 | 会话菜单 → Export as HTML |
| `switch_session` 切会话 | ○ API 可用，桌面无入口 | — |
| `fork` fork | ✅ Session tree | Session tree |
| `clone` clone | ✅ Session tree | Session tree |
| `get_fork_messages` fork 消息 | ✅ `session.query` | —（API） |
| `get_entries` entries | ✅ Session tree | Session tree |
| `get_tree` tree | ✅ Session tree | Session tree |
| `get_last_assistant_text` 最后回复 | ✅ `session.query`；目标 Copy last reply | 会话菜单 |
| `set_session_name` 改标题 | ✅ adapter 已接；桌面没有独立重命名入口 | Header / Sidebar（无入口） |
| `get_commands` 命令目录 | ✅ Composer slash 菜单 | Composer / slash |

### 3.10 Pi 不提供的能力

| 能力 | odela | UI 组件 |
|---|---|---|
| Goal | — 不显示入口 | — |
| BTW | — 不显示入口 | — |
| Auth RPC | — Settings 显示 CLI-only | Settings → Accounts（CLI-only） |
| Host tools / Host URI | — 不显示入口 | — |
| Word prediction | — 不显示 ghost text | — |
| ask / form / open_url | — 不显示对应卡片 | — |
| 单条 queue remove/promote | — Pi 1.8 没有该 RPC | Queue strip（无入口） |

## 4. Pi 官方事件

> `UI 组件` 使用第 1 节的组件名；`—` 表示没有界面入口。来源见第 1 节。

### 4.1 生命周期

| 事件 | odela | UI 组件 |
|---|---|---|
| `agent_start` | ◐ 不单独显示，`turn_start` 建 turn | Running line（不单独） |
| `agent_end` | ✅ 收尾消息；不代表 Pi 不再继续 | Running line |
| `agent_settled` | ✅ 结束 session/turn，运行行消失 | Running line / Composer |
| `turn_start` | ✅ 运行行出现、Composer 工作态 | Running line / Composer |
| `turn_end` | ✅ 本轮结束 | Running line |

### 4.2 消息和工具

| 事件 | odela | UI 组件 |
|---|---|---|
| `message_start` | ✅ 新消息占位 | Transcript |
| `message_update` | ✅ 流式文本/thinking | Transcript |
| `message_end` | ✅ 权威消息 | Transcript |
| `tool_execution_start` | ✅ 工具卡 | Transcript / tool card |
| `tool_execution_update` | ✅ 工具卡更新 | Transcript / tool card |
| `tool_execution_end` | ✅ 工具卡完成 | Transcript / tool card |

### 4.3 UI 和会话

| 事件 | odela | UI 组件 |
|---|---|---|
| `extension_ui_request` | ✅ 审批/输入卡 | Request card |
| `queue_update` | ✅ queue chips | Queue strip |
| `session_info_changed` | ✅ 标题 | Header / Sidebar |
| `thinking_level_changed` | ✅ reasoning chip | Composer → Reasoning |
| `compaction_start` / `compaction_end` | ✅ `compaction.updated`；失败同时 error | CompactionNotice / Header → Compact |
| `auto_retry_start` / `auto_retry_end` | ◐ 重试中显示可重试错误；成功静默 | Running line |
| `entry_appended` | ○ 忽略 | — |
| `summarization_retry_scheduled` | ○ 忽略 | — |
| `summarization_retry_attempt_start` | ○ 忽略 | — |
| `summarization_retry_finished` | ○ 忽略 | — |
| `bash_execution_update` | ○ 忽略，因为没有接 bash 命令 | Terminal pane（未接） |
| `extension_error` | ✅ 显示 error | Transcript |

## 5. Pi UI 请求方法

| 方法 | odela | UI 组件 |
|---|---|---|
| `select` 选择 | ✅ 原生选项卡 | Request card |
| `confirm` 确认/审批 | ✅ 原生审批卡 | Request card |
| `input` 输入 | ✅ 原生输入 | Request card |
| `editor` 编辑器 | ✅ 原生多行编辑 | Request card |
| `cancel` 取消 | — 取消是 `extension_ui_response.cancelled`，不是请求方法 | Request card（响应） |
| `notify` 通知 | ○ 忽略 | — |
| `setStatus` 状态栏 | ○ 忽略 | — |
| `setWidget` widget | ◐ 只处理 `pi-subagents` | Subagents pane |
| `setTitle` 标题 | ○ 忽略 | — |
| `set_editor_text` 编辑器文字 | ○ 忽略 | — |
| `ask` / `form` / `open_url` | — Pi 没有 | — |

### 5.1 Pi UI 回包

| 帧 | 方向 | odela | UI 组件 |
|---|---|---|---|
| `extension_ui_response` | host → Pi | ✅ 回答 Request card；取消用 `cancelled: true` | Request card |

## 6. 用户会感觉缺什么

| 缺口 | 影响 |
|---|---|
| 运行中改写的 steer/follow-up | 只能等当前 turn |
| 队列 chip 编辑 | Pi 只支持 clear；remove/promote 按 capability 隐藏 |
| Pi shell 实时输出 | adapter 累积 `bash_execution_update`；目标增加 workspace 流式事件并在 Pi Shell tab 展示 |
| Pi shell 与 Terminal | 目标拆成独立 Pi Shell tab；Pi shell 输出进入模型上下文，和独立 Terminal pane 不是同一条流 |
| 消息分页 | 长会话可能内存增长 |
| 子代理管理 | 只能观察，不能 wait/close/fork |
| new_session | adapter 方法已接，缺 workspace 命令与 UI 路径 |

## 7. 先补什么

| 顺序 | 事项 |
|---|---|
| 1 | `new_session` 命令接线（还是由 core/Spaces 新会话？先定产品路径） |
| 2 | host UI 通知（`notify` / `setStatus` / `setTitle` / `set_editor_text`）的 workspace 事件 |
| 3 | queue 编辑 UI（Pi 仍只支持 clear） |
| 4 | Pi shell 运行中实时输出面板 |

## 8. 代码落点

| 层 | 文件 |
|---|---|
| core 适配 | `apps/core/internal/harness/pi/` |
| Composer | `apps/desktop/src/renderer/src/features/chat/composer/` |
| 运行行 | `apps/desktop/src/renderer/src/features/chat/working-line/` |
| 聊天记录 | `apps/desktop/src/renderer/src/features/chat/transcript/` |
| 审批/输入 | `apps/desktop/src/renderer/src/features/chat/requests/` |
| 会话工具 | `apps/desktop/src/renderer/src/features/chat/session-tools/` |
| 子代理 | `apps/desktop/src/renderer/src/features/panes/subagents/` |
| 设置 | `apps/desktop/src/renderer/src/features/settings/` |

## 9. 一句话

**Pi 是普通 RPC，不是 rpc-ui。odela 把 Pi 的 RPC 事件翻译成 workspace 事件，再用同一套 Composer、聊天记录、审批卡和会话工具呈现。**

core 侧主路径已通，桌面端随 Electron 迁移重建；完整 RPC 客户端还差 new_session 命令接线、host UI 通知和 queue 编辑入口。
