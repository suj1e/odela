# 组件规范

状态：强制。本页是桌面端 UI 组件来源与修改边界的唯一规范。旧设计文档、原型、截图与口头约定和本页冲突时，以本页为准。

## 来源顺序

1. **AI Elements**：聊天、输入、上下文、推理、工具、计划、队列、子代理、模型选择、文件树、终端、确认等 AI 界面，只使用 [AI Elements](https://ui.shadcn.com/docs/ai-elements) 页面当前列出的完整 patterns。
2. **shadcn/ui**：AI Elements 不覆盖的 shell 与基础控件，使用 shadcn/ui 官方组件（Sidebar、Tabs、Resizable、Sheet、Dropdown Menu、Tooltip、Progress 等）。
3. **Lucide**：通用 UI 图标只用配置里的 `lucide` 图标库。`components.json` 已声明 `iconLibrary: "lucide"`。
4. **品牌标识**：Pi 使用官方品牌图形，不替换成 Lucide 通用图标：
   - Pi：<https://pi.dev/logo-auto.svg>

没有现成组件时先停下来讨论。禁止临时手写 primitive、重复实现菜单/焦点/关闭/拖拽/tab/composer，或引入第二套图标库。

## 目录与冻结

以下目录是受保护目录，文件内容必须与 `apps/desktop/components.lock.json` 完全一致：

- `apps/desktop/src/renderer/src/components/ui/**`
- 官方组件依赖的 `hooks/use-highlighted-code.ts`、`lib/highlighter.tsx`、`lib/utils.ts` 与 `styles-vega.css` 也由 lock 校验。

规则：

- 只允许通过 shadcn 官方 CLI 或 AI Elements 页面给出的安装/复制方式新增或更新。
- 禁止手改受保护文件，包括改样式、改 class、改导出、改内部逻辑、删组件。
- 禁止在 `features/**` 复刻受保护目录里已有的组件；特性目录只做 composition、业务状态与布局。
- 需要视觉差异时，通过外层 composition、现有 variants、CSS token 和主题实现；不要 fork 组件。
- `components/ui` 内不出现 `// custom`、临时覆盖或本地分叉。
- 图标：通用图标来自 Lucide；Pi 用官方品牌 SVG；不新增图标包。

## AI Elements

- 当前官网的 AI Elements 是 **patterns**，不是 20 个可安装组件文件。官方安装命令安装的是它们依赖的 shadcn 基础组件；pattern 本身是 composition，放在 `features/**` 使用，禁止伪造 AI Elements 组件空壳。
- 使用页面当前列出的全部 patterns：不按当前功能删减，不把“暂时用不到”作为不安装底层组件的理由。数量以官网页面为唯一来源，不在仓库维护第二份清单。
- 已有数据不足时使用 pattern 自带的空状态；不伪造数据，也不为了让组件出现而写假 UI。
- AI 界面不再保留手写替代品：消息、输入、上下文、推理、工具、计划、任务、队列、子代理、模型选择、文件树、终端、确认都优先用 AI Elements patterns 的 composition；基础组件从 `components/ui` 取。
- AI Elements 没有 sidebar、右侧 dock、四向布局、窗口 chrome；这些用 shadcn/ui 基础组件组合，不拿 AI Elements 硬套。
- desktop 当前 preset 为 `radix-vega`；依赖 `shadcn/tailwind.css` 与仓库内的 `styles-vega.css`。preset CSS 和基础组件都按官方来源更新，不手改。

## 安装与 lock

从 `apps/desktop` 使用官方 CLI：

```bash
cd apps/desktop
pnpm dlx shadcn@latest add <component>
```

安装或更新后重建 lock，必须在 PR 中单独展示 lock diff：

```bash
# 回到仓库根目录
node scripts/check-components.mjs --write
just check-components
```

- `apps/desktop/components.lock.json` 只记录来源、受保护目录与每个文件的 `sha256`；禁止手改 lock。
- lock 更新只能来自官方组件安装/升级，不能用来“接受”手改。
- 上游更新是独立 PR：先按官方 registry 更新，再重建 lock，再跑 `just check`。
- `just check` 会执行 hash 检查；受保护文件被改动、被删除、出现未登记文件都会失败。

## Shell 与 Chat 边界

- 顶栏只保留两个全局 toggle：左侧栏、右侧栏；会话标题靠左，不显示项目名。chat 没有独立 header。状态点在 session 行，更多操作留在各自 pane/tab strip。
- 左侧栏：New session、Plugins、按 workspace 目录分组的 folder/session 列表；不保留 Agents/Projects 状态分组；Pi 使用官方品牌 mark。
- 右侧栏：一个 tab strip + 一个 active surface；不写第二套 tab primitive。
- 输入框、上下文、模型选择、附件、审批等使用 AI Elements/shadcn 现有模式；没有聊天 header 可放 context 胶囊。
- `Hint` 只用于 icon-only chrome、工具栏、图表 hover 等没有可见文字的可交互目标；可见标题、文件路径、badge、模型行、下载项和普通按钮使用 `title` / `aria-label`，不再套 `Hint`。
- modal 内自动聚焦的输入框不要包 `Hint`；tooltip 会成为更高层可关闭层，吞掉第一次 Escape。完整路径用 `title`。

## 评审

- 受保护目录出现任何 diff，先看 `apps/desktop/components.lock.json` 的官方来源更新；没有对应 registry 更新的 diff 直接拒绝。
- 新增 UI 必须在 PR 写明使用了哪个 AI Elements/shadcn 组件；找不到就停下来，不用“最小自研”替代。
- 旧设计文档、原型和截图已清理；不得据此恢复已废弃的布局、composer、pane 规范或自写 tab strip。
