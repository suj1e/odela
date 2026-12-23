# 路线

按里程碑推进；M1 执行步骤与验收见 [`plans/odela-m1-implementation-plan.md`](plans/odela-m1-implementation-plan.md)。
完整新产品（M2 体验补齐 + 自动更新 + relay/iOS）范围、契约差异、任务拆解与验收见 [`plans/odela-full-product-plan.md`](plans/odela-full-product-plan.md)。

## 总览

| 里程碑 | 主题 | 状态 |
| --- | --- | --- |
| M1 | 桌面核心：常驻 Bot + daemon + CLI/MCP + Electron 桌面 | 进行中（T0–T6 自动验收通过：`just e2e-m1` PASS；0.1.74 发布暂停（tag 冻结在旧 main，待 M2/自动更新/完整产品完成后再发布）；手测项待补） |
| M2 | 体验补齐：未读/通知、托盘/快捷键、附件、头像+编辑、搜索、重试细节（R2） | 实施准备（按 `plans/odela-full-product-plan.md` 启动；决策 0026–0028 已落） |
| 自动更新 | electron-updater + `suj1e/odela-releases` feed + 发布资产/流程改造（R2-U） | 实施准备（ADR-0026；与 R2 并行） |
| 后续 | odela-relay + iOS 原生 App（R4） | 实施准备（ADR-0027；代码/本地 e2e/CI 构建本轮做，公网部署与真机分发待用户提供服务器与 Apple 账号） |

## M1 桌面核心

- odela 独立 daemon（`apps/core`，二进制 `odelad`）、`odela` Bot 拉起、JSONL 存储。
- CLI + MCP/skill 最小工具集（`apps/cli`）。
- 桌面端 Electron + React（`apps/desktop`）：Bot 列表、对话流、发送、新建/删除、QuestionCard；三平台打包配置/版本 0.1.74 已就绪但**发布暂停**（tag 已冻结在旧 main，未发布；待 M2/自动更新/完整产品完成后再发布），无应用内自动更新。
- 验收标准见需求文档 [`plans/refactor-product-requirements.md`](plans/refactor-product-requirements.md)「验收标准（M1）」。

## M2 体验补齐 + 自动更新（R2/R2-U）

- 未读/已读 + 系统通知；托盘/关窗默认最小化到托盘/全局快捷键/单实例；附件实装（≤20MB/文件、≤10/消息）；头像选择（8 色 + 5 blob 图案）+ Bot 编辑（改名仅显示名）；全局搜索（Bot + 消息）；错误重试细节。
- 自动更新：electron-updater 对接 `suj1e/odela-releases`（latest*.yml/blockmap/mac zip）、Settings 更新分区（自动检查/静默下载/重启安装/前往下载页）、发布脚本与 release 流程同步调整。
- 详情、契约差异、任务拆解与验收见 [`plans/odela-full-product-plan.md`](plans/odela-full-product-plan.md)。

## 后续（R4：odela-relay + iOS）

- odela-relay（Go 盲中继，配对 + 设备 token + 远程白名单）与 iOS 原生 SwiftUI App（配对、Bot 列表/未读、对话/QuestionCard、附件查看、回复）。
- 代码 + 本地 e2e + macOS CI 构建本轮都做；公网部署域名/TLS 与 TestFlight/真机签名需用户提供服务器与 Apple 开发者账号。

## 规则

- 同一时间只推进一个里程碑；M2+ 只定结果，不提前拆任务。
- 范围变化先改 `scope.md`，再改本页，最后动代码。
