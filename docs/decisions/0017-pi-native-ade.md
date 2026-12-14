# 0017 Pi-native ADE

- 日期：2026-12-08
- 状态：已采纳；定位表述被 [0024](0024-harness-adapter-first.md) 取代，adapter 边界仍有效

> 定位更新：Pi 是首个接入的 harness，不是产品本体；见 0024。

## 背景

odela 的桌面体验围绕 Pi 重新设计。当前 core 仍保留 adapter 边界，但产品只服务 Pi；同时保留未来接入其他 harness 的接口，不把 Pi 的形状写进 renderer、contracts 或 core 业务层。

Pi 是 RPC-first harness：会话、模型、thinking、队列、压缩、重试、session tree、extension UI 和 shell 都由 `pi --mode rpc` 提供。odela 不需要内嵌 Pi SDK，也不包 Pi TUI。

## 选项

1. Pi-only 客户端，同时保留 adapter 边界：产品只注册 Pi；未来新增 harness 仍通过 adapter 接入。
2. Pi-only 客户端，删除 adapter 边界，直接让 UI 和 core 依赖 Pi 协议：实现更短，但未来扩展要重写客户端。
3. 多 harness 产品：继续同时维护多个协议和专属 UI，和当前产品方向冲突。

## 结论

选 1。

- 产品只注册 Pi adapter。
- 保留 `HarnessAdapter`、capabilities、registry 和 conformance 测试。
- 其他 harness 的实现、产品入口、文档和专属 UI 删除。
- 测试使用 core 内部的 test harness，不进入产品注册表。
- core 继续是 headless Go daemon，通过本地 IPC 服务 desktop；desktop 关闭窗口不结束 session。
- Pi 接入继续走 `pi --mode rpc`；不内嵌 Pi SDK，不解析或包装 Pi TUI。
- renderer 重新设计为 Pi-native ADE；界面只展示 Pi 真实能力和 extension UI。

## 复审条件

- Pi 不再提供可用的原生 RPC，且 SDK 或 ACP 能覆盖核心能力。
- 产品决定重新支持第二个 harness。
- core 需要改成 Node/Bun 进程内 SDK 才能满足关键性能目标。

## 后果

- 删除其他 harness 的 adapter、产品入口、fixture 和文档。
- contracts 仍保持 harness-neutral；Pi 专属能力通过 capabilities 和 adapter 翻译表达。
- 新增 harness 只改 core adapter、capabilities 和 conformance 测试，不改 renderer 的 Pi-first 信息架构。
