# core

网关、会话宿主与 harness 适配：持有 Pi 子进程、session 和 workspace 事件流。

- 技术栈：Go
- 契约：`docs/subsystems/core.md`（Pi-native，保留 adapter 边界）
- 接入：desktop 走本地 IPC（[ADR-0006](../../docs/decisions/0006-core-host-and-ipc.md)）；mobile 经 relay
- 状态：Pi adapter、transport、native JSONL 会话（Pi 默认会话目录）与显式对账已实现；测试使用 core 内部 test harness

协议字段只来自 `contracts/`；Pi 的原始帧不出 core。
