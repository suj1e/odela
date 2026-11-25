# 0007 OMP RPC v2 协商接入

- 日期：2026-11-25
- 状态：已采纳

## 背景

OMP 19.1.1 的 RPC 有两层，不是两个互斥版本：

- `ready`、`negotiate_protocol` 请求、协商响应、普通事件和 host 命令仍是 v1 JSONL 单行帧。
- v2 只扩展超大的 stdout 逻辑帧：拆成 `rpc_chunk`，客户端重组；超过上限时发 `rpc_frame_error`。

如果只做 v1，大 `message_end`、`agent_end`、工具输出会撞 1 MiB 上限；但 v2 是 OMP 的可选能力，不是所有版本都提供。客户端需要两者都支持。

## 选项

1. **只做 v1**：实现最简单，但继续受 1 MiB 限制，长输出只能失败或丢内容。
2. **只做 v2，禁用 v1-only**：大帧能力最强，但启动、命令和普通帧本身就是 v1，且旧 OMP 无法使用。
3. **v1 底座 + v2 协商**：普通帧始终按 v1 处理；OMP 声明支持 v2 时发送协商，成功后启用大帧重组，失败继续 v1。

## 结论

选 3。

- v1 始终可用；`ready`、协商请求/响应、普通事件和 host 命令全部保留 v1 JSONL。
- `ready.supportedProtocolVersions` 包含 `2` 时发送 `negotiate_protocol`。
- 协商成功启用 `rpc_chunk` 重组；协商失败或没有 v2 时继续 v1，不阻塞 `Spawn`。
- 协商响应不需要阻塞启动；响应作为普通 frame 处理，失败不产生用户可见错误。
- `rpc_chunk` 在进入 `wireFrame` 前重组；普通 v1 帧原样通过。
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

- 长输出在支持 v2 的 OMP 上不再受 1 MiB 限制，最大逻辑帧 64 MiB。
- v1-only 的 OMP 继续可用，只是仍然受 1 MiB 限制。
- `apps/core/internal/harness/omp` 增加 chunk assembler 和可选协商；普通帧路径不变。
- `apps/core/internal/transport` 的本地帧上限提高；desktop 不需要分片。
- 现有 OMP 19.0.1 fixture 声明 `[1,2]`，测试进程会协商 v2；v1-only 路径也有测试。
