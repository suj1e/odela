# 路线

按里程碑推进；M1 执行步骤与验收见 [`plans/odela-m1-implementation-plan.md`](plans/odela-m1-implementation-plan.md)。
完整新产品范围（R2 体验补齐 + R2-U 自动更新 + R3 验收固化）的契约差异、任务拆解与验收见 [`plans/odela-full-product-plan.md`](plans/odela-full-product-plan.md)，RPC/字段/事件级契约差异见 [`plans/odela-m2-contract-delta.md`](plans/odela-m2-contract-delta.md)（architect 定稿）；odela-relay + iOS 移出本轮，保持后续未排期。

## 总览

| 里程碑 | 主题 | 状态 |
| --- | --- | --- |
| M1 | 桌面核心：常驻 Bot + daemon + CLI/MCP + Electron 桌面 | 已完成（T0–T6 自动验收通过：`just e2e-m1` PASS；0.1.74 发布暂停（tag 冻结在旧 main、未发布），下一次发布按流程升 v0.1.75 含 updater feed） |
| M2 | 体验补齐：未读/通知、托盘/快捷键、附件、头像+编辑、搜索、重试细节（R2） | 实现完成，待发布（core #251、CLI #253、desktop #255、e2e #256、小修 #257/#258 已合并；R3 自动验收通过） |
| 自动更新 | electron-updater + `suj1e/odela-releases` feed + 发布资产/流程改造（R2-U） | 实现完成，待发布（release feed/发布脚本 #252、desktop updater UI #255、e2e #256 已合并；版本从 v0.1.75 起；剩余手测：真实 updater 下载安装/升级/三平台 CI 打包） |
| R3 | 验收固化（真实 `hc`+pi/隐藏 smoke 入 just；真实模型与平台手测） | 自动验收通过：`just e2e-m1`/`just e2e-r2`/`just e2e-r2-desktop`、`just smoke-desktop` PASS；剩余手测项待补（真实模型调用 MCP/skill、真实平台通知/托盘/快捷键、真实 updater 安装/升级/打包） |
| 后续 | odela-relay + iOS 原生 App | 未开始（已移出本轮，后续未排期；ADR-0027 暂缓） |

## M1 桌面核心

- odela 独立 daemon（`apps/core`，二进制 `odelad`）、`odela` Bot 拉起、JSONL 存储。
- CLI + MCP/skill 最小工具集（`apps/cli`）。
- 桌面端 Electron + React（`apps/desktop`）：Bot 列表、对话流、发送、新建/删除、QuestionCard；三平台打包配置/版本 0.1.74 已就绪但**发布暂停**（tag 已冻结在旧 main，未发布；待本轮 R2 体验补齐 + R2-U 自动更新 + R3 验收固化完成后再发布）；0.1.74 为历史冻结版本（不含 updater），应用内自动更新按 ADR-0026 自 **v0.1.75** 起启用。
- 验收标准见需求文档 [`plans/refactor-product-requirements.md`](plans/refactor-product-requirements.md)「验收标准（M1）」。

## M2 体验补齐 + 自动更新（R2/R2-U）

- 未读/已读 + 系统通知；托盘/关窗默认最小化到托盘/全局快捷键/单实例；附件实装（≤20MB/文件、≤10/消息）；头像选择（8 色 + 5 blob 图案）+ Bot 编辑（改名仅显示名）；全局搜索（Bot + 消息）；错误重试细节。
- 自动更新（ADR-0026）：electron-updater 对接 `suj1e/odela-releases`（github feed；`latest*.yml`/blockmap/mac zip；Windows/Linux `disableDifferentialDownload=true`；macOS ad-hoc 下 `manual-required` 前往下载页）、Settings 更新分区（自动检查/静默下载/重启安装/前往下载页）、发布脚本与 release 流程已同步调整；版本从 **v0.1.75** 起（`v0.1.74` tag 冻结未发布）。
- 详情、契约差异、任务拆解与验收见 [`plans/odela-full-product-plan.md`](plans/odela-full-product-plan.md)。

## 后续（未排期）：odela-relay + iOS

- odela-relay（手机端跨网络接入）与 iOS 原生 App（列表、对话、回复）本轮不做，`apps/relay`、`apps/mobile` 保持 README 占位。
- 后续启动时另写 ADR 与契约（见 [`decisions/0027-relay-ios.md`](decisions/0027-relay-ios.md)，当前暂缓）。

## 规则

- 本轮集中推进 R2 + R2-U + R3（并行波次见 `plans/odela-full-product-plan.md`）；relay/iOS 后续未排期，启动前另写 ADR 与计划。
- 范围变化先改 `scope.md`，再改本页，最后动代码。
