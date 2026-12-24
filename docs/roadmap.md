# 路线

按里程碑推进；M1 执行步骤与验收见 [`plans/odela-m1-implementation-plan.md`](plans/odela-m1-implementation-plan.md)。
完整新产品范围（R2 体验补齐 + R2-U 自动更新 + R3 验收固化）的契约差异、任务拆解与验收见 [`plans/odela-full-product-plan.md`](plans/odela-full-product-plan.md)，RPC/字段/事件级契约差异见 [`plans/odela-m2-contract-delta.md`](plans/odela-m2-contract-delta.md)（architect 定稿）；odela-relay + iOS 移出本轮，保持后续未排期。

## 总览

| 里程碑 | 主题 | 状态 |
| --- | --- | --- |
| M1 | 桌面核心：常驻 Bot + daemon + CLI/MCP + Electron 桌面 | 已完成（T0–T6 自动验收通过：`just e2e-m1` PASS；v0.1.75 起发布，当前最新 v0.1.79（2026-12-24，含随包 SKILL.md、`herdr-app` 专用 `odela bots` space #269、聊天头部/关闭行为 #277/#273 与 updater feed）；v0.1.75/0.1.76/0.1.77/0.1.78 release 保留；旧 v0.1.74 tag 冻结无 release） |
| M2 | 体验补齐：未读/通知、托盘/快捷键、附件、头像+编辑、搜索、重试细节（R2） | 已发布（v0.1.75 起，当前最新 v0.1.79）：core #251、CLI #253、desktop #255、e2e #256、小修 #257/#258、随包 SKILL #263、herdr-app 集成 #266、专用 `odela bots` space #269、desktop 关闭行为/聊天头部/Drafting 清理 #273/#277/#278、skill 角色 #276 已合并；R3 自动验收通过 |
| 自动更新 | electron-updater + `suj1e/odela-releases` feed + 发布资产/流程改造（R2-U） | 已发布（v0.1.75 起，当前最新 v0.1.79；含 updater feed：latest*/blockmap/zip）；剩余手测：Windows 实机 0.1.76→0.1.77 应用内自动更新已实测成功（`updater.log` + 重启版本 0.1.77）、0.1.77→0.1.78 与 0.1.78→0.1.79 应用内自动更新待/进行中用户手测、真实 electron-updater 下载安装/升级与旧版升级、mac ad-hoc manual-required、Win SmartScreen、Linux AppImage 自更新、mac/linux 随包二进制未在本机实跑 |
| R3 | 验收固化（真实 `hc`+pi/隐藏 smoke 入 just；真实模型与平台手测） | 自动验收通过：`just e2e-m1`/`just e2e-r2`/`just e2e-r2-desktop`、`just smoke-desktop` PASS；剩余手测项待补：真实模型自主调用 MCP/skill、真实平台通知/托盘/快捷键、真实 electron-updater 下载安装升级/旧版升级、macOS ad-hoc `manual-required`/前往下载页、Windows 未签名 SmartScreen、Linux AppImage 自更新、macOS/Linux 随包二进制未在本机实跑 |
| 后续 | odela-relay + iOS 原生 App | 未开始（已移出本轮，后续未排期；ADR-0027 暂缓） |

## M1 桌面核心

- odela 独立 daemon（`apps/core`，二进制 `odelad`）、`odela` Bot 拉起、JSONL 存储。
- CLI + MCP/skill 最小工具集（`apps/cli`）。
- 桌面端 Electron + React（`apps/desktop`）：Bot 列表、对话流、发送、新建/删除、QuestionCard；**v0.1.79 已发布（2026-12-24，<https://github.com/suj1e/odela-releases/releases/tag/v0.1.79>）**，含 R2 体验补齐、R2-U updater feed、随包 `resources/skill/odela/SKILL.md`、`herdr-app` 专用 `odela bots` space（#269；#266 可选集成默认开启）、聊天头部居中/大头像/实时 Bot 状态（#277）、窗口关闭行为对齐与停用 herdr tabs 清理（#273）、移除 Drafting 输入指示（#278）、skill persistent leader/sender/explorer 角色（#276）；v0.1.75/0.1.76/0.1.77/0.1.78 release 保留；旧 `v0.1.74` tag 冻结保留、无 release（不含 updater）；v0.1.74/75/76/77/78 tag 未动。
- 验收标准见需求文档 [`plans/refactor-product-requirements.md`](plans/refactor-product-requirements.md)「验收标准（M1）」。

## M2 体验补齐 + 自动更新（R2/R2-U）

- 未读/已读 + 系统通知；托盘/关窗默认最小化到托盘/全局快捷键/单实例；附件实装（≤20MB/文件、≤10/消息）；头像选择（8 色 + 5 blob 图案）+ Bot 编辑（改名仅显示名）；全局搜索（Bot + 消息）；错误重试细节。
- 自动更新（ADR-0026）：electron-updater 对接 `suj1e/odela-releases`（github feed；`latest*.yml`/blockmap/mac zip；Windows/Linux `disableDifferentialDownload=true`；macOS ad-hoc 下 `manual-required` 前往下载页）、Settings 更新分区（自动检查/静默下载/重启安装/前往下载页）、发布脚本与 release 流程已同步调整；已随 **v0.1.75**（2026-12-23）发布，当前最新 **v0.1.79**（2026-12-24）；v0.1.75/0.1.76/0.1.77/0.1.78 release 保留；旧 `v0.1.74` tag 冻结无 release；0.1.74/0.1.73 用户需手动安装首个含 updater 版本一次。
- 详情、契约差异、任务拆解与验收见 [`plans/odela-full-product-plan.md`](plans/odela-full-product-plan.md)。

## 后续（未排期）：odela-relay + iOS

- odela-relay（手机端跨网络接入）与 iOS 原生 App（列表、对话、回复）本轮不做，`apps/relay`、`apps/mobile` 保持 README 占位。
- 后续启动时另写 ADR 与契约（见 [`decisions/0027-relay-ios.md`](decisions/0027-relay-ios.md)，当前暂缓）。

## 规则

- 本轮集中推进 R2 + R2-U + R3（并行波次见 `plans/odela-full-product-plan.md`）；relay/iOS 后续未排期，启动前另写 ADR 与计划。
- 范围变化先改 `scope.md`，再改本页，最后动代码。
