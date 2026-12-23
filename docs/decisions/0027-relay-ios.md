# 0027 odela-relay 与 iOS 原生 App（暂缓，不在本轮）

- 日期：2026-12-23
- 状态：**暂缓（未开始，不在本轮）**；仅保留决策记录，无实现方案
- 关联：[`plans/odela-full-product-plan.md`](../plans/odela-full-product-plan.md) §10

## 背景

需求中的「手机端跨网络连接本地 odela daemon」曾列入后续里程碑。用户最新决定：**relay 和 iOS App 本轮先不做**；当前完整产品范围 = R2 体验补齐 + R2-U 自动更新 + R3 验收固化。

## 结论

- 本轮**不做** odela-relay 与 iOS App：`apps/relay`、`apps/mobile` 继续保持 README 占位，不建工程、不写 Swift/relay Go 代码、不新增 `contracts/relay/`、不新增 `remote.*` RPC 或 `remote.json`、不做实现方案。
- 后续启动时再单独写 ADR 与契约（届时评估：配对/设备 token/盲中继/离线队列、远程白名单、公网部署域名/TLS、Apple 开发者账号/TestFlight/APNs 等前置条件）。
- 本文件不构成实现依据。

## 复审条件

用户或产品决定启动手机端里程碑，且具备可部署 relay 的基础设施与 iOS 构建/分发条件时，另写新 ADR 取代本记录。
