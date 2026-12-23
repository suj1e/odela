# 桌面 UI/UX 标准

本页是 odela 桌面端的通用 UI/UX 门禁；组件来源、受保护目录和 hash 规则见 [`component-policy.md`](component-policy.md)。旧产品（Pi 会话/pane/四栏 shell）的专属设计已删除，不据旧文档或截图恢复。

## 1. 技术底座

| 层 | 选型 |
| --- | --- |
| 运行时 | Electron 45 |
| 构建 | electron-vite + Vite |
| UI | React + TypeScript + Tailwind CSS 4 |
| 基础组件 | shadcn/ui（Radix，preset `radix-vega`） |
| AI 界面 | AI Elements patterns，以 composition 落在 features 层 |
| 图标 | Lucide |
| 动效 | CSS/Tailwind + `tw-animate-css`（或等价）；不手写 rAF 动画 |

具体版本与目录在 T5 脚手架落地时确定；布局与交互以 `prototype/odela-desktop/` 为参考，但样式用 Tailwind token 与 shadcn 重写，不拷贝原型手写 CSS。

## 2. 界面结构（目标）

- **左栏**：搜索、新建 Bot、Bot 列表（头像/颜色、名字、最近一条消息摘要）、删除、设置入口。
- **右栏**：选中 Bot 的对话流（日期分隔、消息气泡、QuestionCard）+ Composer（`+` 附件首版占位）。
- **弹窗**：新建 Bot（随机名字/配色，可改，显示目录预览）、删除确认（提示停终端 + 删消息 + 删目录）、设置（默认 agent、工作空间路径、关于）。
- **typing/working 指示**：由 `bot.status`（`hc` 官方 `events.subscribe` 快照/事件里的 `Terminal.status.state`，OSC 7501 五态或 `null`）驱动，不做 `hc get` 定时轮询、不用假定时器，不解析终端输出。`working` 显示 Drafting，`blocked`/`error` 在列表行尾用状态 badged，其余无指示。
- **视觉 token**：颜色、间距、圆角、阴影一律走 Tailwind token / 主题变量，不写一次性魔法值；不套大圆角卡片套卡片，阴影只用于浮层。

## 3. 状态与数据真实性

- 所有 Bot、消息、状态来自 daemon（本地 socket JSON-RPC + 事件流）；不写客户端演示逻辑、内置种子 Bot 或自动回复。
- 空、加载、错误、禁用都要有具体文案与恢复路径；`hc send` 失败等错误必须在时间线或界面可见，不静默。
- 不伪造能力、badge、策略或状态；没有数据时用空状态，不补零、不猜。
- 写操作以 daemon 回执为准；断线重连后重新拉取，不做假成功。

## 4. 交互与可访问性

- 交互元素要有可访问名称与键盘路径；焦点顺序可预测。
- 菜单/弹层用 Radix：Esc 关闭、焦点返回触发控件；模态要与背景隔离。
- 图标按钮必须有 `aria-label`；可见标签用原生文本，不重复套 tooltip。
- **禁止 focus ring 双层壳**：焦点只改控件自身的 1px 边框、下划线或淡背景，不得在控件外再套 `focus ring`、3px ring、双层轮廓或「壳子」；shadcn primitive 的默认 ring 由宿主样式中和。
- 滚动用浏览器原生滚动与滚动锚点；不手写滚动物理，不每帧把 `scrollTop` 钉到底部；自动跟随只由明确的新内容/发送触发。
- 滚动条统一细 overlay 样式；不显示系统默认粗条。
- 附件入口首版是占位，明确提示 M2，不假装已支持上传。
- 错误和确认操作（如删除 Bot）要说明后果并提供取消。

## 5. 动效

- DOM / CSS / Tailwind / WAAPI 优先；简单 hover、布局和状态过渡不引入 canvas。
- 尊重 `prefers-reduced-motion`：停装饰动画；动画不能阻塞输入或改变滚动位置。
- M1 不需要 PixiJS 效果层；如后续确需，先在 ADR 记录理由，并遵守 `AGENTS.md` 的效果层预算（aria-hidden、pointer-events none、共享 renderer、失败回退静态 CSS）。

## 6. 框架优先

改 UI 前必须先确认现有组件能力，并在 PR 写明用了哪个 shadcn/Radix/AI Elements 组合。禁止用每帧脚本覆盖框架已经负责的行为。

| 要做的事 | 先用 | 不要 |
| --- | --- | --- |
| tabs | shadcn `Tabs` / Radix Tabs | 自写 roving focus / 键盘选择 |
| 菜单、popover | shadcn `DropdownMenu` / `Popover` / Radix | 自写 overlay、焦点回收、点击外部关闭 |
| 对话框、确认 | shadcn `Dialog` / `AlertDialog` | 自写遮罩与焦点管理 |
| 列表 | shadcn 列表模式 + 虚拟滚动（按需） | 手写滚动容器与行复用 |
| 主题与控件状态 | Tailwind token、shadcn CSS 变量 | 每个控件一套临时颜色/尺寸 |

只有现有组件没有对应能力才写最小实现，并在 PR 记录缺口和替代方案。使用组件后在 effect 里每帧覆盖它的状态，也算违反本条。

## 7. 验证

- `just check`：文档/布局/契约（check-contracts）/组件 lock/Go 测试/desktop typecheck+vitest 全部接入。
- T5 验收：`just dev-desktop` 走查、`just smoke-desktop`（隐藏窗口：`--hidden` / `ODELA_SMOKE_HIDDEN=1`、`show:false`、子进程 `windowsHide:true`，不弹可见窗口）生成截图。
- 关键交互（发送、新建/删除 Bot、QuestionCard 回答、重连恢复）要按需求文档的 M1 验收标准走查。
