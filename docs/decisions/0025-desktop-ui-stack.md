# 0025 桌面 UI 栈：Electron + React + Tailwind + shadcn/ui + AI Elements

- 日期：2026-12-23
- 状态：已接受（2026-12-23；用户确认，并同意按需增加其他组件）

## 背景

新产品把桌面端从「会话工作台」改为「Bot 列表 + 对话/提问卡片」。旧原型（已随正式 desktop 落地删除）曾用 React + 手写 CSS 做了可点演示；正式实现需要选定 UI 栈，并且不能照搬原型手写 CSS（仓库红线：不手搓 primitive、组件来源固定、UI/UX 是功能门禁）。

另外用户问到 AG-UI / CopilotKit 是否可作为现成 chat UI。调研结论：AG-UI 是协议；CopilotKit 的 React SDK（`@copilotkit/react-core` v2）提供 `CopilotChat` / `CopilotSidebar` / `CopilotPopup` 等预置组件，但它围绕「单个 agent 的 run 事件流」工作，需要 Copilot Runtime（Node 请求处理器）+ AG-UI 事件流，或至少把 odela 本地 daemon 的 JSON-RPC/NDJSON 消息翻译成 AG-UI 事件；其预置布局/样式与 odela 原型的左栏 Bot 列表 + 右栏对话相冲，也需要额外进程与依赖。

## 选项

1. **CopilotKit UI + AG-UI adapter**：现成 chat 组件；代价是要在 Electron 内/旁增加 Node Copilot Runtime 并做 odela↔AG-UI 双向翻译；与 daemon JSON-RPC 协议重复；单 agent 模型不适配多 Bot 列表；与 shadcn/AI Elements 红线冲突。
2. **沿用原型 React + 手写 CSS**：迁移快；违反不手搓 primitive 红线，样式难维护，需额外 ADR 破例。
3. **Electron 45 + React 19 + TS + Tailwind 4 + shadcn/ui（Radix，`radix-vega`）+ AI Elements patterns + Lucide**：按原型布局/交互用现有组件组合；符合仓库红线与旧 desktop 验证过的脚手架；代价是初期组件安装/主题映射工作量。

## 结论

选 3。用户确认同意该 UI 栈，并同意按需增加其他组件（新增组件仍遵循组件来源与受保护目录/校验规则，涉及新依赖时说明理由）。

- desktop 保持 Electron + React + TypeScript + Tailwind CSS 4；基础组件用 shadcn/ui（Radix），AI 界面用 AI Elements patterns 做 composition；图标只 Lucide。
- 布局/视觉以原型为参考，但不把原型手写 CSS 直接搬进正式 renderer；颜色/间距/圆角走 Tailwind token 与主题变量。
- 不采用 CopilotKit / AG-UI（M1）；只借鉴其 slots/provider 组件组织与 interrupt 语义（见 `docs/plans/odela-tech-design.md` 第 6 节）。
- 受保护组件目录与 `components.lock.json` 校验机制保留并重建到新 desktop；`component-policy.md` 去旧 Pi/pane 条款。
- mobile 后续（未排期；本轮不做）用 Swift + SwiftUI 原生（用户已定），启动时再写新的 mobile UI 栈决策；旧 ADR-0015（gluestack + UniWind）随旧 mobile 代码删除而失效。

## 后果

- 变容易：组件/聊天/AI 界面有统一来源与受保护边界；与旧仓库检查机制延续。
- 变难：原型与正式实现的样式不共用，需用 Tailwind/shadcn 重写；要重建 shadcn 初始化、组件 lock 与主题 token。
- 必须同步：`docs/plans/odela-tech-design.md`、`docs/plans/odela-m1-implementation-plan.md`、`docs/design/component-policy.md`（重写）、`docs/coding-standard.md`（去旧 pane 条款）。

## 复审条件

- shadcn/ui + AI Elements 无法覆盖 Bot 列表/对话/QuestionCard 的关键交互，且自研代价过高。
- 需要将 odela 对外暴露为 AG-UI agent，或同时接 CopilotKit 生态前端。
