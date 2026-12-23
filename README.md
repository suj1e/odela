# odela

**个人电脑上的常驻 Bot。**

每个 Bot 是一个由 herdr-core（`hc`）拉起的常驻 agent（默认 pi），有自己的名字、头像和目录；用户通过桌面、CLI、MCP 随时找它、看它干活、回它的话。

> 当前分支正在执行新 odela 重构（`docs/plans/odela-m1-implementation-plan.md`）。旧实现已在 T0 删除，需要时查 `main` 分支与 git 历史。

## 核心概念

- **Bot**：名字 + 头像/颜色 + 目录 `~/odela-workspace/<bot>` + 一个常驻 `hc` 终端（默认 agent 为 pi）。
- **leader**：`hc` 启动的常驻 agent 会话，Bot 的大脑，唯一直接处理用户消息的。
- **bot-sender**：leader 派出去的 `hc` 子终端，通过 odela 的 skill/MCP 把反馈和问题发给用户。
- **odela**：本地 daemon（`apps/core`，二进制 `odelad`），管理 Bot 生命周期、收发与记录消息，向客户端提供同一套能力。
- **入口**：桌面（Electron + React + TypeScript）、CLI、MCP + skill；CLI 与 MCP 共用 daemon 能力。

## 边界

- odela 是薄壳：不实现 agent 循环、模型推理、工具运行时，不做 harness adapter 层。
- 不解析 herdr-core 输出或终端屏幕；Bot 的回复、提问都走 odela 自己的 MCP/skill 通道。
- 不存第二份 agent 会话；消息时间线与 Bot 元数据持久化在 `~/.odela/`。
- 本地优先：桌面关闭不影响 daemon 与 Bot 继续运行。

## 文档

- 产品需求：[`docs/plans/refactor-product-requirements.md`](docs/plans/refactor-product-requirements.md)
- 技术设计：[`docs/plans/odela-tech-design.md`](docs/plans/odela-tech-design.md)
- M1 实施计划：[`docs/plans/odela-m1-implementation-plan.md`](docs/plans/odela-m1-implementation-plan.md)
- 当前范围与架构：[`docs/scope.md`](docs/scope.md)、[`docs/tech-design.md`](docs/tech-design.md)
- 文档地图：[`docs/README.md`](docs/README.md)
- 各应用说明：[`apps/README.md`](apps/README.md)

## 给开发者

- 本地开发：[`DEVELOPMENT.md`](DEVELOPMENT.md)
- 贡献与评审：[`CONTRIBUTING.md`](CONTRIBUTING.md)、[`REVIEW.md`](REVIEW.md)
- 编码与 UI 规范：[`docs/coding-standard.md`](docs/coding-standard.md)、[`docs/design/component-policy.md`](docs/design/component-policy.md)

```bash
just --list
just check
```

当前 M1 实现已落盘，`just e2e-m1` 自动验收通过（真实 `hc`+pi）；`build`、`dev-daemon`、`dev-desktop`、`test`、`smoke-desktop`、`e2e-m1` 已接入；0.1.74 发布进行中，真实模型自主调用 MCP/skill 与真实 desktop↔daemon 隐藏 smoke 待手测。

## 许可

Apache-2.0，见 [`LICENSE`](LICENSE)。
