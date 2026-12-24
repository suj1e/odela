# 状态

当前阶段：M1 已并入 `main`；**R2/R2-U 已随 v0.1.75 发布（当前最新 v0.1.78，2026-12-24）**（<https://github.com/suj1e/odela-releases/releases/tag/v0.1.78>；public 非 draft，11 资产：win `exe`+blockmap+`latest.yml`、mac `dmg`+`zip`+blockmaps+`latest-mac.yml`、linux `AppImage`+`latest-linux.yml`、`SHA256SUMS`；tag `v0.1.78`=`69ae42bb` → main `7036cf8`；含 #269 `herdr-app` 专用 `odela bots` space（#266 可选集成默认开启）与随包 `resources/skill/odela/SKILL.md`）。v0.1.75/0.1.76/0.1.77 release 保留（v0.1.77 tag `1c8ffe31`→main `f9255eb`、v0.1.76 tag `e556208`→main `7e87d3a`、v0.1.75 tag `8505f1c`→main `84b2cb5`）；旧 `v0.1.74` tag 冻结保留、无 release、不含 updater（v0.1.74/75/76/77 tag 未动）；0.1.74/0.1.73 用户需手动安装首个含 updater 版本一次，之后可应用内自动更新。范围 = R2 体验补齐 + R2-U 应用内自动更新 + R3 验收固化（计划 [`plans/odela-full-product-plan.md`](plans/odela-full-product-plan.md)）；已合并 core 数据面/契约 #251、CLI #253、release updater feed/发布脚本 #252、desktop R2/updater UI #255、e2e/R3 验收 #256、desktop 小修 #257、core/hc flake 修复 #258、文档 #250/#254、随包 SKILL.md #263、`herdr-app` 集成 #266、专用 `odela bots` space #269。R3 自动验收通过：`just e2e-m1` / `just e2e-r2` / `just e2e-r2-desktop` 与隐藏 smoke PASS。odela-relay + iOS 已移出本轮，后续未排期（ADR-0027 暂缓，`apps/relay`、`apps/mobile` 保持 README 占位）。剩余手测见下表『R3 剩余手测』。里程碑见 [`roadmap.md`](roadmap.md)，M1 步骤与验收见 [`plans/odela-m1-implementation-plan.md`](plans/odela-m1-implementation-plan.md)。

| 项 | 状态 |
| --- | --- |
| T0 清理与门禁 | 完成：旧实现/旧文档/旧脚本已删除，根文档与新结构文档已重写；`just check` 门禁已重建 |
| apps/core | 已重建为 Go module：`cmd/odelad` daemon（Bot 注册表/JSONL 存储、`hc connect` 官方 JSON-RPC 集成、本地 socket JSON-RPC/事件流）；Go 测试纳入 `just check` 通过 |
| apps/cli | 已重建为 Go module：`cmd/odela` CLI 子命令 + `odela mcp`（官方 Go SDK v1.9.1）与 `skill/odela/SKILL.md`；在 `just check` 下通过 |
| apps/desktop | 已重建：Electron 45 + React 19 + TS + Tailwind 4 + shadcn/ui（Radix，`radix-vega`）+ AI Elements patterns（ADR-0025）；`check-components`（lock 31 文件）、typecheck、vitest 纳入 `just check` 通过；R2/R2-U 功能与 updater UI 已实现（#255/#257），新增可选「在 herdr-app 中显示 Bot 终端」集成（默认开启，Settings 可关闭，仅官方 `herdr-app` CLI：`ls`/`space.new`/`space.select`/`tab.select`/`tab.close`/`terminal.keep`/`terminal.park`；Bot 终端统一放入专用 space `odela bots`，旧位置迁移并恢复原显示，不可用静默降级）；隐藏窗口 smoke 与 `e2e-r2-desktop` PASS（剩余平台手测见下） |
| apps/mobile、apps/relay | 仅 README 占位；relay/iOS 移出本轮、后续未排期（ADR-0027 暂缓） |
| contracts | 已重建：`openrpc.json`（OpenRPC 1.3.2）+ `schemas/`（JSON Schema 2020-12）+ `meta/`（官方 meta 存档）+ `examples/`；`check-contracts` 已纳入 `just check` |
| 文档与规则 | 已更新为新 odela 事实（需求/技术设计/M1 计划/组件与 UI 规则/ADR-0025）；旧实现与旧决策历史见 git |
| 门禁 | `just check` = check-docs + check-layout + check-contracts + check-components + check-go + check-desktop（typecheck + vitest） |
| 真实端到端验收（R3） | 自动验收通过：`just e2e-m1`（真实 `odelad` + `hc` + pi + CLI/MCP）、`just e2e-r2`（R2 core/CLI 真实 hc+pi + 真实 desktop↔daemon）、`just e2e-r2-desktop`、隐藏 `just smoke-desktop` 均 PASS（隔离临时目录、不弹可见窗口）。剩余手测见『R3 剩余手测』行 |
| 0.1.78 打包发布 | **已发布（2026-12-24）**：<https://github.com/suj1e/odela-releases/releases/tag/v0.1.78>（public 非 draft，11 资产：win exe+blockmap+`latest.yml`、mac dmg+zip+blockmaps+`latest-mac.yml`、linux AppImage+`latest-linux.yml`、`SHA256SUMS`；tag `v0.1.78`=`69ae42bb`→main `7036cf8`）；含 #269 `herdr-app` 专用 `odela bots` space（folder `~/odela-workspace`；#266 可选集成默认开启）、随包 `resources/skill/odela/SKILL.md` 与 updater feed（ADR-0026：electron-updater、github feed `suj1e/odela-releases`；Win/Linux `disableDifferentialDownload=true`；macOS ad-hoc `manual-required` 前往下载页）。v0.1.75/0.1.76/0.1.77 release 保留；旧 `v0.1.74` tag 冻结保留、无 release（v0.1.74/75/76/77 tag 未动）；见 `release.md` |
| 0.1.77 打包发布（历史） | 已发布（2026-12-24）：<https://github.com/suj1e/odela-releases/releases/tag/v0.1.77>（11 资产；tag `v0.1.77`=`1c8ffe31`→main `f9255eb`）；含 #266 `herdr-app` 可选集成与 updater feed；Release 保留 |
| 0.1.76 打包发布（历史） | 已发布（2026-12-23）：<https://github.com/suj1e/odela-releases/releases/tag/v0.1.76>（11 资产；tag `v0.1.76`=`e556208`→main `7e87d3a`）；含随包 `resources/skill/odela/SKILL.md` 与 updater feed；Release 保留 |
| 0.1.75 打包发布（历史） | 已发布（2026-12-23）：<https://github.com/suj1e/odela-releases/releases/tag/v0.1.75>（11 资产；tag `v0.1.75`=`8505f1c`→main `84b2cb5`），含 updater feed；Release 保留 |
| R2 体验补齐 + R2-U 自动更新（R3 验收） | **已随 v0.1.75 发布，当前最新 v0.1.78（2026-12-24，含随包 SKILL.md、herdr-app 专用 `odela bots` space #269）**：计划 [`plans/odela-full-product-plan.md`](plans/odela-full-product-plan.md)、契约差异 [`plans/odela-m2-contract-delta.md`](plans/odela-m2-contract-delta.md)；ADR-0026/0028 已采纳；已合并 #251/#253/#252/#255/#256/#257/#258/#263/#266/#269（+ 文档 #250/#254）；R3 自动验收通过（`e2e-m1`/`e2e-r2`/`e2e-r2-desktop`/隐藏 smoke）；剩余手测见『R3 剩余手测』行；relay/iOS 移出本轮（ADR-0027 暂缓，§10 后续未排期） |
| R3 剩余手测 | Windows 实机 0.1.76→0.1.77 应用内自动更新已实测成功（`updater.log` 记录下载/`quitAndInstall`，重启后版本 0.1.77）；0.1.77→0.1.78 应用内自动更新与 `herdr-app` 专用 `odela bots` space 待/进行中用户手测；真实模型自主调用 MCP/skill（Windows 实机 + magpie MCP + SKILL/instructions：默认 Bot `send_to_user` 已实测、临时 Bot `ask_user` 生成 question 已验证；桌面 QuestionCard 点击回填仍待手测）；真实平台通知/托盘/快捷键；macOS ad-hoc `manual-required`/前往下载页；Windows 未签名 SmartScreen；Linux AppImage 自更新；macOS/Linux 随包二进制未在本机实跑 |

## 事实来源

- 分支与提交：`git`
- 命令入口：`justfile`（`just check` 为唯一门禁）
- 设计：[`plans/odela-tech-design.md`](plans/odela-tech-design.md)、[`plans/refactor-product-requirements.md`](plans/refactor-product-requirements.md)
- 发布：[`release.md`](release.md)

本页只在阶段或产品能力变化时更新。
