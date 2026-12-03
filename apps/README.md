# 应用

| 目录 | 是什么 | 技术栈 | 状态 |
| --- | --- | --- | --- |
| `desktop` | 桌面客户端 | Electron 45 + React 19 + TypeScript + Tailwind CSS 4 + shadcn/ui (radix-vega) | M1 已发布 |
| `cli` | `odela` CLI | Go；连 desktop 的本地控制 socket | M1 已发布 |
| `mobile` | 手机端 | React Native + Expo + TypeScript | M2 MVP 已并入 main |
| `relay` | 手机端跨网络中继 | Go | M2 MVP 已并入 main |
| `core` | 网关、会话宿主与 harness 适配 | Go（headless daemon） | M1 已实现 |

每个应用是独立构建单元：`desktop` 是 Electron + pnpm 工程，`core` / `cli` / `relay` 各自有 Go module，`mobile` 是 Expo 工程。共享协议写在 `contracts/`，生成到各应用；不要在应用之间用相对路径互相引用源码。

各应用状态与缺口：桌面见 [`../docs/subsystems/desktop.md`](../docs/subsystems/desktop.md)，core 见 [`../docs/subsystems/core.md`](../docs/subsystems/core.md)；mobile / relay 的 M2 MVP 边界见 [`../docs/milestones/m2.md`](../docs/milestones/m2.md)。
