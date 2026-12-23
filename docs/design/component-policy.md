# 组件规范

状态：强制。本页是桌面端 UI 组件来源与修改边界的唯一规范；旧设计文档、已删除的旧原型、截图与口头约定和本页冲突时，以本页为准。

## 来源顺序

1. **AI Elements**：聊天、消息、输入框、提问卡片/确认、状态提示等 AI 界面，只使用 [AI Elements](https://ui.shadcn.com/docs/ai-elements) 页面当前列出的完整 patterns。
2. **shadcn/ui**：AI Elements 不覆盖的 shell 与基础控件，使用 shadcn/ui 官方组件（Sidebar、Dialog、Dropdown Menu、Popover、Tooltip、Progress、InputGroup 等）。
3. **Lucide**：通用 UI 图标只用配置里的 `lucide` 图标库，`components.json` 声明 `iconLibrary: "lucide"`。

没有现成组件时先停下来讨论。禁止临时手写 primitive、重复实现菜单/焦点/关闭/拖拽/tab/composer，或引入第二套图标库。

## 目录与冻结

以下文件受 `apps/desktop/components.lock.json` 保护（sha256 必须一致；清单以校验脚本与当前 lock 为准）：

- `apps/desktop/src/renderer/**/components/ui/**`（shadcn/AI Elements 生成的基础组件，当前 25 个文件）。
- 官方组件依赖的生成文件：`src/renderer/src/lib/utils.ts`、`src/renderer/src/hooks/use-mobile.ts`，以及以后用到的官方 hooks / lib（如高亮相关文件；加入时由 `node scripts/check-components.mjs --write` 登记，并在 PR 展示 lock diff）。
- 当前 lock 共 27 个文件（25 个 `components/ui/**` + `lib/utils.ts` + `hooks/use-mobile.ts`）。

不在 `components.lock.json` 内的应用文件（可正常修改，但需遵守 Tailwind token / 不手搓 primitive 规则）：

- `apps/desktop/src/renderer/src/styles.css`：产品主题 token（颜色/字体等 CSS 变量）。
- `apps/desktop/src/renderer/src/app.css`：布局变量、细滚动条、reduced-motion 与焦点中和规则（unlayered 覆盖受保护组件默认 ring，仅保留控件自身 1px 边框/淡背景）。
- shadcn 官方 preset 基础样式不拷入仓库，由依赖锁定：`shadcn/tailwind.css`、`tw-animate-css` 等通过 `pnpm-lock.yaml` 固定版本。

规则：

- 只允许通过 shadcn 官方 CLI 或 AI Elements 页面给出的安装/复制方式新增或更新受保护文件。
- 禁止手改受保护文件，包括改样式、改 class、改导出、改内部逻辑、删组件。
- 禁止在 features 层复刻受保护目录里已有的组件；特性目录只做 composition、业务状态与布局。
- 需要视觉差异时，通过外层 composition、现有 variants、CSS token 和主题实现；不要 fork 组件。
- `components/ui` 内不出现 `// custom`、临时覆盖或本地分叉。
- 图标：通用图标来自 Lucide；不新增图标包。Bot 的 BlobAvatar 头像为产品自有插画（非 UI primitive），由名字确定性 SVG 生成、颜色来自 daemon（`bot.color` / `bots.suggest`）。

## 重建状态（已恢复）

T0 删除了旧 desktop 与旧 lock；**T5 已重建新 desktop 的受保护组件、`apps/desktop/components.lock.json`（27 个文件）与 `scripts/check-components.mjs` 校验，并已纳入 `just check`**（`just check-components`）。新增/改动组件的 PR 必须展示 lock diff 并跑 `just check-components`。

## AI Elements

- 官网的 AI Elements 是 **patterns**，不是可直接安装的组件文件。官方安装命令安装的是它们依赖的 shadcn 基础组件；pattern 本身是 composition，放在 features 层使用，禁止伪造 AI Elements 组件空壳。
- 使用页面当前列出的完整 patterns；数量以官网页面为唯一来源，不在仓库维护第二份清单。
- 已有数据不足时使用 pattern 自带的空状态；不伪造数据，也不为了让组件出现而写假 UI。
- AI 界面不保留手写替代品：消息、输入、提问卡片/确认等优先用 AI Elements patterns 的 composition；基础组件从 `components/ui` 取。
- AI Elements 没有 sidebar、Bot 列表、对话布局、窗口 chrome；这些用 shadcn/ui 基础组件组合，不拿 AI Elements 硬套。
- desktop preset 为 `radix-vega`（ADR-0025）；preset CSS 与基础组件按官方来源更新，不手改。

## 安装与 lock

从 `apps/desktop` 使用官方 CLI：

```bash
cd apps/desktop
pnpm dlx shadcn@latest add <component>
```

安装或更新后重建 lock，并在 PR 中单独展示 lock diff：

```bash
# 回到仓库根目录（T5 重建 hash 校验脚本后）
node scripts/check-components.mjs --write
just check
```

- `apps/desktop/components.lock.json` 只记录来源、受保护目录与每个文件的 `sha256`；禁止手改 lock。
- lock 更新只能来自官方组件安装/升级，不能用来「接受」手改。
- 上游更新是独立 PR：先按官方 registry 更新，再重建 lock，再跑 `just check`。

## 评审

- 受保护目录出现任何 diff，先看 `apps/desktop/components.lock.json` 的官方来源更新；没有对应 registry 更新的 diff 直接拒绝。
- 新增 UI 必须在 PR 写明使用了哪个 AI Elements/shadcn 组件；找不到就停下来，不用「最小自研」替代。
- 不得依据已删除的旧原型或旧文档恢复旧布局、自带手写 CSS 或自写 primitive。
