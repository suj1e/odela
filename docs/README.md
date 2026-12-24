# 文档

一个关注点一个源；其他文档只链接，不复制。

| 问题 | 唯一来源 |
| --- | --- |
| 产品边界、核心需求、应用职责 | `scope.md` |
| 里程碑与阶段结果 | `roadmap.md` |
| 当前做到哪 | `status.md` |
| 架构、模块边界、数据流 | `tech-design.md` |
| 新产品需求（odela） | `plans/refactor-product-requirements.md` |
| odela core + desktop 技术设计 | `plans/odela-tech-design.md` |
| odela M1 实施计划（T0–T6） | `plans/odela-m1-implementation-plan.md` |
| 完整新产品计划（R2 体验补齐 + R2-U 自动更新 + R3 验收固化；relay/iOS 后续未排期） | `plans/odela-full-product-plan.md` |
| R2 / R2-U 契约差异清单（RPC/字段/事件/错误码/schema/CLI/MCP/updater 资产，实现依据） | `plans/odela-m2-contract-delta.md` |
| odela 实现链路图（进程/消息/生命周期/hc/CLI-MCP/桌面/自动更新/herdr-app/测试发布，截至 v0.1.78） | `plans/odela-architecture-flows.md` |
| 编码规范与文件边界 | `coding-standard.md` |
| 桌面组件来源、受保护目录与 hash 规则 | `design/component-policy.md` |
| 桌面 UI/UX 门禁 | `design/ui-ux-standard.md` |
| 决策记录 | `decisions/` |
| 跨端协议与存储契约 | `../contracts/README.md` |
| 发布记录与规则 | `release.md` |
| 发布、回滚、事故步骤 | `runbooks/` |
| 命令入口 | `../justfile` |
| 事故账本与评审 | `../LESSONS.md`、`../REVIEW.md` |

旧产品文档（旧 subsystems、milestones、Pi/移动端计划与旧 ADR）已删除，历史见 git。

## 规则

- 一个事实只写一处；其他文档用链接。
- 范围变化先改 `scope.md`；里程碑变化改 `roadmap.md`；M1 执行变化改 `plans/odela-m1-implementation-plan.md`。
- 新增文档先登记到本表，再被其他文档引用。
- 完整新产品（R2 体验补齐/R2-U 自动更新/R3 验收固化）范围与任务拆解改 `plans/odela-full-product-plan.md`；产品决定记 `decisions/`（0026–0028 起）；relay/iOS 移出本轮、后续未排期（ADR-0027 暂缓）。
- 文档里的旧结论被新决定取代时，改源文件；不要在两处各留一半。
