# 应用

| 目录 | 是什么 | 技术栈 | 状态 |
| --- | --- | --- | --- |
| `core` | odela 本地 daemon（`cmd/odelad`） | Go | M1 + R2/R2-U 已发布（v0.1.76） |
| `cli` | `odela` CLI 与 `odela mcp`（`cmd/odela`） | Go | M1 + R2/R2-U 已发布（v0.1.76） |
| `desktop` | 桌面客户端（Bot 列表/搜索 + 对话/QuestionCard/附件/头像编辑/Settings/自动更新） | Electron + React + TypeScript + Tailwind + shadcn/ui | M1 + R2/R2-U 已发布（v0.1.76） |
| `mobile` | 手机端（原生 Swift，后续未排期） | Swift / SwiftUI | 本轮不建工程（占位） |
| `relay` | 手机端跨网络中继（odela-relay，后续未排期） | Go | 本轮不建工程（占位） |

每个应用是独立构建单元：`core`、`cli` 各自有独立 Go module，不跨 app 引用 Go 源码；`desktop` 是 Electron + pnpm 工程；`mobile`、`relay` 本轮只保留目录与 README 占位。共享的只有 `contracts/` 里的协议与存储契约，不是代码。

各应用说明见各自 `README.md`；整体架构见 [`../docs/tech-design.md`](../docs/tech-design.md)。
