# 0024 harness 优先，Pi 是首个接入

- 日期：2026-12-14
- 状态：已采纳；取代 0017 的「Pi-native」定位表述

## 背景

0017 把产品定位成 Pi-native ADE，`scope.md`、README 与 `tech-design.md` 随之写成「产品只接 Pi」「只为 Pi 做客户端」。实际结构相反：core 的 `HarnessAdapter`、capabilities、registry 和 workspace 模型是第一性，Pi 只是第一个接进来的 harness。把 Pi 写成产品本体，会让新增 harness 看起来是改产品方向，而不是加一个 adapter；文档、UI 文案和能力假设也会继续向 Pi 的形状收敛。

## 选项

1. 继续 Pi-native：文档简单，但把「当前只发布 Pi」误写成产品身份，第二个 harness 需要一次性重写定位与文档。
2. harness 优先，Pi 首个接入：产品身份是 harness-agnostic 的本地 agent 工作台；Pi 是第一个、当前唯一随版本发布的 adapter；新增 harness 只加 adapter、capabilities 与 conformance 测试，不改 desktop / mobile / contracts。
3. 立刻接入第二个 harness：范围提前，且没有真实需求驱动。

## 结论

选 2。

- 产品定位：harness-agnostic 的本地 agent 工作台；core 负责把 harness 事件归一成 workspace 模型。
- Pi 是第一个接入、也是当前唯一随版本发布的 harness；「当前只支持 Pi」是发布事实，不是产品身份。
- 保留 0017 的 adapter 边界结论：`HarnessAdapter`、capabilities、registry、conformance 测试，renderer 不接触 harness 原始帧。
- 文档、README、设置文案和代码注释不再把 Pi 写成产品本体；提到 Pi 时用「首个接入 / 当前支持」。
- 新增 harness 仍需按 `scope.md` 的范围变更走 ADR，只改 core adapter、capabilities 与 conformance，不改 renderer 信息架构。

## 复审条件

- 第二个 harness 进入发布计划，需要重新评估 UI 与能力模型。
- harness 之间出现 workspace 模型无法表达的差异。
- 产品决定只服务 Pi 并撤销 adapter 边界（需新 ADR）。

## 后果

- `README.md`、`docs/scope.md`、`docs/tech-design.md`、`docs/subsystems/core.md`、`apps/core/README.md` 与 `docs/README.md` 的定位表述同步改写。
- 新增 harness 的成本仍是一个 adapter + conformance；客户端不重写。
- 「当前只发布 Pi」按事实记录在 status / roadmap，不在定位文档里重复。
