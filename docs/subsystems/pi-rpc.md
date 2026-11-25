# Pi RPC 能力清单与 odela 接入

## 阅读方式

| 标记 | 含义 |
|---|---|
| ✅ | 已接，用户能在界面使用 |
| ◐ | adapter 已接，但 UI 没入口或只展示 |
| ○ | 未接 |
| — | Pi 没有这个能力 |

官方基线：Pi `1.6.0`。官方来源：[RPC Commands](https://pi.dev/docs/latest/rpc-commands)、[JSON Event Stream](https://pi.dev/docs/latest/json)、[RPC Extension UI](https://pi.dev/docs/latest/rpc-extension-ui)。

口径：命令 = 官方 RPC Commands；事件 = 官方 JSON Event Stream；UI = 官方 RPC Extension UI。`session` header 只属于 JSON 模式，不算 RPC 事件。

## 1. 用户界面总览

### 组件来源口径

| 标签 | 含义 |
|---|---|
| MyGo 控件 | `mygo/ui`、`ui/editor`、`ui/markdown` 自带的原生控件 |
| odela 自绘 | 基于 MyGo 原语组合的复合组件，不是 HTML/CSS/JS |
| MyGo 插件 | `mygo/plugins/*`，例如终端 |
| MyGo API | `mygo.Dialog`、`mygo.Notification`、`mygo.Clipboard` |
| WebView | `ui.WebView`；壳是 MyGo 原生，里面是网页 |

除 Browser 的页面内容外，主界面全部是 MyGo 原生渲染。

| 界面 | UI 组件（来源） | 它负责什么 |
|---|---|---|
| Shell / Sidebar | `ui.TabsBase` + `ui.List` + `ui.TextInput` + `ui.ButtonBase` + `ui.Menu`（MyGo 控件） | 窗口布局、Spaces、会话列表、右栏 dock |
| Header | `ui.Row` + `ui.Button` + `ui.PopoverBase`（MyGo 控件；入口自绘） | 标题、Session tree、Compact 入口 |
| Composer | `ui/editor.View` + `ui.ButtonBase` + `ui.PopoverBase` + `ui.TextInput`（MyGo 控件；外框自绘） | 输入、附件、图片、模型/推理/权限、发送/停止 |
| Running line | `ui.Text` + `ui.Icon` + `ui.Painter`（odela 自绘） | 剑标、计时、当前动作、Working 流光 |
| Transcript | `ui.Scroll` + `ui/markdown.View` + `ui.ButtonBase` + `ui.Image`（MyGo 控件；卡片自绘） | 用户消息、Markdown、thinking、工具卡、错误、完成 |
| 请求卡 | `ui.Button` + `ui.TextInput` + `ui.TextArea`（MyGo 控件） | 审批、单选、文本输入、编辑器 |
| Queue strip | `ui.Row` + `ui.Text`（odela 自绘） | steer/follow-up chips |
| Session tools | `ui.Popover` + `ui.List` + `ui.ButtonBase` + `ui.TextInput` + `ui.Checkbox`（MyGo 控件；卡片自绘） | 会话树、Compact、工作区信息 |
| Subagents pane | `ui.List` + `ui.Scroll` + `ui.ButtonBase`（MyGo 控件；行自绘） | 从工具结果和 `pi-subagents` widget 观察子代理 |
| Files pane | `ui.TreeBase` + `ui/editor.View` + `ui/editor.DiffView` + `ui.DialogBase`（MyGo 控件） | 文件树、编辑、diff、预览 |
| Browser pane | `ui.TabsBase` + `ui.TextInput` + `ui.Button` + `ui.WebView`（MyGo 控件；页面内容 WebView） | 标签、地址栏、导航、页面内容 |
| Terminal pane | `mygo/plugins/terminal` + `ui.Button`（MyGo 插件 + 控件） | libghostty-vt 终端 |
| Settings | `ui.TabsBase` + `ui.Select` + `ui.Switch` + `ui.Slider` + `ui.Button`（MyGo 控件；效果卡自绘） | 外观、减少动效、Working Effects、Accounts（CLI-only） |
| 系统交互 | `mygo.Dialog` + `mygo.Notification` + `mygo.Clipboard`（MyGo API） | 选目录、系统通知、粘贴图片/文件 |

## 2. UI/UX 是怎么接进来的

| 用户操作 | UI 组件（来源） | 背后发生什么 |
|---|---|---|
| 输入后发送 | `ui/editor.View` + `ui.Button`（MyGo 控件） | desktop 发 workspace `prompt` → core → Pi `prompt`；成功后清空草稿并进入工作态 |
| 运行中停止 | `ui.Button`（MyGo 控件） | workspace `abort` → Pi `abort`；运行行和 Composer 动效停止 |
| 附件/图片 | `mygo.Dialog` + `mygo.Clipboard` + `ui.Image`（MyGo API/控件） | 原生选择或粘贴 → workspace `prompt.images` → Pi `prompt.images` |
| 审批/选择/输入 | `ui.Button` + `ui.TextInput` + `ui.TextArea`（MyGo 控件） | Pi `extension_ui_request` → `ui.requested` → 聊天末尾卡片 → 回答回 Pi |
| 模型切换 | `ui.PopoverBase` + `ui.TextInput` + `ui.List`（MyGo 控件） | Pi `get_available_models` 读列表，`set_model` 切换 |
| 推理切换 | `ui.PopoverBase` + `ui.Switch` + `ui.ButtonBase`（MyGo 控件） | Pi `set_thinking_level`；没有 auto |
| 权限切换 | `ui.PopoverBase` + `ui.RadioGroup`（MyGo 控件） | 生成的 `tool_call` extension + `ODELA_PI_RUNTIME_MODE` |
| slash 命令 | `ui.List` + `ui.ButtonBase`（MyGo 控件） | `get_commands` → slash 菜单 |
| 工具调用 | `ui.ButtonBase` + `ui.Image` + `ui/editor.DiffView`（MyGo 控件） | Pi `tool_execution_*` → 工具卡；可能打开 diff、Files、Browser |
| 完成/失败 | `mygo.Notification`（MyGo API） | `agent_end` + `agent_settled` → 结束运行行、Composer 反馈、通知 |
| 会话树 | `ui.Popover` + `ui.List` + `ui.TextInput` + `ui.Checkbox`（MyGo 控件） | `get_entries` / `get_tree` / `fork` / `clone` |
| Compact | `ui.PopoverBase` + `ui.Button` + `ui.TextInput`（MyGo 控件） | Pi `compact` |
| 子代理 | `ui.List` + `ui.Scroll`（MyGo 控件） | `task` 工具结果 + `pi-subagents` 的 `setWidget` |
| 登录 | `ui.Text`（MyGo 控件） | Pi 没有 auth RPC；Settings 显示 CLI-only |
| Working Effect | `ui.Painter` + `ui.Path` + `ui.ConicGradient`（odela 自绘） | 本地设置；只改变 Composer 外轮廓动画 |

## 3. Pi 官方命令

> `UI 组件` 使用第 1 节的组件名；`—` 表示没有界面入口。来源（MyGo 控件 / odela 自绘）见第 1 节。

### 3.1 Prompting

| 能力 | odela | UI 组件 |
|---|---|---|
| `prompt` 发送输入 | ✅ Composer 输入、附件、图片 | Composer |
| `steer` 运行中注入 | ◐ adapter 用 `prompt.streamingBehavior` 支持，界面没有入口 | —（无入口） |
| `follow_up` 运行后排队 | ◐ adapter 支持，界面没有入口 | —（无入口） |
| `abort` 停止 | ✅ Stop 按钮、双击 Esc | Composer Stop |
| `clear_queue` 清空队列 | ◐ adapter 已接，UI 没有按钮 | Queue strip（无按钮） |
| `new_session` 新会话 | ○ 未接，新会话由 core/Spaces 负责 | — |

### 3.2 State

| 能力 | odela | UI 组件 |
|---|---|---|
| `get_state` 状态 | ✅ 模型、thinking、session file、context | Composer |
| `get_messages` 全量消息 | ○ 未接，transcript 从事件/native file 重建 | — |

### 3.3 Model

| 能力 | odela | UI 组件 |
|---|---|---|
| `set_model` 切模型 | ✅ 模型 chip/popover | Composer → Model |
| `get_available_models` 模型列表 | ✅ 桌面模型列表 | Composer → Model |
| `cycle_model` 循环模型 | ○ 未接 | — |

### 3.4 Thinking

| 能力 | odela | UI 组件 |
|---|---|---|
| `set_thinking_level` 切推理 | ✅ reasoning chip | Composer → Reasoning |
| `cycle_thinking_level` 循环推理 | ○ 未接 | — |
| `get_available_thinking_levels` 可用等级 | ○ 未接，用模型目录里的 levels | — |

### 3.5 Queue modes

| 能力 | odela | UI 组件 |
|---|---|---|
| `set_steering_mode` steering 策略 | ○ 未接 | — |
| `set_follow_up_mode` follow-up 策略 | ○ 未接 | — |

### 3.6 Compaction

| 能力 | odela | UI 组件 |
|---|---|---|
| `compact` 压缩 | ✅ HeaderActions 手动压缩 | Header → Compact |
| `set_auto_compaction` 自动压缩 | ○ 未接 | — |

### 3.7 Retry

| 能力 | odela | UI 组件 |
|---|---|---|
| `set_auto_retry` 自动重试 | ○ 未接 | — |
| `abort_retry` 停止重试 | ○ 未接 | — |

### 3.8 Shell

| 能力 | odela | UI 组件 |
|---|---|---|
| `bash` RPC shell | ○ 未接 | Terminal pane（独立） |
| `abort_bash` 停止 shell | ○ 未接 | Terminal pane（独立） |

### 3.9 Session

| 能力 | odela | UI 组件 |
|---|---|---|
| `get_session_stats` 统计 | ✅ context 使用量 | Composer |
| `export_html` 导出 | ○ 未接 | — |
| `switch_session` 切会话 | ○ 未接 | — |
| `fork` fork | ✅ Session tree | Session tree |
| `clone` clone | ✅ Session tree | Session tree |
| `get_fork_messages` fork 消息 | ○ 未接 | — |
| `get_entries` entries | ✅ Session tree | Session tree |
| `get_tree` tree | ✅ Session tree | Session tree |
| `get_last_assistant_text` 最后回复 | ○ 未接 | — |
| `set_session_name` 改标题 | ✅ adapter 已接；桌面没有独立重命名入口 | Header / Sidebar（无入口） |
| `get_commands` 命令目录 | ✅ Composer slash 菜单 | Composer / slash |

### 3.10 Pi 没有的 OMP 能力

| 能力 | odela | UI 组件 |
|---|---|---|
| Goal | — 不显示入口 | — |
| BTW / Recap | — 不显示入口 | — |
| Auth RPC | — Settings 显示 CLI-only | Settings → Accounts（CLI-only） |
| Host tools / Host URI | — 不显示入口 | — |
| Word prediction | — 不显示 ghost text | — |
| ask / form / open_url | — 不显示对应卡片 | — |
| 单条 queue remove/promote | — Pi 1.6 没有该 RPC | Queue strip（无入口） |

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
| `compaction_start` / `compaction_end` | ◐ 失败提示/成功刷新；没有进度面板 | Header → Compact |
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
| 队列 chip 编辑 | 能看到但不能删/提升 |
| 自动重试/压缩 | 没有开关，只看到错误/状态 |
| Pi shell | 终端 pane 与 Pi 上下文分离 |
| 会话统计/导出/切换/handoff | 只能用 core 的恢复和 Spaces |
| 消息分页 | 长会话可能内存增长 |
| 子代理管理 | 只能观察，不能 wait/close/fork |
| cycle model/thinking | 只能从列表选 |

## 7. 先补什么

| 顺序 | 事项 |
|---|---|
| 1 | `get_messages` |
| 2 | `switch_session` / `new_session` / `get_fork_messages` |
| 3 | `set_auto_retry` / `set_auto_compaction` / `abort_retry` |
| 4 | `cycle_model` / `cycle_thinking_level` |
| 5 | `bash` / `abort_bash` |
| 6 | queue 编辑 UI |

## 8. 代码落点

| 层 | 文件 |
|---|---|
| core 适配 | `apps/core/internal/harness/pi/` |
| Composer | `apps/desktop/internal/panes/chat/composer*.go` |
| 运行行 | `working_row.go`、`working_shimmer.go` |
| 聊天记录 | `view.go`、`transcript.go`、`tool_view.go` |
| 审批/输入 | `requests.go` |
| 会话工具 | `session_tree.go`、`compact.go` |
| 子代理 | `apps/desktop/internal/panes/subagents/` |
| 设置 | `apps/desktop/internal/settings/` |

## 9. 一句话

**Pi 是普通 RPC，不是 rpc-ui。odela 把 Pi 的 RPC 事件翻译成 workspace 事件，再用同一套原生 Composer、聊天记录、审批卡和会话工具呈现。**

Pi 主路径已通；完整 RPC 客户端还差会话管理、自动重试/压缩、cycle 和 shell。
