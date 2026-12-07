# OMP RPC-UI 能力清单与 odela 接入

## 阅读方式

| 标记 | 含义 |
|---|---|
| ✅ | 已接，用户能在界面使用 |
| ◐ | adapter 已接，但 UI 没入口或只展示 |
| ○ | 未接 |
| — | harness 没有 |

官方基线：本机 OMP `19.2.1`；仓库 fixture 仍为 `19.0.1`，19.2.1 生命周期另有真实 smoke 覆盖。官方来源：[OMP RPC](https://omp.sh/docs/rpc)。

V2 策略：v1 始终可用；OMP 声明支持 v2 时启动协商并启用大帧重组，不支持或协商失败继续使用 v1。设计见 [ADR-0007](../decisions/0007-omp-rpc-v2.md)。

口径：命令 = 19.1.1 官方 RPC 表 + adapter 扩展；事件 = 官方 stdout 事件表 + 19.0 兼容/扩展帧；UI 方法 = 官方 extension UI 子协议 + 19.0 兼容。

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
| Header | shadcn `Button` / `DropdownMenu` / `Popover` | 标题、Session tree、Goal、Compact、Recap 入口 |
| Composer | 编辑器 + shadcn `Button` / `Popover` | 输入、附件、图片、模型/推理/权限、发送/停止 |
| Running line | renderer 组件 + CSS / WAAPI | 剑标、计时、当前动作、Working 流光 |
| Transcript | 原生滚动容器 + Markdown 渲染 + shadcn 卡片 | 用户消息、Markdown、thinking、工具卡、错误、完成 |
| 请求卡 | shadcn `Dialog` / 表单控件 + Radix | 审批、确认、选择、输入、OMP 表单 |
| Queue strip | DOM 列表 + shadcn `Badge` | steer/follow-up chips |
| Session tools | shadcn `Popover` / `Command` / `Checkbox` | 会话树、Goal、Compact、BTW、Todo |
| Subagents pane / SubagentCard | 列表 + 原生滚动 | 子代理活动与 transcript；有 parentToolId 时内联 |
| Files pane | 文件树 + 编辑器 + diff 视图 | 文件树、编辑、diff、预览 |
| Browser pane | main `WebContentsView` + renderer 标签/地址栏 | 标签、地址栏、导航、页面内容 |
| Terminal pane | main 的 `TerminalHost` + `node-pty` + renderer 终端组件 | 终端 |
| Settings | shadcn `Tabs` / `Select` / `Switch` / `Slider` | 智能体、外观、通知、对话显示、Accounts |
| 系统交互 | Electron `dialog` / `Notification` / `clipboard` | 选目录、系统通知、粘贴图片/文件 |

## 2. UI/UX 是怎么接进来的

| 用户操作 | 实现 | 背后发生什么 |
|---|---|---|
| 输入后发送 | Composer 编辑器 + shadcn `Button` | renderer 经 main 发 workspace `prompt` → core → OMP `prompt`；成功后清空草稿并进入工作态 |
| 运行中停止 | Composer `Button` | workspace `abort` → OMP `abort`；运行行和 Composer 动效停止 |
| 附件/图片 | Electron `dialog` / drop / `clipboard` + renderer 缩略图 | 图片 → workspace `prompt.images` → OMP `prompt.images`；文本/PDF 由 desktop 转 `<file>` 文本块，不走 RPC 附件 |
| 审批/选择/输入 | shadcn 表单控件 + Radix | OMP `extension_ui_request` → `ui.requested` → `ApprovalItem` / `UiRequestDialog` → 回答回 OMP |
| 模型切换 | shadcn `Popover` + `Command` | OMP `get_model_picker` 读列表，`set_model` 切换；界面更新 model chip |
| 推理切换 | shadcn `Popover` / `Switch` | OMP `set_thinking_level`；界面更新 reasoning chip |
| 权限 | —（不注入） | 不传 `--approval-mode`，使用 OMP 自身配置/默认值；UI 不提供模式切换 |
| slash 命令 | shadcn `Command` | OMP 命令目录 → slash 菜单；输出和完成状态进聊天 |
| 工具调用 | 工具卡 + diff 视图 | OMP `tool_execution_*` → 工具卡；可能打开 diff、Files、Browser |
| 完成/失败 | Electron `Notification` | `prompt_result` / `session_settled` → 结束运行行、Composer 反馈、系统通知 |
| 会话树 | shadcn `Popover` / `Command` / `Checkbox` | OMP entries/tree/branch/fork/navigate/label → Session tree |
| Goal / BTW / Compact | shadcn `Popover` / `Button` + Markdown | OMP goal/BTW/compact → 对应卡片 |
| 子代理 | 列表 + 原生滚动 | OMP subagent 事件和子 transcript → Subagents pane / SubagentCard |
| 登录 | shadcn `Button` / 表单 | OMP auth → Settings → Accounts |
| Working state | renderer + CSS / WAAPI | Composer 渐变描边/呼吸光；不是设置项 |

## 3. OMP 命令（官方 + adapter 扩展）

> `UI 组件` 使用第 1 节的界面名；`—` 表示没有界面入口。

### 3.1 连接和对话

| 能力 | odela | UI 组件 |
|---|---|---|
| `negotiate_protocol` 协商 v2 | ✅ OMP 支持时协商；失败继续 v1 | —（启动） |
| `prompt` 发送输入 | ✅ Composer 输入、附件、图片 | Composer |
| `steer` 运行中注入 | ✅ Composer 队列模式 | Composer |
| `follow_up` 运行后排队 | ✅ Composer 队列模式 | Composer |
| `abort` 停止 | ✅ Stop 按钮、双击 Esc | Composer Stop |
| `abort_and_prompt` 停止并替换 | ✅ workspace `prompt.replace` → core → OMP；无独立按钮 | Composer API |
| `new_session` 新会话 | ○ 未接，新会话由 core/Spaces 负责 | — |
| `set_ask_dialog` ask 桥 | ✅ 启动时开启；questions/answers 全量渲染 | 聊天末尾 QuestionCard |
| `get_available_commands` 命令目录 | ✅ Composer slash 菜单 | Composer / slash |
| `set_todos` 写回 OMP todo | ✅ workspace `session.todos` → core → OMP；UI 仍为本地卡片 | 高级 API |

### 3.2 状态和会话

| 能力 | odela | UI 组件 |
|---|---|---|
| `get_state` 状态 | ✅ 只取模型、thinking、queue、todo、context | Composer |
| `get_session_stats` 统计 | ✅ 会话信息 | Header → 会话信息 |
| `export_html` 导出 | ✅ 会话信息 | Header → 会话信息 → 导出 |
| `handoff` 交接 | ✅ 会话信息 | Header → 会话信息 → 交接 |
| `switch_session` 切会话 | ✅ 会话信息；恢复仍走 core resume | Header → 会话信息 → 切换 |
| `set_session_name` 改标题 | ✅ Header 会话菜单 | Header → 会话操作 |
| `get_messages` 全量消息 | ✅ `session.query`（原样消息） | 高级会话信息 |
| `get_messages_page` 分页消息 | ✅ `session.query` | 高级会话信息 |
| `get_last_assistant_text` 最后回复 | ✅ `session.query` | 高级会话信息 |
| `get_branch_messages` 分支消息 | ✅ `session.query` | 高级会话信息 |

### 3.3 模型和推理

| 能力 | odela | UI 组件 |
|---|---|---|
| `set_model` 切模型 | ✅ 模型 chip/popover | Composer → Model |
| `get_model_picker` 模型目录 | ✅ OMP adapter 扩展，桌面模型列表 | Composer → Model |
| `get_available_models` 官方模型列表 | ○ 未作为桌面入口 | — |
| `cycle_model` 循环模型 | ✅ 运行控制 | 会话操作 → 运行控制 |
| `set_thinking_level` 切推理 | ✅ reasoning chip | Composer → Reasoning |
| `cycle_thinking_level` 循环推理 | ✅ 运行控制 | 会话操作 → 运行控制 |
| `set_fast_mode` fast mode | ✅ 运行控制 | 会话操作 → 运行控制 |

### 3.4 队列、压缩、重试

| 能力 | odela | UI 组件 |
|---|---|---|
| `remove_queued_message` 删队列消息 | ✅ QueueBar | Queue strip |
| `promote_queued_message` 提升 follow-up | ✅ QueueBar | Queue strip |
| `set_steering_mode` steering 策略 | ✅ 运行控制 | 会话操作 → 运行控制 |
| `set_follow_up_mode` follow-up 策略 | ✅ 运行控制 | 会话操作 → 运行控制 |
| `set_interrupt_mode` interrupt 策略 | ✅ 运行控制 | 会话操作 → 运行控制 |
| `compact` 压缩 | ✅ Header 会话菜单 | Header → 会话操作 |
| `set_auto_compaction` 自动压缩 | ✅ 运行控制；初始值取 `get_state.autoCompactionEnabled` | 会话操作 → 运行控制 |
| `set_auto_retry` 自动重试 | ✅ 运行控制 | 会话操作 → 运行控制 |
| `abort_retry` 停止重试 | ✅ 运行控制 | 会话操作 → 运行控制 |

### 3.4.1 审批与自动压缩边界

- 审批：odela 不传 `--approval-mode`，也不在 UI 提供模式切换；OMP 使用自己的 config/default（默认 `yolo`）。OMP 的 `select`/`confirm` 仍由 adapter 转成 `ui.requested`：`confirm` 用消息流内 `ApprovalItem`，`select` 用 `UiRequestDialog`；UI 只负责显示和回答，不决定 tier/policy。没有审批缓存、受限目录、安全检查的 odela 侧 UI。
- 压缩：OMP `compaction.enabled` 默认开启；odela 不覆盖该默认值。桌面只提供手动 `compact` 和运行控制里的 `set_auto_compaction`；压缩方法、阈值、mid-turn/idle/autoContinue 均由 OMP 管理，odela 不复制策略。`auto_compaction_start/end` 映射为 workspace `compaction.updated`；chat 用时间线 `CompactionNotice` 展示状态，历史从 session tree 的 `compaction` entry 重建。

### 3.5 Shell

| 能力 | odela | UI 组件 |
|---|---|---|
| `bash` RPC shell | ✅ 会话信息 → Shell；OMP 上下文内执行 | 会话信息 → Shell |
| `abort_bash` 停止 shell | ✅ 会话信息 → Shell → 停止 | 会话信息 → Shell |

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
| `set_subagent_subscription` 订阅 | ✅ Subagents pane / SubagentCard | Subagents pane / SubagentCard |
| `get_subagents` 当前快照 | ✅ `session.query` 刷新 | Subagents pane |
| `get_subagent_messages` 子 transcript | ✅ desktop IPC → SubagentCard | SubagentCard |
| `cancel_subagent` / `steer_subagent` 子代理控制 | ✅ Subagents pane → 取消 / 指导 | Subagents pane |
| `goal` goal 操作（扩展） | ✅ GoalPane | 右侧 Goal tab |
| `btw_ask` / `btw_cancel` / `get_btw_history`（扩展） | ✅ RecapPane | 右侧 Recap tab |
| `get_login_providers` / `login`（扩展） | ✅ Settings → 账号 | Settings → 账号 |
| `get_logout_accounts` / `logout`（扩展） | ✅ Settings → 账号 | Settings → 账号 |
| `predict_word` 下一词预测（扩展） | ✅ Composer Tab 接受预测 | Composer |

> OMP 19.3 RPC 没有 next-message prediction；`composer.predictions` 只在交互式 Composer 内运行（upstream #18452 closed as not planned）。odela 只接 `predict_word`，不在 host 侧重造下一句预测。

### 3.8 Host 和扩展 UI

| 能力 | odela | UI 组件 |
|---|---|---|
| `set_host_tools` host tools | ✅ desktop host executor；7 个只读/写/浏览器/剪贴板工具 | 工具卡 |
| `set_host_uri_schemes` host URI | ✅ `workspace://` 读写会话根 | 工具卡 |
| `select` 选择 | ✅ 普通 question，选项由 Request card 展示 | Request card |
| `confirm` 确认/审批 | ✅ 原生审批卡 | Request card |
| `input` 输入 | ✅ 原生输入 | Request card |
| `editor` 编辑器 | ✅ 原生多行编辑 | Request card |
| `cancel` 取消请求 | ✅ 关闭 pending 卡 | Request card |
| `open_url` 打开链接 | ✅ 打开/复制 | Request card |
| `ask` 提问 | ✅ questions/answers 全量接；内置 ask 工具仍走 form | 聊天末尾 QuestionCard |
| `form` HTML 表单 | ✅ parser + 受控字段 + 校验 | Request card |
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
| `agent_end` | ✅ `isTerminal` 终态收尾；兼容 19.0 | Running line |
| `turn_start` | ✅ 运行行出现、Composer 工作态 | Running line / Composer |
| `turn_end` | ✅ 记录最终 stopReason 供 agent_end 判定 | Running line |
| `prompt_result` | ✅ 处理；19.1 官方仍保留，主要用于本地命令完成 | Running line |
| `session_settled` | ✅ 19.0 兼容；与 agent_end 去重 | Running line |

### 4.2 消息、工具、UI

| 事件 | odela | UI 组件 |
|---|---|---|
| `message_start` / `message_update` / `message_end` | ✅ 聊天记录 | Transcript |
| `tool_execution_start` / `tool_execution_update` / `tool_execution_end` | ✅ 工具卡 | Transcript / tool card |
| `extension_ui_request` | ✅ 审批/输入/表单卡 | Request card |
| `available_commands_update` | ✅ slash 菜单 | Composer / slash |
| `command_output` | ✅ 命令输出卡 | Transcript / CommandOutputs |
| `session_info_update` | ✅ 标题 | Header / Sidebar |
| `config_update` | ✅ 模型/thinking | Composer |
| `queue_update` | ✅ queue chips | Queue strip |
| `goal_updated` | ✅ Goal 卡 | Header → Goal |
| `btw_delta` / `btw_record` | ✅ BTW 卡 | Header → Recap |
| `subagent_lifecycle` / `subagent_progress` / `subagent_event` | ✅ Subagents pane / SubagentCard | Subagents pane / SubagentCard |

### 4.3 后台

| 事件 | odela | UI 组件 |
|---|---|---|
| `auto_compaction_start` / `auto_compaction_end` / `manual_compaction_*` | ✅ `compaction.updated` + state.isCompacting；失败同时 error | CompactionNotice / 会话状态 |
| `auto_retry_start` / `auto_retry_end` | ◐ 重试中可重试错误；耗尽才失败 | Running line / 错误条 |
| `retry_fallback_applied` / `retry_fallback_succeeded` | ◐ applied 进 command.output；succeeded 刷新模型 | 聊天 / 会话状态 |
| `model_changed` / `thinking_level_changed` | ✅ get_state 后发 session.updated | Composer |
| `ttsr_triggered` / `todo_reminder` / `todo_auto_clear` | ◐ todo_auto_clear 清 state；其余无事件契约 | — |
| `irc_message` / `notice` | ◐ notice：error → error，info/warning → command.output | 聊天 / 错误条 |
| `extension_error` | ✅ 映射为可读 error | 错误条 |
| `host_tool_call` / `host_tool_cancel` | ✅ workspace event → desktop executor | 工具卡 |
| `host_uri_request` / `host_uri_cancel` | ✅ workspace event → desktop executor | 工具卡 |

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
| 长输出 | 可能撞 v1 1MB 帧限制 |
| 19.1 生命周期 | 运行行可能结不干净 |
| Host tools | OMP 不能调用 odela 的 browser/files/terminal |

## 6. 先补什么

| 顺序 | 事项 |
|---|---|
| 1 | OMP 19.1.1 生命周期 + fixture |
| 2 | 队列编辑 UI |
| 3 | Host tools / host URI |
| 5 | 自动重试/压缩、cycle、fast mode |

## 7. 代码落点

| 层 | 文件 |
|---|---|
| core 适配 | `apps/core/internal/harness/omp/` |
| Composer | `apps/desktop/src/renderer/src/features/chat/composer/` |
| 运行行 | `apps/desktop/src/renderer/src/features/chat/working-line/` |
| 聊天记录 | `apps/desktop/src/renderer/src/features/chat/transcript/` |
| 审批/表单 | `apps/desktop/src/renderer/src/features/chat/requests/` |
| 会话工具 | `apps/desktop/src/renderer/src/features/chat/session-tools/` |
| 子代理 | `apps/desktop/src/renderer/src/features/subagents/`、`features/chat/SubagentCard.tsx` |
| 设置 | `apps/desktop/src/renderer/src/features/settings/` |

## 8. 一句话

**core 侧的 OMP 主路径已经接好；桌面端随 Electron 迁移重建。完整 RPC 客户端还差 19.1 生命周期、v2 分片、host tools 和一批会话管理命令。**

## 附：Slash 对齐快照（审计，2026-12-07）

本表只是 **OMP 19.4.7 / 当前 profile** 的审计快照，不是运行时配置。桌面端 slash 菜单只消费 `available_commands_update` 与 `commands.updated`；OMP 或 Pi 后续新增命令会自动出现，不在这里维护。

| 来源 | 数量 |
|---|---:|
| OMP RPC builtin | 50 |
| OMP RPC skill（聚合为 `/skill`） | 44 |
| OMP RPC custom / extension / file | 3 / 1 / 1 |
| 截图去重标签 | 101 |
| 截图与 RPC 非 skill 重合 | 55 |
| 截图中仅 TUI 可用 | 45 |

45 个仅 TUI 的标签里，`goal` 已由 odela 的 Goal 面板承接；其余 44 个暂未进入 RPC 目录：

```txt
clear btw loop login settings logout hub setup git skills plan plan-review
vibe guided-goal queue collab join leave copy open secrets schedule hotkeys
extensions agents local branch fork tree new delete resume tan omfg cleanse
debug exit restart live record pause quit
notion:make-this-a-notion-page notion:make-this-a-notion-database
```

处理原则：不在运行时写死这些命令，也不生成假入口；等 OMP 把它们放进 RPC 目录后自然出现。需要提前补齐的，按产品能力在 odela 做原生入口。
