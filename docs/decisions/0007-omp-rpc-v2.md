# 0007 OMP RPC v2 必选接入

- 日期：2026-11-25
- 状态：已采纳

## 背景

OMP 19.1.1 的 RPC 有两层，不是两个互斥版本：

- `ready`、`negotiate_protocol` 请求、协商响应、普通事件和 host 命令仍是 v1 JSONL 单行帧。
- v2 只扩展超大的 stdout 逻辑帧：拆成 `rpc_chunk`，客户端重组；超过上限时发 `rpc_frame_error`。

当前 adapter 固定 v1。大 `message_end`、`agent_end`、工具输出会撞 1 MiB 上限，v1 还可能压缩 `agent_end`。如果只做 v1，长会话和长工具输出没有可靠路径。

## 选项

1. **只做 v1**：实现最简单，但继续受 1 MiB 限制，长输出只能失败或丢内容。
2. **v2 可选、失败回退 v1**：兼容旧 OMP，但运行期会因环境不同出现两种传输行为，测试和故障归因都变复杂。
3. **odela 必选 v2，v1 只作为帧底座**：启动必须协商 v2；普通帧仍按 v1 解析；不支持 v2 的 OMP 直接 Spawn 失败。

## 结论

选 3。

- `ready` 后要求 `supportedProtocolVersions` 包含 `2`，否则 `Spawn` 失败。
- 启动时必须发送并成功完成 `negotiate_protocol`，校验响应 `protocolVersion: 2`；协商失败则 `Spawn` 失败，已创建的 session 记录标 failed。
- 协商响应前的启动帧先缓存，进程启动后按原顺序消费。
- 普通帧永远走 v1 JSONL；`rpc_chunk` 在进入 `wireFrame` 前重组。
- 重组结果必须是单个 JSON 对象，UTF-8，长度等于 `byteLength`。
- chunk 序列跳号、错 id、错长度、插入普通帧、非法 base64、超 64 MiB 都是传输损坏，结束当前 harness 读取，不静默跳过。
- 本地 core → desktop 帧上限从 64 MiB 提到 72 MiB，覆盖 workspace event 外壳。
- 不新增 contracts 错误码；`rpc_frame_error` 和传输损坏映射到现有 workspace error。

## 复审条件

- OMP 修改 `ready` 或 v2 帧格式。
- OMP 提高 `maxReassembledFrameBytes`。
- 本地 IPC 需要支持更大的整帧，或内存压力不可接受。
- OMP 完全移除 v1 普通帧，或改成新的启动版本。

## 后果

- 长输出不再受 1 MiB 限制，最大逻辑帧 64 MiB。
- 不再支持只提供 v1 的 OMP；启动失败是明确行为。
- `apps/core/internal/harness/omp` 增加 chunk assembler、协商和启动缓冲。
- `apps/core/internal/transport` 的本地帧上限提高；desktop 不需要分片。
- 现有 OMP 19.0.1 fixture 声明 `[1,2]`，测试进程必须响应协商。
