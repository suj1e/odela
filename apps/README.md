# 应用

| 目录 | 是什么 | 技术栈 | 状态 |
| --- | --- | --- | --- |
| `desktop` | 桌面客户端 | Electron 45 + React 19 + TypeScript | M1 开发中 |
| `cli` | `odela` CLI | Go；连 desktop 的本地控制 socket | M1 开发中 |
| `mobile` | 手机端 | React Native + Expo + TypeScript | M2 MVP 实现中 |
| `relay` | 手机端跨网络中继 | Go | M2 MVP 实现中 |
| `core` | 网关、会话宿主与 harness 适配 | Go（headless daemon） | M1 已实现 |

每个应用是独立构建单元：`desktop` 是 Electron + pnpm 工程，`core` / `cli` 各自有 Go module。共享协议写在 `contracts/`，生成到各应用；不要在应用之间用相对路径互相引用源码。
