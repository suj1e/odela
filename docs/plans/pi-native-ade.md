# Pi-native ADE 设计（草案）

> 定位更新：文中「Pi-native ADE」「产品只接 Pi」的表述已被 [ADR-0024](../decisions/0024-harness-adapter-first.md) 取代——Pi 是首个接入的 harness，不是产品本体。RPC 分批、extension UI 与能力边界仍然有效。

状态：设计草案，按批评审；批次状态见下表。代码已有基线不等于讨论已确认。

目标：把 odela 重新设计成围绕 harness 会话的 ADE（Agentic Development Environment），Pi 作为第一个接入的 harness；core 保留 harness adapter 边界，GUI 只使用 Pi RPC 能表达的能力和真实 extension UI。

## 1. 产品边界

- 当前只注册 Pi adapter（首个 harness）；保留 `HarnessAdapter`、capabilities、registry，未来新增 harness 不改桌面信息架构。
- Pi 通过 `pi --mode rpc` 接入；不内嵌 Pi SDK，不解析或包装 Pi TUI。
- 不显示 Pi 没有的能力：Goal、BTW、auth RPC、host tools、word prediction、`ask`/`form`/`open_url`。
- Pi TUI-only 能力不做终端模拟；全屏插件面板优先原生实现，不能原生时明确标为终端专用。
- 一个 session 同一时间只能有一个 writer；GUI 与 TUI 不并发写同一文件。

## 2. UX 原则

1. **Session-first**：会话、项目、运行状态是主轴，不围绕 harness 功能列表组织界面。
2. **Capability-driven**：能力来自 `session.snapshot.capabilities`；false 时不画入口。
3. **Extension-native**：Pi extension 的 dialog、notification、status、widget 用原生 UI 呈现。
4. **不伪造**：没有真实状态就不画 badge、开关、进度或空壳。
5. **少一层终端**：核心操作全部原生；Terminal 是独立 pane，不是 fallback。
6. **可恢复**：断线、core 重启、Pi 退出、未完成 turn 都有明确状态和恢复路径。

## 3. 信息架构

```text
┌─────────────────────────────────────────────────────────────┐
│ 菜单 · 侧栏开关 │ 会话标题（靠左）        Right dock          │
├──────────────┬──────────────────────────────────────────────┤
│ New session  │ Session                                      │
│ Plugins      │  transcript                                  │
│ folders      │  running line                                │
│ sessions     │  composer                                    │
│              │                         Browser / Files /... │
└──────────────┴──────────────────────────────────────────────┘
```

- 左栏：New session、Plugins、按文件夹分组的会话；不再有 harness 选择、Agents/Projects tab 或搜索。
- 中栏：transcript、运行行、composer；会话标题在顶栏。
- 右栏：Browser、Files、Terminal；Files 内含 Changes 视图。
- 顶栏：菜单、侧栏开关、会话标题、右栏开关；不放 History、项目名、harness、model、状态文案。
- Settings：常规、Pi、外观、通知、对话显示、快捷键、技能、远程访问、更新；不放 Accounts。
- 空状态：只显示真实可执行动作，不显示 Pi 不支持的入口。

## 4. 批次 0：布局与信息架构（当前）

先定布局，再定 RPC 批次。布局决定信息密度、面板行为和后续组件的落点。

原型：`.prototype/index.html`（本地打开，1440×900 桌面视图）。只保留 `Current`，其余三个方向已删除。右侧 dock 默认打开；代码默认 `rightOpen=false`，这里为了对照布局显示打开状态。

布局是两个区域，没有 island：

- 区域 1：左侧 sidebar，贴边，`border-right: 1px` 分隔；没有圆角和阴影。
- 区域 2：workspace，纯平铺面；chat 和右侧 dock 共用背景，中间只有 1px 内部分隔线；没有外框、圆角、阴影和 gutter。
- 顶栏右侧、workspace、chat、right dock 使用中性黑 `--canvas`；sidebar 使用和 composer 输入框相同的中性灰 `--surface-2`。
- 顶栏左侧的 sidebar 宽度区域也用 `--surface-2`，和 sidebar 连成一块；sidebar 隐藏时这块恢复为 `--canvas`。
- 1440 下：sidebar 288，workspace 1152，其中 chat 792、right dock 360。
- right dock 关闭时，workspace 只剩 chat，不留空栏。

顶部栏 44px，统一管理全局动作：

- 左侧灰色区域和 sidebar 同宽：菜单、侧栏开关
- 右侧 workspace 区域：只放会话标题，靠左；右侧面板开关、窗口控制靠右
- 顶栏底部有 1px 分隔线；项目名不再出现在顶栏
- chat header 已删除，chat 内容直接从顶栏下面开始
- 新建项目、新建会话不在顶栏

侧栏只有：

- New session
- Plugins
- 文件夹分组，以及每个文件夹下的会话

不再有 Agents/Projects tab、搜索框和 Working/Blocked/Done/Idle 状态分组。文件夹可折叠；切换会话只同步顶栏会话标题。

| 方向 | 轴 | 说明 |
|---|---|---|
| Current | 现有代码基线 | 唯一原型；后续在当前布局上迭代，不再保留其他风格 |

已实现的原型交互：

- 会话切换，并同步项目名
- 文件夹分组折叠
- 右侧 Files / Changes / Browser / Terminal 切换
- 侧栏和右侧 dock 开关
- Composer 发送和模拟回复
- 审批 Deny / Allow 关闭

待确认：`Current` 是否忠实还原现有代码。确认后直接在当前布局上改，不再做变体选择。

## 5. RPC 能力分批

### 批次状态

状态口径：

- **讨论**：`已确认` / `待讨论` / `未记录`（早期代码先于评审）
- **实现**：`✅` / `◐` / `○` / `—`（Pi 没有或明确不做）

| 批次 | 主题 | 讨论 | 实现 | 备注 |
|---|---|---|---|---|
| 0 | 布局与信息架构 | 已确认（原型 Current） | ◐ | 生产代码还需对齐布局 |
| 1 | 核心对话与生命周期 | 未记录 | ✅ | 已有实现，缺逐批结论 |
| 2 | 模型、推理与命令目录 | 未记录 | ✅ | 已有实现，缺逐批结论 |
| 3 | 队列与运行控制 | 未记录 | ✅ | 已有实现，缺逐批结论 |
| 4 | 会话树、分支与恢复 | 已确认 | ◐ | 标准 fork 走 `clone`；tree UI 仍未做 |
| 5 | 压缩与重试 | 已确认 | ✅ | `/compact`、retry bar、compaction retry 已接 |
| 6 | Extension 标准交互 | 已确认（extension checklist 1–4） | ◐ | 仍缺 timeout、duplicate、敏感答案与契约清理 |
| 7 | Extension 非阻塞 UI | 已确认（本轮全支持） | ○ | notify/status/widget/title/editor text 全接 |
| 8 | 工具、附件与富输出 | ✅ 已确认 | ◐ | 通用工具卡、diff 打开 Files、附件回写 transcript、未知块降级 |
| 9 | Pi Bash Shell | ✅ 已确认 | ✅ | RPC 已有；composer `!`、流式事件、excludeFromContext |
| 10 | Session 数据与导出 | ✅ 已确认 | ◐ | Session details、HTML 导出、复制最后回复；get_messages 仅内部 |
| 11 | 扩展、命令与 TUI-only 边界 | ✅ 已确认 | ◐ | 只通过 RPC / 插件 tab；TUI-only 标 terminal-only |
| 12 | Pi 1.10 回归 | ✅ 已确认 | ◐ | 1.10 fixture 已补；真实扩展 E2E 仍待跑 |

当前讨论顺序：extension UI checklist 批次 1–8 已确认；Pi 接入批次 8–12 已确认；讨论阶段完成，进入实施。

每批只讨论一个能力组；确认后更新本文档状态，再实现。状态：

- 待讨论
- 已确认
- 已实现
- 不做（Pi 无能力或产品明确排除）

### 批次 1：核心对话与生命周期

| 能力 | RPC / 事件 | GUI |
|---|---|---|
| 发送 | `prompt` | Composer 发送、附件、图片 |
| 停止 | `abort` | Stop 按钮、Esc |
| 流式文本 | `message_start` / `message_update` / `message_end` | Transcript 增量渲染 |
| Turn 边界 | `turn_start` / `turn_end` | Running line、计时 |
| 收尾 | `agent_end` / `agent_settled` | 结束运行行、通知 |
| 错误 | `extension_error` / prompt result 错误 | 可读错误，不伪造成功 |

待确认：transcript 分组、running line 信息密度、错误恢复动作。

### 批次 2：模型、推理与命令目录

| 能力 | RPC | GUI |
|---|---|---|
| 当前状态 | `get_state` | 当前模型、thinking、session file、context |
| 模型列表 | `get_available_models` | ModelPicker |
| 切换模型 | `set_model` | ModelPicker 选择 |
| 推理等级 | `set_thinking_level` | Reasoning 控件 |
| 循环推理 | `cycle_thinking_level` | 会话操作 |
| 命令目录 | `get_commands` | Slash 菜单 |

待确认：模型列表分组、thinking 与模型联动、命令目录空状态。

### 批次 3：队列与运行控制

| 能力 | RPC / 事件 | GUI |
|---|---|---|
| 运行中注入 | `steer` | 队列 chip |
| 运行后排队 | `follow_up` | 队列 chip |
| 清空队列 | `clear_queue` | Queue strip 清空 |
| steering / follow-up 策略 | — | Pi-owned，不暴露运行控制 |
| 队列状态 | `queue_update` | 实时 chip |

明确不做：单条 queue remove / promote；Pi RPC 不支持。

### 批次 4：会话树、分支与恢复

| 能力 | RPC | GUI |
|---|---|---|
| entries | `get_entries` | Session tree |
| tree | `get_tree` | Session tree |
| clone | `clone` | 会话菜单 → Fork session |
| 改名 | `set_session_name` | Header / 会话菜单 |
| 切换会话 | `switch_session` | 待确认：是否需要在同一进程内切换 |
| 恢复 | native session file | 启动/重连 resume |

明确不做：Pi 没有 branch label / navigate RPC；不伪造 Session tree 操作。

### 批次 5：压缩与重试

| 能力 | RPC / 事件 | GUI |
|---|---|---|
| 手动压缩 | `compact` | Composer `/compact [instructions]` |
| 自动压缩 | — | Pi-owned，不暴露开关 |
| 压缩状态 | `compaction_start` / `compaction_end` | CompactionNotice |
| 压缩重试 | `summarization_retry_*` | `compaction.retry` → CompactionNotice 四态 |
| 停止重试 | `abort_retry` | Composer RetryBar Stop |
| 重试状态 | `auto_retry_start` / `auto_retry_end` | `retry.updated` → RetryBar |

待确认：压缩 token 估算标记、压缩失败恢复。

### 批次 6：Extension 标准交互

| 能力 | RPC / 事件 | GUI |
|---|---|---|
| 选择 | `extension_ui_request.select` | 消息流内 `UiRequestCard` |
| 确认 | `extension_ui_request.confirm` | 消息流内 `UiRequestCard` |
| 输入 | `extension_ui_request.input` | 消息流内 `UiRequestCard` |
| 编辑器 | `extension_ui_request.editor` | 消息流内 `UiRequestCard` |
| 回答 | `extension_ui_response` | 回传 value / confirmed / cancelled |
| 取消 | `extension_ui_response.cancelled` | 关闭并取消；Pi 不发 cancel request |

已定：四种请求统一内联；一次只显示 `uiRequests[0]` 并标 `1 of N`；pending 时只禁发送，保留编辑/滚动/Stop；timeout、首答生效、input/editor 答案脱敏见 `pi-extension-ui-checklist.md` 批次 4/6。Pi 1.10 没有 secret / multiple。

### 批次 7：Extension 非阻塞 UI

| 能力 | RPC / 事件 | GUI |
|---|---|---|
| 通知 | `notify` | toast + 通知中心；不写 transcript |
| 状态 | `setStatus` | composer 上方扩展状态条；按 key 更新/清空 |
| Widget | `setWidget` | composer 上方/下方通用 widget |
| 标题 | `setTitle` | TopBar 临时扩展标题；会话标题仍是 sidebar 事实源 |
| 回填 | `set_editor_text` | 空草稿直接填入；非空草稿显示建议，用户确认后替换 |
| 错误 | `extension_error` | 错误卡 |

已定：全部单向方法都接，不做“暂不接”。ANSI 统一清理；widget 按 Pi 的 aboveEditor/belowEditor；setTitle 不覆盖 session name；set_editor_text 不静默覆盖草稿。

### 批次 8：工具、附件与富输出

| 能力 | RPC / 事件 | GUI |
|---|---|---|
| 图片附件 | `prompt` images | Composer 附件 |
| 工具生命周期 | `tool_execution_start/update/end` | 工具卡 |
| 工具结果 | message `toolResult` | 结果、diff、图片 |
| 富内容 | Pi `ImageContent` | RichImage |
| 工具更新 | `tool_execution_update` | 流式状态 |

已定：

- 工具卡保持通用，按结果形状渲染 diff、tests、stack、stdout/stderr、image；不为工具名写交互分支。
- diff 在卡片内预览，并提供 `Open in Files`；不自动打开右栏。
- 用户附件必须显示在用户消息/transcript 中；图片走 `prompt.images`，文本/PDF 走 `<file>` 并标注“已转换为文本”。
- 图片只接受官方支持类型，单图 12 MiB；超限显示明确错误，不阻塞整条消息。
- 未知内容块降级为占位，不丢整条消息。
- 不渲染 HTML/SVG/PDF/音视频；Pi 没有这些内容块。
- 移动端 Mermaid 是独立渲染缺口，不把“工具/富输出完成”当作移动端 Markdown 完成。

### 批次 9：Pi Bash Shell

| 能力 | RPC / 事件 | GUI |
|---|---|---|
| 执行 | `bash` | composer `!` 卡片 |
| 实时输出 | `bash_execution_update` | 卡片流式输出 |
| 停止 | `abort_bash` | 卡片 Stop |
| 最终结果 | bash response | exit code、truncated、full output、恢复后历史 |

已定：

- Pi bash 从 composer `!command` / `!!command` 进入，不单独占右栏 tab，也不做 Terminal 的第二个模式。
- `session.shell` 增加 `excludeFromContext`，透传到 Pi `bash`；`!` 默认进入上下文，`!!` 标记排除。
- 新增 workspace 流式事件（`session.shell.started` / `delta` / `completed` 或等价 `shell.updated`），不暴露 Pi 内部 bash id。
- 卡片包含 Stop、流式输出、exit code、cancelled、truncated、full output 打开 Files；native `bashExecution` 重连后恢复。
- 非交互式：不支持 stdin/交互式程序；一次只跑一条；不自动执行。
- 命令/输出不写日志；Pi 的 `bashExecution` 进入 native session，恢复时作为 shell 历史展示；in-context/excluded 必须有明确 badge。
- 完成 UI 后，Terminal 仍是独立 PTY；两者语义和输入模型不同。

### 批次 10：Session 数据与导出

| 能力 | RPC | GUI |
|---|---|---|
| 统计 | `get_session_stats` | Session 信息/成本 |
| 导出 | `export_html` | 导出入口 |
| 最后回复 | `get_last_assistant_text` | 复制/摘要 |
| 全量消息 | `get_messages` | 只用于重建，不作为实时主路径 |

已定：

- Session details 放在侧栏会话菜单，不新增顶栏按钮；用 `Dialog` 展示 counts、tokens、cost、context、session file/id。
- `contextUsage: null` 显示 unavailable，不补 0；cost 缺失不显示 $0。
- Export as HTML 走 Electron `showSaveDialog`，默认文件名清洗，取消不报错；成功后 toast + Open / Show in folder。
- Copy last reply 使用 `get_last_assistant_text`，不扫描本地消息猜；无回复时禁用。
- `get_messages` 只做内部重建/恢复，不做用户可见的历史浏览器。

### 批次 11：扩展、命令与 TUI-only 边界

| 能力 | 状态 | 决策 |
|---|---|---|
| extension 命令 | `get_commands` + `prompt` | 原生命令菜单 |
| extension 工具 | `tool_execution_*` | 通用卡片 |
| `custom()` 全屏组件 | RPC 下 no-op | 不解析 TUI；标为 terminal-only |
| `/fleet` | 插件自定义面板 | 只有插件 tab contribution 才原生打开；否则 terminal-only |
| `/mcp-adapter setup` | 插件管理向导 | 只有插件 tab contribution 才原生打开；否则 terminal-only |
| 主题、终端按键、footer/header | TUI-only | 不做；app 自己拥有主题与布局 |

已定：

- extension command 只从 `get_commands` 展示，通过 `prompt` 执行；不按命令名写特例。
- extension tool 走通用 `tool_execution_*` 卡，不按工具名写交互。
- `custom()`、TUI-only 设置、终端主题/按键/header/footer 不做原生伪装，也不抓 TUI。
- 插件面板只接受真实插件 tab contribution；没有 contribution 的命令标 terminal-only，不造空入口。
- 可以显示 extension command 的文本输出/错误；不能因为它出现在命令目录就假设有专用面板。

明确不做：TUI 屏幕抓取、ANSI 组件解析、终端键盘模拟。

### 批次 12：Pi 1.10 回归

| 项 | 风险 | 验收 |
|---|---|---|
| `--session-dir` | 自定义目录与 native session 查找 | 新建、resume、fork、clone |
| `contextUsage` | 压缩后 tokens/percent 可为 null | UI 显示暂无数据，不补零 |
| `appendUsage` | 子代理/扩展 usage 进入 stats | 成本统计 |
| MCP | Pi 自己管理配置 | 只显示状态，不复制配置系统 |

已定：批次 12 是发布门禁，不是特性批次。必须使用真实 Pi 1.10 fixture；旧 1.6 / 1.8 fixture 不能作为通过依据；`contextUsage` / cost / usage 缺失不补零；版本不一致直接失败。当前已用真实 Pi 1.10 扩展捕获 extension UI fixture；桌面/手机 UI E2E 仍待跑。

## 6. 评审方式

1. 每次只讨论一个批次。
2. 输出：能力清单、GUI 形态、UX 状态、错误/恢复、明确不做的部分。
3. 结论写回本文档，标记 `已确认`。
4. 确认后再拆实现任务；未确认不写代码。
5. 代码完成后把对应批次标记 `已实现`，并补验证记录。

## 7. 非目标

- 不做通用多 harness IDE。
- 不做 Pi SDK 宿主。
- 不做 TUI fallback 或终端模拟器。
- 不复制 Pi 的模型、工具、压缩、审批策略。
- 不为缺失能力画空壳入口。
