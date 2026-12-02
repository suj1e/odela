# odela

跨端 agent 工作台：Electron 桌面端为入口，Go `core` 托管多个 agent harness，`odela` CLI 通过桌面端的本地控制 socket 操作界面，手机在 M2 经 relay 接入。

## 应用

| 目录 | 是什么 | 技术栈 | 状态 |
| --- | --- | --- | --- |
| `apps/desktop` | 桌面客户端 | Electron 45 + React 19 + TypeScript + Tailwind CSS 4 + shadcn/ui (Radix) + Motion | M1 开发中 |
| `apps/cli` | `odela` CLI | Go；连 desktop 的本地控制 socket | M1 开发中 |
| `apps/mobile` | 手机端 | React Native + Expo + TypeScript | M2 MVP 实现中 |
| `apps/relay` | 手机端跨网络中继 | Go | M2 MVP 实现中 |
| `apps/core` | 网关、会话宿主与 harness 适配 | Go（headless daemon） | M1 已实现 |

## 文档

- 文档地图：`docs/README.md`
- 产品范围与核心需求：`docs/scope.md`
- 里程碑与发布：`docs/roadmap.md`
- M1 范围与执行：`docs/milestones/m1.md`
- 架构与边界：`docs/tech-design.md`
- 本地开发：`DEVELOPMENT.md`
- 参与贡献：`CONTRIBUTING.md`
- 网站：独立仓库 https://github.com/suj1e/odela-website
- 下载与发布产物：https://github.com/suj1e/odela-releases

## 状态

桌面端正在从旧实现切换到 Electron；core 核心能力已可用，CLI 接线随桌面端迁移。发布状态见 `docs/status.md`、`docs/roadmap.md`。

## 许可

Apache-2.0，见 `LICENSE`。
