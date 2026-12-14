# core

## 职责边界

- 网关与会话宿主：持有 harness 子进程（当前 Pi）、session、事件流和 extension UI 请求。
- 桌面窗口关闭后继续运行；desktop 只是本地客户端。
- 对 desktop 走本机 IPC；对 mobile 走 relay 隧道。relay 只转发手机流量。
- 把 harness 的 RPC 协议（当前 Pi）归一成 workspace 模型；desktop / mobile 不接触 harness 原始帧。
- 不渲染 UI，不承担公网入口，不解析 relay 的传输细节。

## 宿主形态

- 默认是独立的 headless Go 服务：不渲染 UI、不依赖桌面框架，窗口关闭与它无关。
- core 是独立 headless daemon：desktop 首次启动拉起，已运行则 attach；托盘、开机自启、崩溃自动重启不在当前范围。见 [ADR-0006](../decisions/0006-core-host-and-ipc.md)。
- core 崩溃/重启不影响 relay 自身；desktop 重连后按 `session.snapshot` 恢复。
- 不把 core 塞进 desktop 进程：desktop 退出会连带 session。

## 组成

```mermaid
flowchart LR
D[desktop] <-->|local IPC| G[core gateway]
M[mobile] <-->|workspace over relay| R[relay]
R <-->|tunnel| G
G --> S[session manager]
G --> H[harness registry]
H --> P[pi adapter]
P <-->|stdio JSONL| PI[pi process]
G --> U[UI router]
```

| 组件 | 负责 |
| --- | --- |
| session manager | session 记录、租约、启动/恢复/销毁、进程池 |
| harness registry | `harnessId -> adapter`,版本与能力声明 |
| adapter | 启动进程、编码命令、解码帧、映射 transcript |
| event normalizer | 把 harness 事件变成带 `seq` 的 workspace 事件 |
| UI router | 把 extension UI 请求路由给 desktop/mobile，等待回答 |

## Harness adapter

adapter 是产品结构的一部分；当前只注册 Pi（第一个接入的 harness）：

```text
harness/adapter.go  接口、能力、注册表
harness/pi/         Pi adapter、fixtures、测试
```

- 上层只认 `harness.Capabilities` 和 workspace 事件；不 import 具体 harness 类型（当前是 Pi）。
- 新增 harness 时只加 adapter 与 conformance 测试，不改 renderer 信息架构。
- 测试使用 core 内部的 test harness，不注册到产品 core。
- Pi 原生 JSONL 会话文件是事实源；core 不保存第二份对话副本。
- 每次 prompt 前在空 turn 中 `switch_session` 后读取 `get_entries(since)` 对账；窗口获焦也可通过 `session.refresh` 触发。
- `.jsonl` 文件名不是身份：Pi session id 来自文件首行。新会话由 Pi 在默认目录 `~/.pi/agent/sessions/<encoded-cwd>/` 按自己的 `timestamp_sessionid.jsonl` 规则命名；会话索引持久化 Pi 上报的 native 路径，仅作为恢复元数据。

### Pi 进程

- 启动：`pi --mode rpc`；不覆盖 `--session-dir`，保留 Pi 默认会话目录，使会话 cwd 里的 `pi -c` 能直接看到 odela 会话；恢复用 `--session <id>`，无 id 才用路径。
- 传输：stdin/stdout 上的 JSONL；stderr 只做诊断，不进入 workspace。
- 握手：Pi 没有 `ready` 帧；Spawn 通过 `get_state` 往返确认进程可用。
- 关闭：先停止当前 turn，再关闭 stdin；等待 Pi flush session，超时才终止。

具体命令、事件和 UI 映射见 [pi-rpc.md](pi-rpc.md)。

## session 与状态

- `session.snapshot` 是重连后的权威快照；`session.updated` 广播状态变化。
- `connected` 单独表示 core 是否有活跃 harness 进程；`connected=false` 不写成 `blocked`，也不改变业务状态。
- 状态只使用 OSC 7501 Program Status Protocol：`idle`、`working`、`done`、`blocked`、`error`。
- `blocked.kind` 只写 Pi extension UI 的 `permission` / `question` / `auth`；多个待处理请求处理完一个后仍有剩余时继续保持 `blocked`。
- `done` / `error` 是未读结果，保留到显式 `session.seen`。`completionSeq` 每完成一轮工作递增，`seenSeq` 记录已确认的完成序号。
- Pi 的 `agent_settled` 结束运行；`agent_end` 不代表不会继续。
- native session 恢复时同时重建 messages、tool cards 和 Pi bash 历史：toolCall 参数、toolResult 文本、images、status、完成时间以及 `bashExecution` 的 command/output/exit 从 JSONL 还原；toolResult 消息本身不保留 image block，避免 base64 在 message 与 tool 中重复。
- native session 恢复后，未完成 turn 标记 aborted，不自动重放。

## Pi 能力

`session.snapshot.capabilities` 是客户端能力入口：

- `ui`: `select` / `confirm` / `input` / `editor`
- `commands`: `get_commands`
- `modelPicker`: `get_available_models`
- `sessionTree` / `fork`: `get_entries` / `get_tree` / `fork` / `clone`
- `compaction`: `compact`，以及 auto compaction
- `runtimeControl`: auto retry / abort retry / steering / follow-up / cycle model / cycle thinking
- `queue`: steer / `clear_queue`；follow-up 在进入 harness 前由 core 持有，支持单条 remove/promote；Pi 外部队列仍只读
- `shell`: Pi bash RPC
- `resume`: native session file

Pi 不提供的能力不生成 UI：goals、BTW、auth RPC、host tools、word prediction、`ask`/`form`。客户端按 capability 隐藏，不发未实现命令，不做 TUI fallback。

## 错误与恢复

- harness 进程退出：session 标记断线，保留 native session 文件；desktop 可重试拉起。
- extension 错误：转成 `error` 事件，同时保留可展示的消息。
- extension UI 请求：没有可用 UI 时 fail closed，不默认批准。
- session 文件不可写：明确报错，不伪造成功。
- Pi 返回 `success:false` 的命令失败：回给对应请求，不转成无上下文的错误。

## 怎么验证

- `just check`（含 core Go 测试、desktop typecheck/test、契约 drift）。
- `apps/core` 的 Pi fixture 回放与 adapter conformance。
- desktop 拉起 core、关窗重开 attach、core 重启后恢复 session。
- 真实 Pi smoke：prompt、流式、工具、extension dialog、compact、resume。
- 未跑的真实模型/真机检查写成「未跑」。
