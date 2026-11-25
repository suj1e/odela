# OMP RPC-UI 能力清单与 odela 接入

## 阅读方式

| 标记 | 含义 |
|---|---|
| ✅ | 已接，用户能在界面使用 |
| ◐ | adapter 已接，但 UI 没入口或只展示 |
| ○ | 未接 |
| — | harness 没有 |

官方基线：OMP `19.1.1`。当前 adapter fixture：`19.0.1`。官方来源：[OMP RPC](https://omp.sh/docs/rpc)。

V2 策略：odela 要求启动必须协商 v2，不支持或协商失败的 OMP 会 Spawn 失败，已创建的 session 记录标 failed；v1 仍是 `ready`、协商和普通帧的 JSONL 底座，不是降级路径。设计见 [ADR-0007](../decisions/0007-omp-rpc-v2.md)。

口径：命令 = 19.1.1 官方 RPC 表 + adapter 扩展；事件 = 官方 stdout 事件表 + 19.0 兼容/扩展帧；UI 方法 = 官方 extension UI 子协议 + 19.0 兼容。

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
| Header | `ui.Row` + `ui.Button` + `ui.PopoverBase`（MyGo 控件；入口自绘） | 标题、Session tree、Goal、Compact、Recap 入口 |
| Composer | `ui/editor.View` + `ui.ButtonBase` + `ui.PopoverBase` + `ui.TextInput`（MyGo 控件；外框自绘） | 输入、附件、图片、模型/推理/权限、发送/停止 |
| Running line | `ui.Text` + `ui.Icon` + `ui.Painter`（odela 自绘） | 剑标、计时、当前动作、Working 流光 |
| Transcript | `ui.Scroll` + `ui/markdown.View` + `ui.ButtonBase` + `ui.Image`（MyGo 控件；卡片自绘） | 用户消息、Markdown、thinking、工具卡、错误、完成 |
| 请求卡 | `ui.Button` + `ui.TextInput` + `ui.TextArea` + `ui.Select` + `ui.Radio` + `ui.Checkbox`（MyGo 控件） | 审批、确认、选择、输入、OMP 表单 |
| Queue strip | `ui.Row` + `ui.Text`（odela 自绘） | steer/follow-up chips |
| Session tools | `ui.Popover` + `ui.List` + `ui.ButtonBase` + `ui.TextInput` + `ui.Checkbox`（MyGo 控件；卡片自绘） | 会话树、Goal、Compact、BTW、Todo |
| Subagents pane | `ui.List` + `ui.Scroll` + `ui.ButtonBase`（MyGo 控件；行自绘） | 子代理活动与 transcript |
| Files pane | `ui.TreeBase` + `ui/editor.View` + `ui/editor.DiffView` + `ui.DialogBase`（MyGo 控件） | 文件树、编辑、diff、预览 |
| Browser pane | `ui.TabsBase` + `ui.TextInput` + `ui.Button` + `ui.WebView`（MyGo 控件；页面内容 WebView） | 标签、地址栏、导航、页面内容 |
| Terminal pane | `mygo/plugins/terminal` + `ui.Button`（MyGo 插件 + 控件） | libghostty-vt 终端 |
| Settings | `ui.TabsBase` + `ui.Select` + `ui.Switch` + `ui.Slider` + `ui.Button`（MyGo 控件；效果卡自绘） | 外观、减少动效、Working Effects、Accounts |
| 系统交互 | `mygo.Dialog` + `mygo.Notification` + `mygo.Clipboard`（MyGo API） | 选目录、系统通知、粘贴图片/文件 |

## 2. UI/UX 是怎么接进来的

| 用户操作 | UI 组件（来源） | 背后发生什么 |
|---|---|---|
| 输入后发送 | `ui/editor.View` + `ui.Button`（MyGo 控件） | desktop 发 workspace `prompt` → core → OMP `prompt`；成功后清空草稿并进入工作态 |
| 运行中停止 | `ui.Button`（MyGo 控件） | workspace `abort` → OMP `abort`；运行行和 Composer 动效停止 |
| 附件/图片 | `mygo.Dialog` + `mygo.Clipboard` + `ui.Image`（MyGo API/控件） | 原生选择或粘贴 → workspace `prompt.images` → OMP `prompt.images` |
| 审批/选择/输入 | `ui.Button` + `ui.TextInput` + `ui.TextArea` + `ui.Select` + `ui.Radio` + `ui.Checkbox`（MyGo 控件） | OMP `extension_ui_request` → `ui.requested` → 聊天末尾卡片 → 回答回 OMP |
| 模型切换 | `ui.PopoverBase` + `ui.TextInput` + `ui.List`（MyGo 控件） | OMP `get_model_picker` 读列表，`set_model` 切换；界面更新 model chip |
| 推理切换 | `ui.PopoverBase` + `ui.Switch` + `ui.ButtonBase`（MyGo 控件） | OMP `set_thinking_level`；界面更新 reasoning chip |
| 权限切换 | `ui.PopoverBase` + `ui.RadioGroup`（MyGo 控件） | 改 OMP 启动参数 `--approval-mode`，重启 session |
| slash 命令 | `ui.List` + `ui.ButtonBase`（MyGo 控件） | OMP 命令目录 → slash 菜单；输出和完成状态进聊天 |
| 工具调用 | `ui.ButtonBase` + `ui.Image` + `ui/editor.DiffView`（MyGo 控件） | OMP `tool_execution_*` → 工具卡；可能打开 diff、Files、Browser |
| 完成/失败 | `mygo.Notification`（MyGo API） | `prompt_result` / `session_settled` → 结束运行行、Composer 反馈、系统通知 |
| 会话树 | `ui.Popover` + `ui.List` + `ui.TextInput` + `ui.Checkbox`（MyGo 控件） | OMP entries/tree/branch/fork/navigate/label → HeaderActions 的 Session tree |
| Goal / BTW / Compact | `ui.PopoverBase` + `ui.Button` + `ui.TextInput` + `ui/markdown.View`（MyGo 控件） | OMP goal/BTW/compact → HeaderActions 的对应卡片 |
| 子代理 | `ui.List` + `ui.Scroll`（MyGo 控件） | OMP subagent 事件和子 transcript → Subagents pane |
| 登录 | `ui.Scroll` + `ui.Button`（MyGo 控件） | OMP auth → Settings → Accounts |
| Working Effect | `ui.Painter` + `ui.Path` + `ui.ConicGradient`（odela 自绘） | 本地设置，不属于 OMP；只改变 Composer 外轮廓动画 |

## 3. OMP 命令（官方 + adapter 扩展）

> `UI 组件` 使用第 1 节的组件名；`—` 表示没有界面入口。来源（MyGo 控件 / odela 自绘）见第 1 节。

### 3.1 连接和对话

| 能力 | odela | UI 组件 |
|---|---|---|
| `negotiate_protocol` 协商 v2 | ✅ odela 要求启动必须协商 v2；失败时 Spawn 失败，session 记录标 failed | —（启动） |
| `prompt` 发送输入 | ✅ Composer 输入、附件、图片 | Composer |
| `steer` 运行中注入 | ◐ adapter 支持，界面没有入口 | —（无入口） |
| `follow_up` 运行后排队 | ◐ adapter 支持，界面没有入口 | —（无入口） |
| `abort` 停止 | ✅ Stop 按钮、双击 Esc | Composer Stop |
| `abort_and_prompt` 停止并替换 | ○ 未接 | — |
| `new_session` 新会话 | ○ 未接，新会话由 core/Spaces 负责 | — |
| `set_ask_dialog` ask 桥 | ✅ 启动握手 | —（启动） |
| `get_available_commands` 命令目录 | ✅ Composer slash 菜单 | Composer / slash |
| `set_todos` 写回 OMP todo | ○ 未接，桌面 todo 是本地卡片 | Session tools → Todo（仅本地） |

### 3.2 状态和会话

| 能力 | odela | UI 组件 |
|---|---|---|
| `get_state` 状态 | ✅ 只取模型、thinking、queue、todo、context | Composer |
| `get_session_stats` 统计 | ○ 未接 | — |
| `export_html` 导出 | ○ 未接 | — |
| `handoff` 交接 | ○ 未接 | — |
| `switch_session` 切会话 | ○ 未接，恢复走 core resume | — |
| `set_session_name` 改标题 | ✅ adapter 已接；桌面没有独立重命名入口 | Header / Sidebar（无入口） |
| `get_messages` 全量消息 | ○ 未接，transcript 从事件/native file 重建 | — |
| `get_messages_page` 分页消息 | ○ 未接 | — |
| `get_last_assistant_text` 最后回复 | ○ 未接 | — |
| `get_branch_messages` 分支消息 | ○ 未接 | Session tree（未接） |

### 3.3 模型和推理

| 能力 | odela | UI 组件 |
|---|---|---|
| `set_model` 切模型 | ✅ 模型 chip/popover | Composer → Model |
| `get_model_picker` 模型目录 | ✅ OMP adapter 扩展，桌面模型列表 | Composer → Model |
| `get_available_models` 官方模型列表 | ○ 未作为桌面入口 | — |
| `cycle_model` 循环模型 | ○ 未接 | — |
| `set_thinking_level` 切推理 | ✅ reasoning chip | Composer → Reasoning |
| `cycle_thinking_level` 循环推理 | ○ 未接 | — |
| `set_fast_mode` fast mode | ○ 未接 | — |

### 3.4 队列、压缩、重试

| 能力 | odela | UI 组件 |
|---|---|---|
| `remove_queued_message` 删队列消息 | ◐ adapter 已接，UI 无入口 | Queue strip（无入口） |
| `promote_queued_message` 提升 follow-up | ◐ adapter 已接，UI 无入口 | Queue strip（无入口） |
| `set_steering_mode` steering 策略 | ○ 未接 | — |
| `set_follow_up_mode` follow-up 策略 | ○ 未接 | — |
| `set_interrupt_mode` interrupt 策略 | ○ 未接 | — |
| `compact` 压缩 | ✅ HeaderActions 手动压缩 | Header → Compact |
| `set_auto_compaction` 自动压缩 | ○ 未接 | — |
| `set_auto_retry` 自动重试 | ○ 未接 | — |
| `abort_retry` 停止重试 | ○ 未接 | — |

### 3.5 Shell

| 能力 | odela | UI 组件 |
|---|---|---|
| `bash` RPC shell | ○ 未接 | Terminal pane（独立） |
| `abort_bash` 停止 shell | ○ 未接 | Terminal pane（独立） |

### 3.6 会话树

| 能力 | odela | UI 组件 |
|---|---|---|
| `get_entries` entries | ✅ Session tree | Session tree |
| `get_tree` tree | ✅ Session tree | Session tree |
| `branch` 分支 | ✅ Session tree | Session tree |
| `fork` fork | ✅ Session tree | Session tree |
| `navigate_tree` 移动 leaf | ✅ Session tree | Session tree |
| `set_label` entry label | ✅ Session tree | Session tree |

### 3.7 子代理、Goal、BTW、Auth、预测

| 能力 | odela | UI 组件 |
|---|---|---|
| `set_subagent_subscription` 订阅 | ✅ Subagents pane | Subagents pane |
| `get_subagents` 当前快照 | ○ 未接，靠事件累积 | Subagents pane（未接） |
| `get_subagent_messages` 子 transcript | ✅ Subagents pane | Subagents pane |
| `goal` goal 操作（扩展） | ✅ Goal 卡 | Header → Goal |
| `btw_ask` / `btw_cancel` / `get_btw_history`（扩展） | ✅ Recap/BTW 卡 | Header → Recap |
| `get_login_providers` / `login`（扩展） | ✅ Settings → Accounts | Settings → Accounts |
| `get_logout_accounts` / `logout`（扩展） | ✅ Settings → Accounts | Settings → Accounts |
| `predict_word` 下一词预测（扩展） | ✅ Composer ghost text | Composer |

### 3.8 Host 和扩展 UI

| 能力 | odela | UI 组件 |
|---|---|---|
| `set_host_tools` host tools | ○ 未接 | — |
| `set_host_uri_schemes` host URI | ○ 未接 | — |
| `select` 选择 | ✅ 原生选项卡 | Request card |
| `confirm` 确认/审批 | ✅ 原生审批卡 | Request card |
| `input` 输入 | ✅ 原生输入 | Request card |
| `editor` 编辑器 | ✅ 原生多行编辑 | Request card |
| `cancel` 取消请求 | ✅ 关闭 pending 卡 | Request card |
| `open_url` 打开链接 | ✅ 打开/复制 | Request card |
| `ask` 提问 | ◐ 仅 19.0 兼容；19.1 官方无此方法 | Request card（19.0） |
| `form` HTML 表单 | ◐ 仅 19.0 兼容；19.1 官方无此方法 | Request card（19.0） |
| `notify` 通知 | ○ 忽略 | — |
| `setStatus` 状态栏 | ○ 忽略 | — |
| `setWidget` widget | ○ 忽略 | — |
| `setTitle` 标题 | ○ 忽略 | — |
| `set_editor_text` 编辑器文字 | ○ 忽略 | — |

## 4. OMP 官方事件

> `UI 组件` 使用第 1 节的组件名；`—` 表示没有界面入口。来源见第 1 节。

### 4.1 连接和生命周期

| 事件 | odela | UI 组件 |
|---|---|---|
| `ready` | ✅ 启动握手 | —（启动） |
| `response` | ✅ 命令成功/失败 | —（命令状态） |
| `rpc_chunk` / `rpc_frame_error` | ✅ v2 大帧重组；帧错误转 workspace error | — |
| `agent_start` | ◐ 不单独显示，`turn_start` 建 turn | Running line（不单独） |
| `agent_end` | ○ 19.1 的 `isTerminal` 未接，**高风险** | Running line（高风险） |
| `turn_start` | ✅ 运行行出现、Composer 工作态 | Running line / Composer |
| `turn_end` | ○ 靠 prompt/session settle 推导 | Running line |
| `prompt_result` | ✅ 处理；19.1 官方仍保留，主要用于本地命令完成 | Running line |
| `session_settled` | ◐ 19.0 兼容；19.1 官方表不再列 | Running line |

### 4.2 消息、工具、UI

| 事件 | odela | UI 组件 |
|---|---|---|
| `message_start` / `message_update` / `message_end` | ✅ 聊天记录 | Transcript |
| `tool_execution_start` / `tool_execution_update` / `tool_execution_end` | ✅ 工具卡 | Transcript / tool card |
| `extension_ui_request` | ✅ 审批/输入/表单卡 | Request card |
| `available_commands_update` | ✅ slash 菜单 | Composer / slash |
| `command_output` | ✅ 命令输出卡 | Transcript |
| `session_info_update` | ✅ 标题 | Header / Sidebar |
| `config_update` | ✅ 模型/thinking | Composer |
| `queue_update` | ✅ queue chips | Queue strip |
| `goal_updated` | ✅ Goal 卡 | Header → Goal |
| `btw_delta` / `btw_record` | ✅ BTW 卡 | Header → Recap |
| `subagent_lifecycle` / `subagent_progress` / `subagent_event` | ✅ Subagents pane | Subagents pane |

### 4.3 后台

| 事件 | odela | UI 组件 |
|---|---|---|
| `auto_compaction_start` / `auto_compaction_end` | ○ 未接 | — |
| `auto_retry_start` / `auto_retry_end` | ○ 未接 | — |
| `retry_fallback_applied` / `retry_fallback_succeeded` | ○ 未接 | — |
| `model_changed` / `thinking_level_changed` | ○ 未接，只用 config_update | — |
| `ttsr_triggered` / `todo_reminder` / `todo_auto_clear` | ○ 未接 | — |
| `irc_message` / `notice` | ○ 未接 | — |
| `extension_error` | ○ 未接 | — |
| `host_tool_call` / `host_tool_cancel` | ○ 未接 | — |
| `host_uri_request` / `host_uri_cancel` | ○ 未接 | — |

### 4.4 Host / UI 回包（不是 stdout 事件）

| 帧 | 方向 | odela | UI 组件 |
|---|---|---|---|
| `extension_ui_response` | host → OMP | ✅ 回答 Request card | Request card |
| `host_tool_update` | host → OMP | ○ 未接 | — |
| `host_tool_result` | host → OMP | ○ 未接 | — |
| `host_uri_result` | host → OMP | ○ 未接 | — |

它们与上表的 `host_tool_call` / `host_uri_request` / `extension_ui_request` 成对出现，但不是 OMP stdout 事件，所以单列。

## 5. 用户会感觉缺什么

| 缺口 | 影响 |
|---|---|
| 运行中改写的 steer/follow-up | 只能等当前 turn |
| 队列 chip 编辑 | 能看到但不能删/提升 |
| 自动重试/压缩 | 没有开关，只看到错误/状态 |
| OMP shell | 终端 pane 与 OMP 上下文分离 |
| 会话统计/导出/切换/handoff | 只能用 core 的恢复和 Spaces |
| 长输出 | 可能撞 v1 1MB 帧限制 |
| 19.1 生命周期 | 运行行可能结不干净 |
| Host tools | OMP 不能调用 odela 的 browser/files/terminal |

## 6. 先补什么

| 顺序 | 事项 |
|---|---|
| 1 | OMP 19.1.1 生命周期 + fixture |
| 2 | 队列编辑 UI |
| 3 | Host tools / host URI |
| 4 | 会话统计、导出、切换、handoff |
| 5 | 自动重试/压缩、cycle、fast mode |

## 7. 代码落点

| 层 | 文件 |
|---|---|
| core 适配 | `apps/core/internal/harness/omp/` |
| Composer | `apps/desktop/internal/panes/chat/composer*.go` |
| 运行行 | `working_row.go`、`working_shimmer.go` |
| 聊天记录 | `view.go`、`transcript.go`、`tool_view.go` |
| 审批/表单 | `requests.go`、`form.go` |
| 会话工具 | `session_tree.go`、`goal.go`、`btw_view.go`、`compact.go` |
| 子代理 | `apps/desktop/internal/panes/subagents/` |
| 设置 | `apps/desktop/internal/settings/` |

## 8. 一句话

**OMP 主路径已经接好；完整 RPC 客户端还差 19.1 生命周期、v2 分片、host tools 和一批会话管理命令。**
