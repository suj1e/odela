# 状态

当前阶段：M1 已并入 `main`；**R2/R2-U 实现已完成、待发布**（计划 [`plans/odela-full-product-plan.md`](plans/odela-full-product-plan.md)，范围 = R2 体验补齐 + R2-U 应用内自动更新 + R3 验收固化；已合并 core 数据面/契约 #251、CLI #253、release updater feed/发布脚本 #252、desktop R2/updater UI #255、e2e/R3 验收 #256、desktop 小修 #257、core/hc flake 修复 #258，以及文档 #250/#254）。R3 自动验收通过：`just e2e-m1` / `just e2e-r2` / `just e2e-r2-desktop` 与隐藏 smoke PASS。odela-relay + iOS 已移出本轮，后续未排期（ADR-0027 暂缓，`apps/relay`、`apps/mobile` 保持 README 占位）。0.1.74 发布**暂停**（`v0.1.74` tag 已冻结在旧 main、未发布、不含 updater；下一次发布按流程升 **v0.1.75**，含 updater feed，按 ADR-0026 启用应用内自动更新）。剩余手测：真实模型自主调用 MCP/skill、真实平台通知/托盘/快捷键、真实 updater 下载安装/升级/三平台 CI 打包。里程碑见 [`roadmap.md`](roadmap.md)，M1 步骤与验收见 [`plans/odela-m1-implementation-plan.md`](plans/odela-m1-implementation-plan.md)。

| 项 | 状态 |
| --- | --- |
| T0 清理与门禁 | 完成：旧实现/旧文档/旧脚本已删除，根文档与新结构文档已重写；`just check` 门禁已重建 |
| apps/core | 已重建为 Go module：`cmd/odelad` daemon（Bot 注册表/JSONL 存储、`hc connect` 官方 JSON-RPC 集成、本地 socket JSON-RPC/事件流）；Go 测试纳入 `just check` 通过 |
| apps/cli | 已重建为 Go module：`cmd/odela` CLI 子命令 + `odela mcp`（官方 Go SDK v1.9.1）与 `skill/odela/SKILL.md`；在 `just check` 下通过 |
| apps/desktop | 已重建：Electron 45 + React 19 + TS + Tailwind 4 + shadcn/ui（Radix，`radix-vega`）+ AI Elements patterns（ADR-0025）；`check-components`（lock 31 文件）、typecheck、vitest 纳入 `just check` 通过；R2/R2-U 功能与 updater UI 已实现（#255/#257），隐藏窗口 smoke 与 `e2e-r2-desktop` PASS（剩余平台手测见下） |
| apps/mobile、apps/relay | 仅 README 占位；relay/iOS 移出本轮、后续未排期（ADR-0027 暂缓） |
| contracts | 已重建：`openrpc.json`（OpenRPC 1.3.2）+ `schemas/`（JSON Schema 2020-12）+ `meta/`（官方 meta 存档）+ `examples/`；`check-contracts` 已纳入 `just check` |
| 文档与规则 | 已更新为新 odela 事实（需求/技术设计/M1 计划/组件与 UI 规则/ADR-0025）；旧实现与旧决策历史见 git |
| 门禁 | `just check` = check-docs + check-layout + check-contracts + check-components + check-go + check-desktop（typecheck + vitest） |
| 真实端到端验收（R3） | 自动验收通过：`just e2e-m1`（真实 `odelad` + `hc` + pi + CLI/MCP）、`just e2e-r2`（R2 core/CLI 真实 hc+pi + 真实 desktop↔daemon）、`just e2e-r2-desktop`、隐藏 `just smoke-desktop` 均 PASS（隔离临时目录、不弹可见窗口）。剩余手测：真实模型自主调用 MCP/skill、真实平台通知/托盘/快捷键、真实 updater 下载安装/升级/三平台 CI 打包 |
| 0.1.74 打包发布 | **暂停**：`v0.1.74` tag 已冻结在旧 main、未发布（历史冻结版本，不含 updater）；下一次发布按流程升 **v0.1.75**，含 updater feed（ADR-0026：electron-updater、github feed `suj1e/odela-releases`、`latest*.yml`/blockmap/zip；Win/Linux `disableDifferentialDownload=true`；macOS ad-hoc `manual-required` 前往下载页）；见 `release.md` |
| R2 体验补齐 + R2-U 自动更新（R3 验收） | **实现已完成、待发布**：计划 [`plans/odela-full-product-plan.md`](plans/odela-full-product-plan.md)、契约差异 [`plans/odela-m2-contract-delta.md`](plans/odela-m2-contract-delta.md)；ADR-0026/0028 已采纳；已合并 #251/#253/#252/#255/#256/#257/#258（+ 文档 #250/#254）；R3 自动验收通过（`e2e-m1`/`e2e-r2`/`e2e-r2-desktop`/隐藏 smoke）；剩余手测：真实模型自主调用 MCP/skill、真实平台通知/托盘/快捷键、真实 updater 下载安装/升级/三平台 CI 打包；relay/iOS 移出本轮（ADR-0027 暂缓，§10 后续未排期） |

## 事实来源

- 分支与提交：`git`
- 命令入口：`justfile`（`just check` 为唯一门禁）
- 设计：[`plans/odela-tech-design.md`](plans/odela-tech-design.md)、[`plans/refactor-product-requirements.md`](plans/refactor-product-requirements.md)
- 发布：[`release.md`](release.md)

本页只在阶段或产品能力变化时更新。
