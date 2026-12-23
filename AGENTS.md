# odela

个人电脑上的常驻 Bot 产品：Go daemon（`apps/core`，`odelad`）+ Go CLI/MCP（`apps/cli`，`odela`）+ Electron 桌面（`apps/desktop`）；mobile / relay 后续未排期（只留 README 占位，不建工程）。范围见 `docs/scope.md`，架构见 `docs/tech-design.md`。

## 路由：动手前先读

| 要做的事 | 读 |
| --- | --- |
| 确认产品范围、核心场景、不做什么 | `docs/scope.md`、`docs/plans/refactor-product-requirements.md` |
| 看里程碑与当前进度 | `docs/roadmap.md`、`docs/status.md` |
| M1/后续步骤、工程约束 | `docs/plans/odela-m1-implementation-plan.md` |
| 找文档 | `docs/README.md` |
| 看架构、模块边界、数据流 | `docs/tech-design.md`、`docs/plans/odela-tech-design.md` |
| 改某个应用 | `docs/tech-design.md`、`apps/<app>/README.md` |
| 改桌面 UI / UX / 组件 | `docs/design/component-policy.md`、`docs/design/ui-ux-standard.md`、`docs/decisions/0025-desktop-ui-stack.md`；先读 `.agents/skills/shadcn/SKILL.md` |
| 写代码、审代码 | `docs/coding-standard.md`、`REVIEW.md` |
| 提 PR、判断能否合 | `CONTRIBUTING.md`、`REVIEW.md` |
| 本地开发、跑命令、验收 | `DEVELOPMENT.md`、`docs/runbooks/local-acceptance.md`、`justfile` |
| 改协议、事件、存储格式 | `contracts/README.md`（`openrpc.json` + `schemas/`） |
| 发布、回滚、事故处置 | `docs/release.md`、`docs/runbooks/` |
| 避免重犯旧错 | `LESSONS.md` |

## 目录地图

- `apps/core`：Go module；`cmd/odelad` + `internal/*`（Bot 注册表、JSONL 存储、`hc connect` 官方 API 集成、socket 服务端与事件流）
- `apps/cli`：Go module；`cmd/odela`（CLI 子命令 + `odela mcp`）；skill 在 `apps/cli/skill/odela/`
- `apps/desktop`：Electron + React/TS；`src/{main,preload,renderer,shared}`，renderer 不碰 Node 与 Electron API
- `apps/mobile`、`apps/relay`：仅占位 README（后续未排期：Swift / odela-relay）
- `contracts/`：`openrpc.json`（OpenRPC 1.3.2）、`schemas/`（JSON Schema 2020-12）、`meta/`（官方 meta 存档）、`examples/` 与人类可读 md
- `docs/`：需求、架构、设计、决策、计划、发布与手册；入口 `docs/README.md`
- `scripts/`：check-docs / check-layout / check-contracts / check-components / check-go / package / release-check 等
- `justfile`：唯一命令入口；`just check` 是门禁，`just --list` 看全部

## 红线

- 禁止乱猜：行为、协议、UI、平台问题先查官方文档、源码、日志、进程与最小复现；修复结论必须附证据；事故、返工或用户纠正后必须补 `LESSONS.md`。
- **薄封装**：odela 只负责拉起 Bot、经 `hc` 官方 API 送消息、记录与展示；不实现 agent 循环、模型推理、工具运行时，不做 harness adapter 层，不复制或模拟 harness 状态机。
- **不解析终端输出**：不读终端屏幕、不解析 herdr-core/agent 输出；不存第二份 agent 会话。Bot 反馈与提问只来自 odela MCP/skill。
- **herdr-core 集成**：只通过官方 `hc` API（`hc connect` JSON-RPC：`terminal.run/send/get/list/kill/rm` + `events.subscribe`）；不解析 CLI 文本输出、不直连内部 socket/DB、不用 PowerShell/env 包装起 agent；不绑定具体 agent，默认 agent 为 pi。
- **默认 Bot**：id 与名字均为 `odela`，目录 `~/odela-workspace/odela`；不保留旧默认命名兼容。
- **desktop 与 mobile 不得互相 import 或共享 UI 实现**：只可依赖 `contracts/` 与平台无关的纯数据约定；各自独立构建。
- 官方方案优先：Electron / React / Node 或 Go 标准库已有能力先用；desktop UI 用 shadcn/ui + Radix + AI Elements 模式，不手搓 primitive。改桌面 UI/UX 前先读 `.agents/skills/shadcn/SKILL.md`；确需自研先写 ADR。
- 桌面 UI 栈固定（ADR-0025）：Electron + React + TS + Tailwind 4 + shadcn/ui（Radix）+ AI Elements + Lucide；不采用 CopilotKit/AG-UI，不引第二套组件/图标库。
- **不写一次性手写 CSS**：颜色/间距/圆角走 Tailwind token 与主题变量，界面由 `apps/desktop` 维护；受保护组件受 `components.lock.json` 校验（`just check-components`），不得手改。
- UX/UI 是功能门禁：任何功能先定义用户路径、状态、错误和恢复；界面不暴露 key、签名机制或内部实现；只显示真实状态，不伪造 badge/数据/演示逻辑。
- **禁止 focus ring 双层壳**：焦点只改控件自身的 1px 边框、下划线或淡背景，不得在控件外再套 focus ring、3px ring、双层轮廓或「壳子」。
- 程序状态遵循 OSC 7501：`idle`、`working`、`done`、`blocked`、`error`（来自官方 `events.subscribe` 的 `Terminal.status.state`，或无状态为 `null`）；禁止自造并行状态或靠输出/静默时间猜状态。
- 不直接推 `main`；PR 必须过 CI。
- 改接口、事件、存储格式，必须同 PR 改 `contracts/`（`openrpc.json` + `schemas/` + 文档）与相关文档。
- 新增依赖必须说明为什么标准库或现有依赖不够。
- 一个文件一个职责；不建 `utils` / `common` / `helpers` 垃圾场。
- 发布、删除数据、改权限、动密钥：先问人。
- 不把密钥、令牌、用户数据写进仓库或日志。
- 范围外的问题另开 issue，不顺手改。
- 不保留旧 odela 运行时、旧配置或兼容 shim。

## 视觉效果与 PixiJS

- DOM / CSS / Tailwind / WAAPI 优先；M1 不引入 PixiJS。
- 确需粒子/冲击波等 CSS 难稳定 60fps 的装饰效果时再考虑 PixiJS，并按需加载；canvas 只做效果层（`aria-hidden`、`pointer-events: none`），文字/按钮/焦点仍由 DOM 提供，失败回退静态 CSS。
- 尊重 `prefers-reduced-motion`。

## 验证

- 唯一入口：`just check`（check-docs / check-layout / check-contracts / check-components / check-go / check-desktop）；没跑的检查写成「未跑」，不能省略。
- 本地工具链：mise 管 Go 1.27.4 与 Node 22.12+；desktop 用 pnpm 11。Electron 45 自带 Node 24，仅作运行时。
- 真实 `hc`+pi 验收：`just e2e-m1` / `just e2e-r2` / `just e2e-r2-desktop`（隔离临时目录）；桌面隐藏窗口 smoke：`just smoke-desktop`（`--hidden` / `ODELA_SMOKE_HIDDEN=1`，不弹可见窗口）。两者不进 `just check`。
- 打包/发布按 `docs/release.md`：`just package -- --platform <p>`、`just release-check -- --platform <p>`；应用内自动更新按 ADR-0026 启用 electron-updater（github feed `suj1e/odela-releases`、`latest*.yml`/blockmap/zip；Windows/Linux `disableDifferentialDownload=true`；macOS ad-hoc `manual-required` 前往下载页）。
