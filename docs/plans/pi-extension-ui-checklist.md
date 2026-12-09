# Pi RPC extension UI 完整清单

状态：批次 1–8 决策已确认；0.1.42 已完成 extension UI 收口。批次 8 的自动化覆盖仍以测试矩阵为准。下文逐项表保留当时的决策/实现记录；当前代码状态以批次总表和《Pi RPC UI 用户测试》为准。

本页只讨论 Pi RPC 的 extension UI，不重复 Composer、工具卡、模型选择等普通 RPC 能力。普通 RPC 覆盖见 [`../subsystems/pi-rpc.md`](../subsystems/pi-rpc.md)，core 会话模型见 [`../subsystems/core.md`](../subsystems/core.md)。

### 批次状态

| 批次 | 主题 | 讨论 | 实现 |
|---|---|---|---|
| 1 | 请求生命周期 | ✅ 已确认 | ✅ |
| 2 | 字段映射 | ✅ 已确认 | ✅ |
| 3 | 四种双向请求 | ✅ 已确认 | ✅ |
| 4 | 回包和安全语义 | ✅ 已确认 | ✅ |
| 5 | 单向 host UI / widget | ✅ 已确认（全支持） | ✅ |
| 6 | 桌面 UI | ✅ 已确认 | ✅ |
| 7 | 移动 UI | ✅ 已确认 | ✅ |
| 8 | 测试和可观测性 | ✅ 已确认 | ◐ 自动化覆盖 |

## 0. 口径

官方基线：Pi `1.8.0`。

2026-12-08 核对最新版本：

- npm：`@earendil-works/pi-coding-agent` 的 `latest` = `1.8.0`
- GitHub：最新 Release `v1.8.0`（2026-12-03）
- 本机：`pi --version` = `1.8.0`

来源：

- [RPC Extension UI](https://pi.dev/docs/latest/rpc-extension-ui)
- [RPC types](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/modes/rpc/rpc-types.ts)
- [Pi 1.8.0 Release](https://github.com/earendil-works/pi/releases/tag/v1.8.0)

- 传输：`pi --mode rpc` 的 stdin/stdout JSONL
- 请求：`extension_ui_request`
- 回包：`extension_ui_response`
- odela 不注入 permission extension，不替 Pi 决定策略
- 原始 Pi 帧不出 core；客户端只认 `contracts/workspace` 的 `ui.requested` / `ui.resolved`
- 不做 TUI fallback，不伪造 Pi 没有的 UI 方法

Pi 1.8.0 的真实 UI 方法是：

```text
双向 dialog：select / confirm / input / editor
单向 host UI：notify / setStatus / setWidget / setTitle / set_editor_text
```

不存在：

```text
secret
multiple
defaultValue（作为 Pi extension_ui_request 字段）
extension_ui_request.method = "cancel"
targetId（属于 session tree，不属于 extension UI）
ask / form / open_url
required / url / questions / fields
```

`ctx.ui.input` 的签名是 `input(title, placeholder?, opts?)`，没有 secret 参数；Pi 的 secret 只属于 CLI auth-terminal。不能因为没有 UI 入口就造一个 odela 专用请求。

状态标记：

| 标记 | 含义 |
|---|---|
| ✅ | 当前代码已实现并有测试或真实运行验证 |
| ◐ | 部分实现，UI/测试/边界仍未完整 |
| ○ | 未实现或有意忽略 |
| — | Pi 没有这个能力 |
| ⚠ | 有风险或需要验证 |

状态描述的是当前代码；“已定”指产品/协议决策已确认，不代表已经实现。

## 1. 已确认的范围

| 项 | 结论 | 当前状态 |
|---|---|---|
| 使用官方 RPC extension UI | 桥接 `extension_ui_request` / `extension_ui_response` | ✅ |
| 自定义审批协议 | 不做 | ✅ |
| 注入 permission extension | 不做 | ✅ |
| 终端 TUI fallback | 不做 | ✅ |
| 无客户端时自动批准 | 不做；保持 blocked / fail closed | ✅ |
| 原始 Pi 帧进入 renderer | 不做；core adapter 归一 | ✅ |
| Pi 没有的 `ask` / `form` / `open_url` | 不生成 UI，删除占位 | — |
| Pi 没有的 `secret` / `multiple` / `defaultValue` | 不保留占位，不造 UI | — |
| Pi 没有的 cancel request | 删除；取消只走 host 回包 | — |
| 单向 host UI | 已全部接入，见批次 5 | ✅ |

### 已定决策（2026-12-08）

- **四种双向方法不是限制**：`confirm` / `select` / `input` / `editor` 是 Pi 当前全部的双向 UI 方法，四种都会支持。Pi 未来新增方法时扩 adapter，不靠猜测 UI。
- **契约只保留 Pi 当前能力**：删除 `ask` / `form` / `open_url`、`required`、`url`、`questions`、`fields`、`answers`、`data`，以及只服务它们的 schema 和 UI 分支；以后 Pi 有了再加回。
- **不保留 Pi 不存在的字段**：`secret`、`multiple`、作为 Pi 请求字段的 `defaultValue`、cancel request 和 `targetId` 都删除。`editor.prefill` 仍可归一成 workspace 内部的默认编辑内容，但不再声称它是 Pi 的 `defaultValue`。
- **input 的 placeholder 是提示，不是值**：`input.placeholder` 映射到独立 `placeholder` 字段；不能塞进 `defaultValue`，也不能在用户未输入时当作回答。
- **input / editor 一律按敏感文本处理**：即使 Pi 没有 `secret`，用户仍可能把 token 填进普通输入框。`input` / `editor` 的 value 不写 `ui.resolved.answer`、不写 transcript、不写日志；`confirm` / `select` 可以保留答案用于时间线。
- **不认识的 UI 类型不是正常产品场景**：只有 Pi 升级新增方法或接到非文档方法时才会出现。core 应主动回 cancelled 并记录 method/id 诊断，不能挂起等待，也不做猜测 UI。
- **桌面和手机是同一个用户**：不做多用户审批仲裁，也不做“桌面优先”。两边同时在线的同一请求，谁先提交有效回答谁生效；core 发 `ui.resolved` 后两边都关闭；后到的回答直接忽略，不再写回 Pi。
- **timeout 是 Pi 端行为，core 只维护自己的 pending**：Pi 在 `timeout` 到期时自动 resolve（select/input/editor → undefined，confirm → false），不向客户端发事件。core 到点删除自己的 pending、发 `ui.resolved(timeout)`，但不向 Pi 写 response；桌面/手机按 `createdAt + timeoutMs` 显示倒计时。
- **第一次有效回答生效**：重复回答和多客户端并发回答都只允许第一次写回 Pi；后续 no-op，不写 Pi、不发 `ui.resolved`。
- **未知 answer fail closed**：方法不匹配就取消，不能把 `value` 当 `confirm`，也不接受 legacy `value: boolean`。

## 2. 批次 1：请求生命周期

| 项 | 现状 | 状态 |
|---|---|---|
| `extension_ui_request` 解码 | `decode.go` → `handleUIRequest` | ✅ |
| 支持方法白名单 | `select` / `confirm` / `input` / `editor` | ✅ |
| 生成 `ui.requested` | 带 sessionId、requestId、turnId、method、kind | ✅ |
| pending 表 | Pi process 内 `pending[requestId]` | ✅ |
| 会话状态 `blocked` | 有待处理 UI 请求时进入，`blocked.kind` 使用 permission/question/auth | ✅ |
| 回答生成 `extension_ui_response` | `ui.response` → `sendUIResponse` | ✅ |
| 回答后 `ui.resolved` | resolution `answered` / `cancelled` | ✅ |
| 多请求排队 | pending 数组 + `uiRequests` snapshot；处理一个后仍 blocked | ✅ |
| 回答前重连 | `session.snapshot.uiRequests` 恢复 | ✅ |
| 回答后 snapshot | 从 `uiRequests` 移除 | ✅ |
| Pi 进程关闭 | pending 清空，避免 ghost dialog | ✅ |
| 无客户端 | 保持 blocked；不自动 allow | ✅ |
| 未知方法 | 目标：回 cancelled + 诊断，不挂起 | ○ |
| 重复 requestId | core 覆盖同一 request | ✅ |
| timeout | 字段已透传；目标：core 到点清 pending 并发 `ui.resolved(timeout)`，不写回 Pi；客户端显示倒计时 | ○ |
| 重复/后到回答 | 目标：第一次有效回答生效；后到不写 Pi、不发事件 | ○ |
| Pi cancel request | Pi 1.8 没有；删除 `ui.go` 的 `targetId` 分支 | — |

### 本批剩余待定

- timeout 到点与用户提交的竞争：以 core 的 pending 原子删除为准；先删除者生效，后到 no-op。
- 客户端断线/重连后的剩余时间以 `createdAt + timeoutMs` 计算；需要验证系统时钟偏差。
- 无客户端连接时保持 pending；没有 timeout 的请求不能自动消失。

## 3. 批次 2：字段映射

| Pi 字段 | workspace 字段 | 现状 | 状态 |
|---|---|---|---|
| `id` | `request.id` | 保留原 id | ✅ |
| `method` | `request.method` | Pi 当前全部四种双向方法 | ✅ |
| `title` | `request.title` | 透传 | ✅ |
| `message` | `request.message` | `confirm` 的说明；非空才写入 | ✅ |
| `options` | `request.options[]` | label/value 都用选项文字；单选 | ✅ |
| `placeholder` | `request.placeholder` | 新增独立字段；输入框灰色提示，不作为真实值 | ○ |
| `prefill` | `request.defaultValue` | 仅 `editor` 的初始编辑内容；workspace 内部归一字段 | ○ |
| `timeout` | `request.timeoutMs` | 透传；Pi 负责 resolve，core 负责清理 pending | ✅/○ |
| `notifyType` | 待批次 5 | 单向；不进入双向请求 | ○ |
| `statusKey` / `statusText` | 待批次 5 | 单向；不进入双向请求 | ○ |
| `widgetKey` / `widgetLines` / `widgetPlacement` | 待批次 5 | 单向；不进入双向请求 | ○ |
| `multiple` | — | Pi 1.8 没有；删除 | — |
| `defaultValue`（Pi 字段） | — | Pi 没有；`editor.prefill` 归一后在 workspace 内使用 | — |
| `secret` | — | Pi 1.8 没有；删除 | — |
| `targetId` | — | session tree 字段，不属于 extension UI | — |
| `required` | — | Pi 没有；删除 | — |
| `url` / `questions` / `fields` | — | Pi 没有 `open_url` / ask / form；删除 | — |

### 本批契约清理

- 从 `ui-request` 枚举和 schema 删除 `ask` / `form` / `open_url`
- 删除 `url`、`questions`、`fields`、`required`、`secret`、`multiple`
- 从 `ui-answer` 删除 `answers`、`data`、`timedOut`；只保留 `value`、`confirmed`、`cancelled`
- 删除只服务 ask/form 的 `ui-question`、`ui-form-field`、`ui-form-option`、`ui-answer-item`
- 新增 `placeholder` 到 `ui-request`
- 保留 workspace 的 `defaultValue` 仅用于 `editor.prefill`
- 删除桌面 `AskQuestions` / form / open_url / secret / multiple 分支，删除移动端 `ui-request-form` 分支
- 重新生成 Go / TS 类型和 examples

## 4. 批次 3：四种双向请求

| 方法 | Pi 语义 | 当前 UI | 回包 | 状态 |
|---|---|---|---|---|
| `confirm` | 是/否；message 放说明；timeout 默认 false | 聊天内 `ApprovalItem`，Deny / Allow | `{ confirmed: boolean }` | ✅ |
| `select` | 单选选项；timeout 默认 undefined | `UiRequestDialog` 选项列表 | `{ value }` | ✅ |
| `input` | 单行输入；placeholder；timeout 默认 undefined | `UiRequestDialog` 输入框 | `{ value }` | ✅ |
| `editor` | 多行编辑；prefill；没有 timeout | `UiRequestDialog` 多行编辑 | `{ value }` | ✅ |
| `cancel` | 不是请求方法；host 回包 cancelled | `{ cancelled: true }` | | ✅ |

要逐项检查：

- `confirm`：空 message、长 message、取消、拒绝、timeout 默认 false、无 UI 时 fail closed
- `select`：空选项、长选项、重复 label、默认选中、取消、timeout
- `input`：空值、placeholder、超长文本、取消、timeout；没有 secret
- `editor`：prefill、换行、超长文本、取消；没有 timeout
- 方法不匹配的 answer：必须 fail closed，不能把 `value` 当成 `confirm`
- `ui.resolved` 的 answer 形状是否与客户端提交的一致；input/editor 不持久化 value

契约只保留 Pi 当前的双向方法；`ask` / `form` / `open_url`、`secret`、`multiple` 不保留占位。

## 5. 批次 4：回包和安全语义

| 项 | 现状 | 状态 |
|---|---|---|
| `{ value }` | value 字符串 | ✅ |
| `{ confirmed }` | 布尔 | ✅ |
| `{ cancelled }` | 取消 | ✅ |
| `{ answers }` | 删除：Pi 没有 ask/form | ○ |
| `{ data }` | 删除：Pi 没有 form | ○ |
| 未知 answer | fail closed → cancelled | ✅ |
| 无 UI 时默认批准 | 不做 | ✅ |
| 重复 response | 当前会写第二次到 Pi；目标：第一次生效，后到 no-op | ○ |
| 多客户端同时回答 | 同一用户；目标：first answer wins，广播 `ui.resolved`，后到忽略 | ○ |
| input/editor answer 写 transcript | 目标：不写；`ui.resolved` 不带 value | ○ |
| input/editor answer 写日志 | 目标：不写 | ○ |
| timeout 清理 | 目标：core 到点删除 pending、发 `ui.resolved(timeout)`、不写回 Pi | ○ |
| secret 值脱敏 | Pi 1.8 没有 secret；不建立该字段 | — |
| 审批权限区分 | 同一用户；不引入独立 approval right | — |

### 本批已定

- 后到回答返回成功 no-op；不返回 stale 错误，客户端通过 `ui.resolved` 关闭。
- input/editor 的 value 不进入事件、transcript 或日志；只需知道 resolution。
- timeout 只表示“请求已过期”，不是批准、拒绝或取消；`answer` 不填。

## 6. 批次 5：单向 host UI 和 widget

这一批全部接入，不做“暂不接”。这些不是双向审批卡，没有 `ui.resolved`，也不进入 transcript。

| 方法 | Pi 语义 | GUI 目标 | 状态 |
|---|---|---|---|
| `notify` | 扩展通知；`notifyType` 为 info/warning/error | 立即 toast + 通知中心记录；不写 transcript | ○ |
| `setStatus` | 按 `statusKey` 设置/清空状态栏文字 | composer 上方扩展状态条；按 key 维护 | ○ |
| `setWidget` | 按 `widgetKey` 设置/清空 editor 上方或下方文本行 | composer 上方/下方 widget 区；`pi-subagents` 继续走专用结构化处理 | ○ |
| `setTitle` | 设置终端窗口/tab 标题 | TopBar 临时扩展标题覆盖；会话标题仍是 sidebar 与协议事实源 | ○ |
| `set_editor_text` | 设置编辑器文字 | 安全回填 composer：空草稿直接写入；已有草稿显示可确认的建议，不静默覆盖 | ○ |
| `extension_error` | 扩展错误 | 继续显示 error 卡 | ✅ |

### 实现原则

- 单向帧只产生 workspace 事件，不产生 `ui.requested` / `ui.resolved`，不阻塞 turn。
- `notify`：只进通知中心，窗口不在前台时同时发系统通知；不在聊天区弹顶部 toast。不把原始 Pi 帧交给 renderer。相同 seq 去重，避免扩展刷屏。
- `setStatus`：每个 `statusKey` 独立更新；`statusText` 为空/缺失时删除该 key，不残留旧文字。状态条只在有内容时出现。
- `setWidget`：按 `widgetKey` 保存 `widgetLines` 与 `widgetPlacement`；空数组/缺失清除该 widget。通用 widget 使用官方字符串行，不引入第二套结构化 widget 协议。`pi-subagents` 不重复渲染原始 JSON。
- `setTitle`：只覆盖 TopBar 的当前标题；不写 session name，不覆盖 sidebar 的会话标题。切换会话、会话重命名或进程关闭时清除覆盖。
- `set_editor_text`：不能静默覆盖用户草稿。草稿为空时直接填入；草稿非空时显示“扩展请求填入文本”的 inline 建议，用户确认后才替换，并提供撤销/关闭。
- 所有单向文本（notify/status/widget/title/editor text）先去掉 ANSI 转义，按纯文本显示；不写 transcript、不写日志。
- status/widget/title 是会话级 UI 状态；需要随 snapshot 恢复，避免重连后消失。`notify` 是瞬时事件，由通知中心本地保存，不进 snapshot。
- 未知单向方法仍记录 method/id 诊断，不猜测 UI，也不阻塞 Pi。

### 本批需要验证

- notify：info/warning/error、重复消息、窗口后台、通知中心点击定位会话
- status：多个 key、更新、清空、重连恢复、长文本截断
- widget：above/below、多个 key、清空、长行/多行、ANSI、`pi-subagents` 不重复
- title：覆盖、会话切换、重命名、清空、窗口标题不误写
- editor text：空草稿、已有草稿、用户拒绝、用户确认、撤销
- 脱敏：所有单向文本不进入 transcript、日志

## 7. 批次 6：桌面 UI

已确认：所有双向请求统一为消息流内 `UiRequestCard`，不再保留 `UiRequestDialog` modal。

| 项 | 决策 | 状态 |
|---|---|---|
| 请求形态 | `confirm` / `select` / `input` / `editor` 全部内联卡片；发生在 transcript 末尾 | 已定 |
| 一次显示 | 只显示 `uiRequests[0]`；顶部显示 `1 of 2`；resolved 后显示下一个 | 已定 |
| confirm | Deny / Allow；Enter 不批准；X / Esc 发送 `cancelled` | 已定 |
| select | 单选；数字键和方向键；选中后 Enter 提交；未选禁用 | 已定 |
| input | 独立 placeholder；Enter 提交；空值禁用 | 已定 |
| editor | 内联 textarea；Enter 换行；⌘/Ctrl+Enter 保存；卡片内滚动 | 已定 |
| 焦点 | 当前卡获得焦点；不做 focus trap；出现时滚到可见区域 | 已定 |
| timeout | 显示 `Expires in Ns`；最后 5 秒 warning；到 0 禁用，等待 core `ui.resolved(timeout)` | 已定 |
| composer | 请求 pending 时禁止发送，保留编辑、滚动和 Stop | 已定 |
| 取消 | X / Esc 必须发 `cancelled`，不能只隐藏卡片 | 已定 |
| secret / multiple | Pi 1.8 没有；删除 | — |
| 旧组件 | 删除 `UiRequestDialog`、`AskQuestions`、`FormFields`、`open_url` / form / ask 分支；`ApprovalItem` 并入 `UiRequestCard` | 待实现 |
| 通知 | 审批通知保留；窗口前台不重复弹 | ✅ |
| 重连 | snapshot 里有 pending 时恢复同一张卡；后台不自动抢焦点 | 已定 |

当前实现仍是 approval 内联、问题 modal；批次 6 的实现阶段按上表替换。不要继续扩展 `UiRequestDialog`。

## 8. 批次 7：移动 UI

已确认：移动端保留 **底部 sheet**，不做桌面式内联卡。底部 sheet 是移动端处理阻塞式请求的正确形态；桌面继续使用内联 `UiRequestCard`。

### 参考与取舍

- [Onyx `ToolApprovalCard`](https://github.com/onyx-dot-app/onyx/blob/main/mobile/src/components/chat/ToolApprovalCard.tsx)：在聊天内联展示 approval，保留 pending/decided 记录，使用 live region、错误恢复和 safe message；说明内联审批在移动端可行。
- [PostHog `AiConsentSheet`](https://github.com/PostHog/posthog/blob/master/products/mobile/src/features/chat/AiConsentSheet.tsx)：用底部 sheet 承载需要明确确认的 AI 权限，主/次操作各 44pt，overlay 与关闭行为明确。
- 本项目固定 gluestack v5 + UniWind，不引入 `@expo/ui`。所以底部 sheet 用 gluestack `Modal` 的 bottom-aligned content 实现，不另起原生 sheet 栈。

Pi 的四种请求是 blocking dialog，不是普通工具卡；移动端采用 sheet，避免把聊天内容压到不可用。

### 决策

| 项 | 决策 | 状态 |
|---|---|---|
| 形态 | 底部 sheet + scrim；不使用居中 web modal | 已定 |
| 队列 | 只显示 `uiRequests[0]`；标题显示 `1 of N`；resolved 后切换到下一个 | 已定 |
| 结构 | 标题 / 超时 / 消息在上，内容滚动，主次操作固定在底部安全区 | 已定 |
| confirm | Decline / Confirm；不自动确认；显式 `Cancel request` | 已定 |
| select | 单选 radio；未选禁用 Submit；空选项显示错误 | 已定 |
| input | 使用独立 `placeholder`；空值禁用；不显示 secret | 已定 |
| editor | 用 `defaultValue`/prefill 预填；多行输入；没有 timeout | 已定 |
| timeout | 根据 `createdAt + timeoutMs` 显示 `Expires in Ns`；最后 5 秒 warning；到 0 禁用；等 core `ui.resolved(timeout)` 关闭 | 已定 |
| 关闭 | overlay、硬件 Back、下滑都不静默取消；只允许显式 Cancel request | 已定 |
| 键盘 | 用既有 keyboard-aware 容器；底部操作不被键盘遮挡；输入/编辑器聚焦时 sheet 内容可滚动 | 已定 |
| 触控 | 所有操作最小 44pt；主/次按钮等宽或清晰分组；不使用小图标按钮作为唯一动作 | 已定 |
| 失败 | 提交失败保留表单和草稿，显示可读错误，允许重试；不本地伪造成功 | 已定 |
| 远端已处理 | 收到 `ui.resolved` 后关闭 sheet；若已有下一个 pending，继续显示下一个 | 已定 |
| 脱敏 | input/editor 答案不写 transcript、不写日志；只显示 resolution | 已定 |
| 清理 | 删除 `secret`、`multiple`、`ask`、`form`、`open_url`；删除 `RequestForm` / `ui-request-form.tsx`；`OptionList` 只保留单选 | 待实现 |

### 当前要改的代码

- `apps/mobile/src/components/ui-request-sheet.tsx`：删 `secret`/`multiple`/`ask`/`form`/`open_url` 分支；加 timeout、`1 of N`、固定底部操作、显式取消。
- `apps/mobile/src/components/ui-request-options.tsx`：删除 multiple/checkbox 分支，只保留 radio。
- `apps/mobile/src/components/ui-request-form.tsx`：删除。
- `apps/mobile/src/store/chat-store.ts`：保留 `uiRequests[0]` 选择逻辑；确保 `ui.resolved` 后清空并展示下一个。
- `apps/mobile/src/workspace/types.ts`：跟随契约清理 `secret` / `multiple` / `ask` / `form` / `open_url`。

## 9. 批次 8：测试和可观测性

| 项 | 现状 | 状态 |
|---|---|---|
| Pi fixtures：confirm | 有 | ✅ |
| Pi fixtures：input | 有 | ✅ |
| Pi fixtures：select / editor | 需确认覆盖 | ◐ |
| Pi fixtures：cancel | 有 | ✅ |
| Pi fixtures：timeout | 有字段断言；目标：core 到点清理与 UI 倒计时 | ◐ |
| Pi fixtures：secret | 不存在；删除 | — |
| Pi fixtures：multiple | 不存在；删除 | — |
| 未知方法 | 目标：cancelled + 诊断；不是产品 UI | ○ |
| 未知 answer | 目标：fail closed | ◐ |
| 多客户端回答 | 目标：first answer wins，后到忽略 | ○ |
| 无客户端 fail closed | core 状态有测试；完整 UI 测试缺失 | ◐ |
| input/editor value 持久化 | 目标：无 `ui.resolved.answer`、无 transcript、无日志 | ○ |
| desktop `ui.requested` / `ui.resolved` state | 有 | ✅ |
| mobile request sheet | 无完整自动化 | ◐ |
| 真实扩展 E2E | 无 | ○ |

### 本批测试矩阵

| 层 | 必测 | 现状 |
|---|---|---|
| 契约 | `ui.request` 只有 confirm/select/input/editor；无 secret / multiple / ask / form / open_url；`placeholder` 存在；`ui.answer` 只有 value / confirmed / cancelled | ○ |
| Pi fixture | 1.8.0 真实的 confirm / select / input / editor / cancel / timeout 帧；不手写猜测字段 | ◐ 仅有 1.6 旧 fixture |
| adapter | 字段映射、placeholder vs prefill、unknown method cancelled + 诊断、unknown answer fail closed | ◐ |
| 回答 | 重复 response 只写一次 Pi；后到 no-op；first answer wins；多客户端并发 | ○ |
| timeout | core 到点删除 pending、只发一次 `ui.resolved(timeout)`、不写回 Pi；snapshot 无残留 | ○ |
| 隐私 | input/editor value 不写 `ui.resolved.answer`、transcript、日志；未知方法诊断不记 message/title | ○ |
| 桌面 | `UiRequestCard` 四种方法、一次一个、`1 of N`、focus/Esc、composer 只禁发送、timeout、`ui.resolved` 切换下一个 | ○ 无组件测试 |
| 移动 | sheet 四种方法、44pt、键盘、安全区、timeout、显式取消、错误重试、远端 resolved 关闭 | ◐ 仅手工 |
| E2E | 用 Pi 1.8 官方 extension UI 示例跑 confirm/select/input/editor、cancel、timeout | ○ |
| 回归 | `just check`；Go/desktop 单测；mobile typecheck；不在 CI 里跑真实模型 | ◐ |

执行顺序：契约生成 → Pi fixture/adapter → session snapshot → desktop 组件 → mobile 手工/typecheck → 官方扩展 E2E → `just check`。

## 10. 代码落点

| 层 | 文件 |
|---|---|
| Pi 解码 | `apps/core/internal/harness/pi/decode.go` |
| Pi UI 归一/回包 | `apps/core/internal/harness/pi/ui.go` |
| Pi 进程 pending | `apps/core/internal/harness/pi/process.go` |
| Pi wire 字段 | `apps/core/internal/harness/pi/wire.go` |
| session pending/status | `apps/core/internal/session/live_state.go`、`live_snapshot.go` |
| workspace 契约 | `contracts/workspace/schemas/ui-request.json`、`ui-answer.json`、`event-ui-requested.json`、`event-ui-resolved.json` |
| 桌面请求 UI | 目标 `apps/desktop/src/renderer/src/features/chat/UiRequestCard.tsx`；当前 `ApprovalItem.tsx`、`UiRequestDialog.tsx` 待替换 |
| 桌面状态 | `apps/desktop/src/renderer/src/features/chat/session-state.ts` |
| 手机请求 UI | `apps/mobile/src/components/ui-request-sheet.tsx`、`ui-request-options.tsx`、`ui-request-form.tsx` |

## 11. 批次顺序

1. **批次 1–2 纠偏**：删除 Pi 不存在的 secret / multiple / defaultValue / cancel request；补 placeholder；清理契约。
2. **批次 4 回包和安全**：first answer wins；timeout 清理；input/editor 不持久化；unknown answer fail closed。
3. **批次 5 单向 host UI**：notify / setStatus / setTitle / set_editor_text / widget。
4. **桌面验收**：四种请求、timeout、focus、Escape、多请求。
5. **移动验收**：sheet、timeout、安全区、重连。
6. **测试补齐**：timeout、duplicate、multi-client、unknown、input/editor 脱敏、真实扩展 E2E。

每一批先确认产品和协议决定，再写实现；不要先做一个与 Pi 语义不一致的 UI。
