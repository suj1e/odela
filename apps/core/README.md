# core

网关、会话宿主与 harness 适配：持有 OMP / Pi 子进程、session 和 workspace 事件流。

- 技术栈：Go
- 契约：`docs/subsystems/core.md`（多 harness adapter 方案）
- 接入：desktop 走本地 IPC（[ADR-0006](../../docs/decisions/0006-core-host-and-ipc.md)）；mobile 经 relay
- 状态：M1 core 已实现；OMP/Pi adapter、fake harness、transport、transcript cache

协议字段只来自 `contracts/`；harness 的原始帧不出 core。
