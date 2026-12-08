# Pi RPC extension UI 完整清单

状态：讨论中（2026-12-08）

本页只讨论 Pi RPC 的 extension UI，不重复 Composer、工具卡、模型选择等普通 RPC 能力。普通 RPC 覆盖见 [`../subsystems/pi-rpc.md`](../subsystems/pi-rpc.md)，core 会话模型见 [`../subsystems/core.md`](../subsystems/core.md)。

## 0. 口径

官方基线：Pi `1.8.0`。

- 传输：`pi --mode rpc` 的 stdin/stdout JSONL
- 请求：`extension_ui_request`
- 回包：`extension_ui_response`
- 规范：RPC Extension UI、JSON Event Stream
- odela 不注入 permission extension，不替 Pi 决定策略
- 原始 Pi 帧不出 core；客户端只认 `contracts/workspace` 的 `ui.requested` / `ui.resolved`
- 不做 TUI fallback，不伪造 Pi 没有的 UI 方法

状态：

| 标记 | 含义 |
|---|---|
| ✅ | 已实现并有测试或真实运行验证 |
| ◐ | 部分实现，UI/测试/边界仍未完整 |
| ○ | 未实现或有意忽略 |
| — | Pi 没有这个能力 |
| ⚠ | 有风险或需要产品决策 |

## 1. 边界

| 项 | 结论 | 状态 |
|---|---|---|
| 使用官方 RPC extension UI | 是的，桥接 `extension_ui_request` / `extension_ui_response` | ✅ |
| 自定义审批协议 | 不做 | ✅ |
| 注入 permission extension | 不做 | ✅ |
| 终端 TUI fallback | 不做 | ✅ |
| 无客户端时自动批准 | 不做；保持 blocked / fail closed | ✅ |
| 原始 Pi 帧进入 renderer | 不做；core adapter 归一 | ✅ |
| Pi 没有的 `ask` / `form` / `open_url` | 不生成 UI | — |
| 单向 host UI | 当前基本忽略，见批次 5 | ○/◐ |

### 已定决策（2026-12-08）

- **四种双向方法不是限制**：`confirm` / `select` / `input` / `editor` 是 Pi 当前全部的双向 UI 方法，四种都会支持；我们不会再加一个更窄的允许列表。Pi 未来新增方法时扩 adapter，不靠猜测 UI。
- **契约只保留 Pi 当前能力**：删除 `ask` / `form` / `open_url`、`required`、`url`、`questions`、`fields` 以及只服务它们的回答形状；以后 Pi 有了再加回。
- **secret 请求要接**：core 必须产生带 `secret: true` 的 `ui.requested`；桌面和手机显示密码输入（masked / secureTextEntry）。secret 值不得写入日志、transcript 或 `ui.resolved.answer`。没有客户端时保持 pending/blocked，不自动取消，也不默认批准。
- **不认识的 UI 类型不是正常产品场景**：Pi 的双向 UI 方法固定为 `confirm` / `select` / `input` / `editor`，我们全部适配。只有 Pi 升级新增方法或接到非文档方法时才会出现“未知”；core 应主动回 cancelled 并记录诊断，不能挂起等待，也不做猜测 UI。
- **桌面和手机是同一个用户**：不做多用户审批仲裁，也不做“桌面优先”。两边同时在线的同一请求，谁先提交有效回答谁生效；core 发 `ui.resolved` 后两边都关闭；后到的回答直接忽略，不再写回 Pi。
- **timeout 必须显示**：请求卡和审批卡按 `createdAt + timeoutMs` 显示剩余秒数；到 0 后显示 timed out 并禁用提交，等待 Pi/core 的 `ui.resolved`。不自己伪造取消，也不把超时当成批准。

## 2. 批次 1：请求生命周期

这一批只看“请求从 Pi 到客户端，再回到 Pi”的闭环。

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
| 请求被 Pi 取消 | `extension_ui_request` method `cancel` + `targetId` → `ui.resolved(cancelled)` | ✅ |
| 回答前重连 | `session.snapshot.uiRequests` 恢复 | ✅ |
| 回答后 snapshot | 从 `uiRequests` 移除 | ✅ |
| Pi 进程关闭 | pending 清空，避免 ghost dialog | ✅ |
| 无客户端 | 保持 blocked；不自动 allow | ✅ |
| 未知方法 | 仅版本/非文档方法保护；目标：回 cancelled + 诊断，不挂起 | ○ |
| 重复 requestId | core 覆盖同一 request | ✅ |
| timeout | 已透传 `timeoutMs`；目标：桌面/手机显示剩余时间，到 0 禁用提交，仍等 Pi resolve | ⚠ |
| secret | 当前 adapter 丢弃；目标：桥接 `secret:true`，显示密码框，答案脱敏 | ⚠ |

### 本批剩余待定

- secret 请求在无客户端连接时保持 blocked；core 重启后是否继续保留 pending，需要按 snapshot 语义验证。
- timeout 倒计时在客户端断线/重连后的剩余时间以 `createdAt + timeoutMs` 计算，需验证时钟偏差。

## 3. 批次 2：字段映射

| Pi 字段 | workspace 字段 | 现状 | 状态 |
|---|---|---|---|
| `id` | `request.id` | 保留原 id | ✅ |
| `method` | `request.method` | Pi 当前全部四种双向方法 | ✅ |
| `title` | `request.title` | 透传 | ✅ |
| `message` | `request.message` | 非空才写入 | ✅ |
| `options` | `request.options[]` | label/value 都用选项文字 | ✅ |
| `multiple` | `request.multiple` | 透传 | ✅ |
| `defaultValue` | `request.defaultValue` | 透传 | ✅ |
| `placeholder` | `request.placeholder` | 新增独立字段；输入框灰色提示，不作为真实值 | ⚠ |
| `prefill` | `request.defaultValue` | 没有 defaultValue 时才作为默认值 | ⚠ |
| `timeout` | `request.timeoutMs` | 透传；目标是桌面/手机显示倒计时，Pi 仍负责 resolve | ⚠ |
| `secret` | `request.secret` | 目标：桥接 `secret:true`，显示密码框，答案脱敏 | ⚠ |
| `targetId` | cancel 关联 | 用于取消 pending request | ✅ |
| `required` | — | 删除：Pi 当前没有这个字段 | ○ |
| `url` / `questions` / `fields` | — | 删除：Pi 没有 `open_url` / ask / form | ○ |

### 本批契约清理

- 从 `ui-request` 枚举和 schema 删除 `ask` / `form` / `open_url`
- 删除 `url`、`questions`、`fields`、`required`
- 从 `ui-answer` 删除 `answers`、`data`；只保留 `value`、`confirmed`、`cancelled`
- 删除只服务 ask/form 的 `ui-question`、`ui-form-field`、`ui-form-option`、`ui-answer-item`
- 删除桌面 `AskQuestions` / form / open_url 分支，删除移动端 `ui-request-form` 分支
- 重新生成 Go / TS 类型和 examples
- 新增 `placeholder` 到 `ui-request`，桌面/手机输入框分别消费 value 和 placeholder

## 4. 批次 3：四种双向请求

| 方法 | Pi 语义 | 当前 UI | 回包 | 状态 |
|---|---|---|---|---|
| `confirm` | 是/否；message 放说明 | 聊天内 `ApprovalItem`，Deny / Allow | `{ confirmed: boolean }` | ✅ |
| `select` | 单个或多个选项 | `UiRequestDialog` 选项列表 | `{ value }` | ✅ |
| `input` | 单行输入；placeholder/default | `UiRequestDialog` 输入框 | `{ value }` | ✅ |
| `editor` | 多行编辑；prefill/default | `UiRequestDialog` 多行编辑 | `{ value }` | ✅ |
| `cancel` | 不是请求方法；回包 cancelled | `{ cancelled: true }` | | ✅ |

要逐项检查：

- `confirm`：空 message、长 message、取消、拒绝、approval 通知、无 UI 时 fail closed
- `select`：空选项、长选项、重复 label、`multiple`、默认选中、取消
- `input`：空值、defaultValue、placeholder、secret（见批次 1）、超长文本、取消
- `editor`：prefill、换行、超长文本、取消
- 方法不匹配的 answer：必须 fail closed，不能把 `value` 当成 `confirm`
- `ui.resolved` 的 answer 形状是否与客户端提交的一致

契约只保留 Pi 当前的双向方法；`ask` / `form` / `open_url` 不保留占位。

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
| secret 值写日志 | 目标：bridge secret，但永不写日志 | ⚠ |
| secret 值写 transcript | 目标：不写 transcript；`ui.resolved` 不带明文 | ⚠ |
| response 被重复提交 | 目标：第一次有效回答生效；后到直接忽略，不再写 Pi | ○ |
| 多客户端同时回答 | 同一用户；目标：first answer wins，广播 `ui.resolved`，后到忽略 | ○ |
| 审批权限区分 | 同一用户；不引入独立 approval right | — |

### 本批剩余待定

- secret answer 的脱敏边界：`ui.resolved` 只保留 resolution，不带 answer；日志和 transcript 都要有测试。
- 后到回答返回“已被处理”还是静默忽略；产品选择静默关闭即可，接口层可返回 resolved。

## 6. 批次 5：单向 host UI 和 widget

这些不是双向审批卡，当前大多忽略。

| 方法 | 语义 | 当前 | 状态 |
|---|---|---|---|
| `notify` | 扩展通知 | 忽略 | ○ |
| `setStatus` | 扩展状态栏 | 忽略 | ○ |
| `setTitle` | 扩展改标题 | 忽略；普通 `session_info_changed` 已处理 | ○ |
| `set_editor_text` | 改编辑器内容 | 忽略 | ○ |
| `setWidget` | 扩展 widget | 只处理 `pi-subagents` | ◐ |
| 其它 widget | 自定义 UI | 忽略 | ○ |
| `extension_error` | 扩展错误 | 显示 error | ✅ |

### 本批要确认

- `notify` 是否映射为应用内 toast / 通知中心，还是明确忽略？
- `setStatus` 是否映射为 composer/status line，还是只允许 Pi 自己的状态？
- `setTitle` 和普通 session title 的优先级？
- `set_editor_text` 会不会覆盖用户草稿？默认应拒绝，除非产品明确允许。
- 通用 widget 是否永远不做；若做，是否走 plugin tab，而不是自造第二套 widget 协议？

## 7. 批次 6：桌面 UI

| 项 | 现状 | 状态 |
|---|---|---|
| confirm 内联审批卡 | `ApprovalItem` | ✅ |
| select/input/editor 对话框 | `UiRequestDialog` | ✅ |
| 取消 | `cancelled` | ✅ |
| secret 输入 masking | 客户端支持，但 Pi adapter 不发 secret 事件 | ⚠ |
| 多请求 | 第一张卡/第一个 dialog 展示，处理完再下一个 | ✅ |
| focus / Escape / 键盘提交 | 已具备基础；需逐方法验收 | ◐ |
| 审批通知 | main notification；窗口前台不重复弹 | ✅ |
| 重连恢复 | snapshot uiRequests | ✅ |
| dialog 内 tooltip 吞 Escape | `Hint` 清理后已修；所有 request dialog 需保持 | ✅ |

桌面本批只验收实际组件，不重新定义协议。

- timeout：`ApprovalItem` 和 `UiRequestDialog` 都显示剩余秒数；到 0 禁用按钮；`ui.resolved` 到达后关闭。

## 8. 批次 7：移动 UI

| 项 | 现状 | 状态 |
|---|---|---|
| select/confirm/input/editor sheet | mobile `ui-request-sheet` | ✅ |
| secret secureTextEntry | UI 支持；Pi adapter 不发 | ⚠ |
| multiple 选项 | 支持 | ✅ |
| 键盘/安全区/长内容 | 基础已有；需真机验收 | ◐ |
| timeout 倒计时 | 需在 sheet/审批区显示剩余时间，到 0 禁用 | ○ |
| 审批通知/推送 | 未作为 extension UI 的完整闭环 | ○ |
| 重连 pending request | 依赖 workspace snapshot | ◐ |

## 9. 批次 8：测试和可观测性

| 项 | 现状 | 状态 |
|---|---|---|
| Pi fixtures：confirm | 有 | ✅ |
| Pi fixtures：input | 有 | ✅ |
| Pi fixtures：select / editor | 需确认覆盖 | ◐ |
| Pi fixtures：cancel | 有 | ✅ |
| Pi fixtures：multiple | 需确认 | ◐ |
| Pi fixtures：timeout | 有字段断言；目标：桌面/手机倒计时和到 0 禁用 | ◐ |
| Pi fixtures：secret | 目标：桥接、mask、answer 脱敏 | ○ |
| 未知方法 | 目标：cancelled + 诊断；不是产品 UI | ○ |
| 多客户端回答 | 目标：first answer wins，后到忽略 | ○ |
| 无客户端 fail closed | core 状态有测试；完整 UI 测试缺失 | ◐ |
| desktop `ui.requested` / `ui.resolved` state | 有 | ✅ |
| mobile request sheet | 无完整自动化 | ◐ |
| 真实扩展 E2E | 无 | ○ |
| 请求/回答脱敏日志 | 未专门验证 | ⚠ |

## 10. 代码落点

| 层 | 文件 |
|---|---|
| Pi 解码 | `apps/core/internal/harness/pi/decode.go` |
| Pi UI 归一/回包 | `apps/core/internal/harness/pi/ui.go` |
| Pi 进程 pending | `apps/core/internal/harness/pi/process.go` |
| Pi wire 字段 | `apps/core/internal/harness/pi/wire.go` |
| session pending/status | `apps/core/internal/session/live_state.go`、`live_snapshot.go` |
| workspace 契约 | `contracts/workspace/schemas/ui-request.json`、`ui-answer.json`、`event-ui-requested.json`、`event-ui-resolved.json` |
| 桌面请求 UI | `apps/desktop/src/renderer/src/features/chat/ApprovalItem.tsx`、`UiRequestDialog.tsx` |
| 桌面状态 | `apps/desktop/src/renderer/src/features/chat/session-state.ts` |
| 手机请求 UI | `apps/mobile/src/components/ui-request-sheet.tsx`、`ui-request-options.tsx`、`ui-request-form.tsx` |

## 11. 批次顺序建议

1. **生命周期和隐私**：secret、timeout、重复回答、版本保护
2. **四种双向方法**：confirm / select / input / editor 逐项验收
3. **多客户端一致性**：同一用户，first answer wins，后到忽略
4. **单向 host UI**：notify / setStatus / setTitle / set_editor_text
5. **widget**：只保留 pi-subagents，还是支持通用 widget
6. **测试补齐**：secret、unknown、timeout、multiple、真实扩展 E2E

每一批先确认产品和协议决定，再写实现；不要先做一个与 Pi 语义不一致的 UI。
