# 文档

一个关注点一个源；其他文档只链接，不复制。

| 问题 | 唯一来源 |
| --- | --- |
| 产品边界、核心需求、应用职责 | `scope.md` |
| 里程碑、版本发布、阶段性结果 | `roadmap.md` |
| M1 范围、验收、执行波次、justfile | `milestones/m1.md` |
| M2 手机远程 MVP 边界与缺口 | `milestones/m2.md` |
| 当前做到哪 | `status.md` |
| 架构、模块边界、数据流 | `tech-design.md` |
| 应用契约 | `subsystems/` |
| mobile UI / 数据 / 存储 / 实时 | `subsystems/mobile.md` |
| mobile 全量重构执行 | `plans/mobile-rewrite.md` |
| 重构新产品需求（odela） | `plans/refactor-product-requirements.md` |
| odela core + desktop 技术设计 | `plans/odela-tech-design.md` |
| odela M1 实施计划 | `plans/odela-m1-implementation-plan.md` |
| harness 接入设计与 RPC 分批（原 Pi-native ADE） | `plans/pi-native-ade.md` |
| 桌面 UI/UX 标准 | `design/ui-ux-standard.md` |
| 桌面平台行为、窗口、菜单、选择、外链与系统集成 | `design/desktop-standard.md` |
| 插件协议、Tab contribution、安装 | `plugins.md` |
| 富输出与图片渲染 | `design/rich-output.md` |
| 组件来源、冻结与 hash 规则 | `design/component-policy.md` |
| harness 工具适配清单 | `subsystems/tools.md` |
| Pi RPC 覆盖 | `subsystems/pi-rpc.md` |
| Pi extension UI 清单 | `plans/pi-extension-ui-checklist.md` |
| Pi RPC UI 用户测试 | `plans/pi-rpc-ui-test.md` |
| Pi-native ADE 决策（定位被 0024 取代） | `decisions/0017-pi-native-ade.md` |
| harness 边界与 Pi 首个接入 | `decisions/0024-harness-adapter-first.md` |
| 方向性决策 | `decisions/` |
| 跨端协议 | `../contracts/README.md` |
| 编码规范与文件边界 | `coding-standard.md` |
| 发布记录与规则 | `release.md` |
| 发布、回滚、事故步骤 | `runbooks/` |
| 限时验证 | `spikes/` |
| 命令入口 | `../justfile` |
| 事故账本与评审 | `../LESSONS.md`、`../REVIEW.md` |

## 规则

- 一个事实只写一处；其他文档用链接。
- 范围变化先改 `scope.md`；里程碑变化改 `roadmap.md`；M1 执行变化改 `milestones/m1.md`。
- 新增文档先登记到本表，再被其他文档引用。
- 文档里的旧结论被新决定取代时，改源文件；不要在两处各留一半。
