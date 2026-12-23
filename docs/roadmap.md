# 路线

按里程碑推进；M1 的执行步骤与验收见 [`plans/odela-m1-implementation-plan.md`](plans/odela-m1-implementation-plan.md)。

## 总览

| 里程碑 | 主题 | 状态 |
| --- | --- | --- |
| M1 | 桌面核心：常驻 Bot + daemon + CLI/MCP + Electron 桌面 | 进行中（T0–T6 自动验收通过：`just e2e-m1` PASS；0.1.74 发布进行中；手测项待补） |
| M2 | 体验补齐：通知、未读、附件、头像选择、打包分发等 | 未开始 |
| 后续 | odela-relay + iOS 原生 App | 未开始 |

## M1 桌面核心

- odela 独立 daemon（`apps/core`，二进制 `odelad`）、`odela` Bot 拉起、JSONL 存储。
- CLI + MCP/skill 最小工具集（`apps/cli`）。
- 桌面端 Electron + React（`apps/desktop`）：Bot 列表、对话流、发送、新建/删除、QuestionCard；打包产出三平台安装包 0.1.74，无应用内自动更新。
- 验收标准见需求文档 [`plans/refactor-product-requirements.md`](plans/refactor-product-requirements.md)「验收标准（M1）」。

## M2 体验补齐

通知、未读、附件、头像选择等，按需拆分；启动时再写计划。

## 后续

- odela-relay + iOS 原生 App（列表、对话、回复）。

## 规则

- 同一时间只推进一个里程碑；M2+ 只定结果，不提前拆任务。
- 范围变化先改 `scope.md`，再改本页，最后动代码。
