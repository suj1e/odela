# odela

围绕 MyGo 构建的跨端产品。桌面端就是 MyGo 应用（Go 1.27+）；`apps/` 另有 mobile、relay、core。

MyGo 文档：https://mygo.run/zh/docs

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
| M1 执行顺序 / 子代理拆分 | `docs/milestones/m1.md` |
| 改 CLI / 自动化面 | `docs/subsystems/desktop.md`、`docs/decisions/0005-cli-control-plane.md` |
| 查 MyGo 能力与平台约束 | `docs/subsystems/desktop.md`、https://mygo.run/zh/docs |
| 写代码、审代码 | `docs/coding-standard.md`、`REVIEW.md` |
| 提 PR、判断能否合 | `CONTRIBUTING.md`、`REVIEW.md` |
| 本地开发、构建、测试 | `DEVELOPMENT.md` |
| 跑命令 / 加 recipe | `justfile`、`DEVELOPMENT.md`、`docs/milestones/m1.md` |
| 改网站 / 下载页 | `suj1e/odela-website`（独立仓库） |
| 改协议、事件、错误码 | `contracts/README.md` |
| 发布、回滚、事故处置 | `docs/runbooks/`、`docs/release.md` |
| 决定下一件做什么 | `docs/roadmap.md`、`docs/status.md` |
| 避免重犯旧错 | `LESSONS.md` |

## 目录地图

- `apps`：desktop / mobile / relay / core
- `contracts/`：OpenAPI + JSON Schema + examples；只给 apps 用
- `docs/`：需求、架构、子系统、决策、手册；入口 `docs/README.md`
- 网站：独立仓库 `suj1e/odela-website`，不在本仓库
- `scripts/`：check-docs / check-layout / check-go / contracts
- `justfile`：唯一命令入口；`just check` 是门禁，`just --list` 看全部
- `LESSONS.md` / `REVIEW.md` / `CONTRIBUTING.md` / `DEVELOPMENT.md`：事故、评审、PR、本地开发
- `AGENTS.md` / `README.md` / `LICENSE`：入口路由、用户说明、Apache-2.0
- `.github/`：CI、PR/issue 模板

## 红线

- 禁止乱猜：行为、协议、UI、平台问题先查官方文档、源码、日志、进程与最小复现；不得靠猜参数或反复试错代替根因分析。修复结论必须附证据（文档/日志/进程/测试/截图）；事故、返工或用户纠正后必须补 `LESSONS.md`，无记录不算完成。
- 官方方案优先：框架、运行时或依赖已有官方能力（插件、API、生成器、客户端、标准库）时先直接用；禁止手搓重复实现。确需自研时，先在 `docs/decisions/` 记录原因、成本和替代方案。
- UX/UI 是功能门禁：任何功能都必须先定义用户路径、状态、错误和恢复；用户界面不暴露 key、签名机制或内部实现，默认行为尽量自动化。
- 不直接推 `main`；PR 必须过 CI。
- 改接口、事件、错误码，必须同 PR 改 `contracts/` 与对应 `docs/subsystems/` 页。
- 不手搓：框架和工具已有的基础能力（MyGo API / 插件、官方客户端、生成器、标准库）不造轮子；业务逻辑该写就写。
- 一个文件一个职责；不建 `utils` / `common` / `helpers` 垃圾场，不把 transport、协议、领域、UI 混在一起。
- 新增依赖必须说明为什么标准库或现有依赖不够。
- 发布、删除数据、改权限、动密钥：先问人。
- 不把密钥、令牌、用户数据写进仓库或日志。
- 范围外的问题另开 issue，不顺手改。

## 验证

- 唯一入口：`just check`；没跑的检查写成「未跑」，不能省略。
- 本机工具链、LSP、daemon 清理见 `DEVELOPMENT.md`；二进制只走 mise，`mygo` 用 `go tool mygo`。
