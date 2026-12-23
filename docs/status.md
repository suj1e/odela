# 状态

当前阶段：新 odela 重构，分支 `refactor/bot`；T0 清理与门禁已完成，T1+ 尚未开始。里程碑见 [`roadmap.md`](roadmap.md)，M1 步骤见 [`plans/odela-m1-implementation-plan.md`](plans/odela-m1-implementation-plan.md)。

| 项 | 状态 |
| --- | --- |
| T0 清理与门禁 | 完成：旧实现/旧文档/旧脚本已删除，根文档与新结构文档已重写，`just check` 在空结构下可跑通 |
| apps/core | 占位 README；T1 重建 Go module（`odelad`） |
| apps/cli | 占位 README；T1 重建 Go module（`odela` + `odela mcp`） |
| apps/desktop | 占位 README；T5 重建 Electron + React + Tailwind + shadcn/ui |
| apps/mobile、apps/relay | 占位 README；后续里程碑 |
| contracts | 占位 README；T1 重建初版契约 |
| desktop 原型 | `prototype/odela-desktop/` 保留作 M1 视觉/交互基准，不进产品包 |
| 文档与规则 | 已重写为新 odela 事实；旧实现与旧决策历史见 git |
| 门禁 | `just check` = check-docs + check-layout + check-go（Go module 未初始化时跳过） |

## 事实来源

- 分支与提交：`git`
- 命令入口：`justfile`
- 设计：[`plans/odela-tech-design.md`](plans/odela-tech-design.md)、[`plans/refactor-product-requirements.md`](plans/refactor-product-requirements.md)

本页只在阶段或产品能力变化时更新。
