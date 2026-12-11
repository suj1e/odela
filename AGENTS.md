# odela

跨端 agent 工作台：Electron 桌面端 + Go `core` 守护进程 + Go CLI；mobile / relay 在 M2。范围见 `docs/scope.md`，架构见 `docs/tech-design.md`。

## 路由：动手前先读

| 要做的事 | 读 |
| --- | --- |
| 确认产品范围、核心需求、明确不做什么 | `docs/scope.md` |
| 看里程碑与发布 | `docs/roadmap.md` |
| M1 范围、验收、执行 | `docs/milestones/m1.md` |
| 找文档 | `docs/README.md` |
| 看架构、模块边界、数据流 | `docs/tech-design.md` |
| 改某个应用 | `docs/subsystems/`、`apps/<app>/README.md` |
| 加 / 改 harness 适配器 | `docs/subsystems/core.md` |
| 改 CLI / 自动化面 | `docs/subsystems/desktop.md`、`docs/decisions/0005-cli-control-plane.md` |
| 改桌面 UI / UX / 浏览器 / 终端 | `docs/design/component-policy.md`、`docs/design/ui-ux-standard.md`、`docs/subsystems/desktop.md`；先读 `.agents/skills/shadcn/SKILL.md`（`skill://shadcn`）|
| 改 mobile UI / 数据 / 存储 / 实时 | `docs/subsystems/mobile.md`、`apps/mobile/README.md`、`docs/decisions/0015-mobile-ui-stack.md` |
| 改窗口 / 菜单 / 右键 / 选择 / 外链 / 系统集成 | `docs/design/desktop-standard.md`、`docs/subsystems/desktop.md` |
| 改视觉效果 / 动画 / 宠物 | 本文件「视觉效果与 PixiJS」、`docs/design/ui-ux-standard.md` |
| 写代码、审代码 | `docs/coding-standard.md`、`REVIEW.md` |
| 提 PR、判断能否合 | `CONTRIBUTING.md`、`REVIEW.md` |
| 本地开发、构建、测试 | `DEVELOPMENT.md` |
| 跑命令 / 加 recipe | `justfile`、`DEVELOPMENT.md` |
| 改网站 / 下载页 | `suj1e/odela-website`（独立仓库） |
| 改协议、事件、错误码 | `contracts/README.md` |
| 发布、回滚、事故处置 | `docs/runbooks/`、`docs/release.md` |
| 决定下一件做什么 | `docs/roadmap.md`、`docs/status.md` |
| 避免重犯旧错 | `LESSONS.md` |

## 目录地图

- `apps`：desktop（Electron + React/TS）/ cli（Go）/ core（Go）/ mobile / relay
- `apps/desktop/src`：`main` / `preload` / `renderer` / `utility` / `shared`；renderer 不碰 Node 与 Electron API
- `contracts/`：OpenAPI + JSON Schema + examples；TS 类型生成到 `apps/desktop/src/shared/protocol`，Go 类型生成到各 Go module 的 `internal/protocol`
- `docs/`：需求、架构、子系统、决策、手册；入口 `docs/README.md`
- 网站：独立仓库 `suj1e/odela-website`，不在本仓库
- `scripts/`：check-docs / check-layout / check-go / contracts
- `justfile`：唯一命令入口；`just check` 是门禁，`just --list` 看全部

## 红线

- 禁止乱猜：行为、协议、UI、平台问题先查官方文档、源码、日志、进程与最小复现；不得靠猜参数或反复试错代替根因分析。修复结论必须附证据；事故、返工或用户纠正后必须补 `LESSONS.md`。
- **desktop 与 mobile 代码不得互相 import 或共享 UI 实现**：两端可以依赖 `contracts/`、生成的协议类型和平台无关的纯数据约定，但不能跨应用引用组件、hooks、样式、状态或工具函数。它们必须能各自独立移仓库、独立构建；需要共享的只有协议，不是代码。
- 官方方案优先：Electron / React / Node 或 Go 标准库已有能力先用；desktop UI 用 shadcn/ui + Radix + AI Elements 模式；mobile UI 用 gluestack-ui v5 + UniWind + gluestack ChatAI，不手搓 primitive。改桌面 UI/UX 时先加载 `shadcn` skill（`.agents/skills/shadcn/`），按它的 registry / component / 设计指引选择现有组件，再写业务 composition；确需自研时先在 `docs/decisions/` 记录原因。
- **mobile UI 栈固定**：gluestack-ui v5 + UniWind；聊天用 gluestack ChatAI，Markdown 用其内置实现。不得引入 HeroUI、NativeWind、`@expo/ui`、Unistyles 或第二套组件/样式系统；换栈先写 ADR。旧 Unistyles UI 不保留、不做兼容 shim。
- browser pane 是唯一远程内容面：`WebContentsView` 按 untrusted 处理，独立会话分区，不暴露 preload 能力；DOM 无法覆盖原生视图，全局弹层必须隐藏或挂起它。
- UX/UI 是功能门禁：任何功能先定义用户路径、状态、错误和恢复；界面不暴露 key、签名机制或内部实现。
- **禁止 focus ring 双层壳**：焦点只改控件自身的 1px 边框、下划线或淡背景，不得在控件外再套 `focus ring`、3px ring、双层轮廓或“壳子”。shadcn primitive 的默认 ring 由宿主样式中和；新增 InputGroup、搜索框、Popover 时必须检查 `focus-visible` 不会产生第二层轮廓。
- 不直接推 `main`；PR 必须过 CI。
- 改接口、事件、错误码，必须同 PR 改 `contracts/` 与对应 `docs/subsystems/` 页。
- 新增依赖必须说明为什么标准库或现有依赖不够。
- 一个文件一个职责；不建 `utils` / `common` / `helpers` 垃圾场。
- 程序状态必须遵循 OSC 7501 Program Status Protocol：`idle`、`working`、`done`、`blocked`、`error`。禁止自造 `Running` / `Done` / `Idle` 等并行状态，或靠窗口标题、输出、静默时间猜状态；解析、存储、展示映射只能有一个事实源。
- 发布、删除数据、改权限、动密钥：先问人。
- 不把密钥、令牌、用户数据写进仓库或日志。
- 范围外的问题另开 issue，不顺手改。
- **薄封装**：odela 是 GUI 壳子，不是 harness 的重实现；审批、压缩、模型/工具策略由 harness 拥有，odela 只做启动、桥接、展示和官方 API 暴露的显式控制。所有 agent、所有模块都不得复制或模拟 harness 状态机，也不传覆盖 harness 默认策略的参数（产品明确要求时须先记录到 docs）。core 可以持有尚未交给 harness 的 follow-up 队列以支持 GUI 单条编辑（见 ADR-0023），当前 turn 仍由 harness 执行。
- 新增 harness 能力先查官方 API；UI 只显示真实状态，不伪造 badge/策略/状态；host 侧适配只做最小协议翻译。
- **harness 拥有会话身份与存储**：native 会话的文件名、目录、布局、fork/resume 语义由 harness 决定。odela 新会话不预分配路径、不自行命名、不传 `--session-dir` 或其他启动参数覆盖 harness 默认；只保存 harness 上报的 native 路径用于恢复和展示。要改存储或命名，先查官方 API 并写 ADR。

## 视觉效果与 PixiJS

- DOM / CSS / Tailwind / WAAPI 优先；简单 hover、布局和状态过渡不要引入 canvas。
- 粒子、体积光、折射、冲击波、拖尾、宠物与精灵动画等 CSS 难以稳定 60fps 的装饰效果，可以考虑 PixiJS（MIT）；引入时说明 CSS 为什么不够。
- Pixi 只做效果层：canvas 必须 `aria-hidden`、`pointer-events: none`；文字、按钮、焦点、键盘、滚动和可访问性仍由 DOM 提供；不得用 canvas 重做 primitive 或布局。
- 按需加载 `pixi.js`；一个窗口共享 effects renderer/ticker，不为每个组件各建 WebGL context；关闭或隐藏时停 ticker，销毁纹理与监听。
- 预算：DPR 上限 2，粒子上限按场景定（模型选择器 ≤120），避免全屏滤镜；WebGL/WebGPU 初始化失败或 context lost 时回退静态 CSS，不阻塞功能。
- `prefers-reduced-motion` 停装饰动画；宠物默认可关，窗口隐藏或长时间 idle 时休眠；效果层不改状态与语义，失败不影响功能。

## 验证

- 唯一入口：`just check`；没跑的检查写成「未跑」，不能省略。
- 本地工具链：mise 管 Go 1.27.4 与 Node 22.12+；desktop 用 pnpm 11。Electron 45 自带 Node 24，仅作运行时。
- 桌面端：`pnpm --dir apps/desktop typecheck`、`pnpm --dir apps/desktop test`。
- mobile：`pnpm --dir apps/mobile typecheck`；原生构建与真机流程按 `docs/subsystems/mobile.md` 验收。
