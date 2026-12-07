# core

## 职责边界

- 网关与会话宿主：持有 harness 子进程、session、事件流和 UI 请求。
- 桌面窗口关闭后继续运行；desktop 只是本地客户端。
- 对 desktop 走本机 IPC；对 mobile 走 relay 隧道。relay 只转发手机流量。
- 把不同 harness 的协议归一成 workspace 模型；上层的 desktop / mobile 不接触 OMP 或 Pi 的原始帧。
- 不渲染 UI，不承担公网入口，不解析 relay 的传输细节。

## 宿主形态

- 默认是独立的 headless Go 服务：不渲染 UI、不依赖桌面框架，窗口关闭与它无关。
- 后续可选做托盘控制面（放在 Electron main，而不是 core）；M1 不做托盘。
- 不要把 core 塞进 desktop 进程：desktop 退出会连带 session，违背「窗口关了东西还在」。
- M1 是独立 headless daemon：desktop 首次启动拉起，已运行则 attach；托盘、开机自启、崩溃自动重启不在 M1。见 [ADR-0006](../decisions/0006-core-host-and-ipc.md)。
- core 崩溃/重启不影响 relay 自身；desktop 重连后按 `session.snapshot` 恢复。

## 组成

```mermaid
flowchart LR
  D[desktop] <-->|local IPC| G[core gateway]
  M[mobile] <-->|workspace over relay| R[relay]
  R <-->|tunnel| G
  G --> S[session manager]
  G --> H[harness registry]
  H --> A1[omp adapter]
  H --> A2[pi adapter]
  A1 <-->|stdio JSONL| O[omp process]
  A2 <-->|stdio JSONL| P[pi process]
  G --> T[transcript cache]
  G --> U[UI router]
```

| 组件 | 负责 |
| --- | --- |
| session manager | session 记录、租约、启动/恢复/销毁、进程池 |
| harness registry | `harnessId → adapter`，版本与能力声明 |
| adapter | 启动进程、编码命令、解码帧、映射 transcript |
| event normalizer | 把 harness 事件变成带 `seq` 的 workspace 事件 |
| transcript cache | 从 native session 文件派生的消息索引，可重建 |
| UI router | 把 `ui.requested` 派给有权的客户端，收答案，处理超时 |
| transport gateway | 本地 IPC 与 relay 的接入、鉴权、快照与重连 |

## 适配器契约

每个 harness 一个 adapter，只做协议翻译，不做业务判断。

```ts
type HarnessAdapter = {
  id: "omp" | "pi" | string;
  capabilities: {
    ui: Array<"select" | "confirm" | "input" | "editor" | "ask" | "form">;
    commands: boolean;
    commandOutput: boolean;
    queue: boolean;
    sessionTree: boolean;
    branch: boolean;
    fork: boolean;
    goals: boolean;
    btw: boolean;
    auth: boolean;
    modelPicker: boolean;
    wordPrediction: boolean;
    subagents: boolean;
    hostTools: boolean;
    resume: boolean;
    compaction: boolean;
    liveVoice: boolean;
    dictation: boolean;
  };
  spawn(input: { cwd: string; sessionFile?: string; model?: string }): HarnessProcess;
  encode(cmd: WorkspaceCommand): unknown[];
  decode(frame: unknown): WorkspaceEvent[];
  readTranscript(session: SessionRecord): Promise<WorkspaceMessage[]>;
  dispose(): Promise<void>;
};
```

adapter 的硬性要求：

1. **不向上泄漏 harness 名称**。事件只能是 workspace 类型；`agent_settled` / `session_settled` 这类差异在 adapter 内消化。
2. **协议版本自己协商**。OMP 的 `ready`、v1/v2 分片、Pi 的无 `ready`，都由 adapter 处理；上层只看到统一事件。
3. **能力显式声明**。UI 方法、host tools、subagents、fork、resume 逐项声明；不支持的能力让上层隐藏入口，而不是运行时报错。
4. **失败可归因**。解析失败、进程退出、协议不兼容，都转成 workspace `error`，附 `harnessId` 与原始帧摘要。
5. **transcript 可重建**。native session 文件是事实源；adapter 负责映射成 workspace 消息。

首批 adapter：

| harness | 启动 | 关键差异 |
| --- | --- | --- |
| OMP | `omp --mode rpc-ui` | 先 `ready`；`ask` 要 `set_ask_dialog`；结束信号 `session_settled` |
| Pi | `pi --mode rpc` | 无 `ready`；1.6.0 结束信号 `agent_settled`（0.73.1 是 `agent_end`）；命令与 entry 形状不同 |

能力表基线（2026-11-23；只记录 adapter 当前真实支持，计划项不提前置 true）：

| 能力 | OMP | Pi | 说明 |
| --- | --- | --- | --- |
| UI | ✅ | ✅ | OMP `select/confirm/input/editor/ask/form`；Pi 只有 `select/confirm/input/editor` |
| commands | ✅ | ✅ | OMP available commands；Pi `get_commands` |
| commandOutput | ✅ | ❌ | OMP `command_output`；Pi 没有独立输出流 |
| queue | ✅ | ✅ | OMP steer/follow-up、移除/提升；Pi steer/follow-up/clear，单条移除/提升无 RPC |
| sessionTree / branch / fork | ✅ | ✅ / ❌ / ✅ | OMP/Pi entries/tree/fork 已接；Pi branch/navigate/label 无 RPC；desktop tree UI 已接 |
| goals | ✅ | ❌ | OMP goal RPC；Pi 无 |
| btw | ✅ | ❌ | OMP BTW RPC + desktop BtwPane；Pi 无 |
| auth | ✅ | ❌ | OMP auth RPC + open_url + desktop accounts tab；Pi 仅 CLI |
| modelPicker | ✅ | ✅ | OMP ranked picker；Pi `get_available_models` |
| wordPrediction | ✅ | ❌ | OMP 已接；Pi 无 RPC |
| subagents | ✅ | 观察 | Pi 从 `subagent` 工具结果与 `setWidget` 只读观察；无 wait/close/fork，也不承诺子 transcript |
| permissions | ✅ | ✅ | 直接使用 harness 自有策略：OMP 不传 approval 参数；Pi 不注入 permission extension，遵循 Pi 标准 |
| hostTools | ❌ | ❌ | 两端都未接 |
| resume | ✅ | ✅ | native session file；Pi cwd 不匹配自动 `--fork`，fork 后刷新 native file |
| compaction | ✅ | ✅ | OMP/Pi `compact`；desktop 手动 compact；`compaction.updated` 驱动时间线 marker |
| liveVoice / dictation | P2 | ❌ | OMP RPC 有；未接；Pi 无 |

`session.snapshot.capabilities` 是客户端能力入口：false 时隐藏对应控件，不把未实现命令当 prompt 发送。Pi 的能力由 Pi 协议审计后填入，不复制 OMP 表。

Pi 的权限与恢复细节：

- 用户 `Args` 不得覆盖 adapter 控制的 `--mode`、`--session`、`--extension`、`--model` 等参数。
- resume 前读 native session 第一行的 `cwd`；与当前会话 cwd 不一致时改用 `--fork <file>`，fork 成功后同步 `get_state`，避免继续使用旧 native file。
- MCP 不做 core 侧桥：Pi 1.6.0 自带 `pi mcp` / `--no-mcp`，配置读 `~/.pi/agent/mcp.json` 或项目 `.pi/mcp.json`；外部 MCP server 由 Pi 自己管理。OMP 的 host tools 只用其原生 RPC，不复制成 Pi 的 MCP 桥。

OMP 19.0.1 的真实帧基线与完整映射见 `docs/spikes/0001-harness-fixtures.md`。adapter 必须按这些规则实现：

- `get_state` 不返回 messages/tools；snapshot 由 core 事件日志重建，resume 后用 `get_entries` 的稳定 entry id 生成 message id，不能用 OMP 进程内 `messageId`。
- `message_end.usage` 映射到 `Message.usage`；`prompt_result` 只结束 turn，`session_settled` 才结束 session，`prompt_result.sessionSettled` 用于去重。
- `tool_execution_start.intent` 映射到 `Tool.intent`（模型给这一步写的短描述）；客户端 running line 优先显示它，缺省才回退工具动词；思考/回复阶段统一显示 `Working`，不拼接用户主题。Pi 没有 intent，保持回退。
- abort 时工具是 `isError:true` + `Aborted: Cancelled`，adapter 依据 abort 状态映射 `cancelled`；`extension_ui_request.cancel` 映射 `ui.resolved(cancelled)`；`setWidget`/`notify` 等 M1 过滤。

## 代码落点

```txt
apps/core/
  cmd/cored/main.go              # 进程入口，只做装配
  internal/harness/
    adapter.go                   # HarnessAdapter、能力、registry
    ndjson/                      # 共用 JSONL 帧读写与背压
    omp/                         # OMP adapter、fixtures、测试
    pi/                          # Pi adapter、fixtures、测试
    fake/                        # CI 用 fake harness
  internal/workspace/            # Session/Turn/Message/Event 归一模型
  internal/session/              # session 记录、租约、进程池
  internal/transport/            # 本地 IPC、relay client
  internal/store/                # session 索引、transcript 缓存
  internal/protocol/             # contracts 生成代码
```

规则：

- `adapter.go` 只放接口与注册表，不放具体 harness 逻辑。
- `omp/` 与 `pi/` 不互相 import；共享逻辑上移到 `ndjson/` 或 `workspace/`。
- adapter 不 import UI、不 import `transport`；只依赖 `workspace` 与各自的协议类型。
- 每个 adapter 的测试与 fixture 放在自己目录下；`fake/` 实现同一接口，CI 不依赖真实模型。
- `cmd/cored` 只做 wire-up；业务逻辑不进 main。

## Workspace 模型

上层只认这些对象：`Session`、`Turn`、`Message`、`ToolCall`、`UIRequest`、`Usage`、`Error`。每个 session 的事件带单调递增 `seq`，客户端靠 `seq` 去重和补齐。

核心事件：

| 事件 | 含义 |
| --- | --- |
| `session.snapshot` | 重连或首次接入的完整状态，含 `seq` |
| `turn.started` | 一轮开始；带 `turnId` |
| `message.delta` | 流式文本/思考增量 |
| `message.completed` | 权威消息，替换 delta 累积结果 |
| `tool.started` / `tool.updated` / `tool.completed` | 工具卡片 |
| `subagent.updated` | 子代理 pane / 内联 card；OMP lifecycle/progress 归一，带 parentToolId |
| `commands.updated` | composer 原生斜杠命令目录；OMP available commands 归一 |
| `command.output` | 本地 slash command 的输出，带 `requestId` |
| `command.completed` | 本地 slash command 完成；不启动 agent turn |
| `session.updated` | harness 改了标题、模型或推理等级 |
| `session.deleted` | session 被删除；客户端据此从列表移除 |
| `queue.updated` | steering / follow-up 队列文本变化 |
| `btw.delta` / `btw.record` | 侧问流式文本与完整记录 |
| `goal.updated` | goal 状态变化 |
| `ui.requested` / `ui.resolved` | 需要人回答的对话框 |
| `turn.settled` | 本轮已 yield，模型不再自动继续这一轮 |
| `session.settled` | 没有排队、后台任务或子代理能再唤醒 session |
| `error` | 可展示的失败，带 `retryable` |

规则：

- `message.delta` 只用于即时渲染；历史与复制一律用 `message.completed`。
- `turn.settled` 与 `session.settled` 分开。前者对应 OMP `prompt_result` / Pi 合成结果，后者对应 OMP `session_settled` / Pi `agent_settled`（1.6.0）加 core 自己的后台任务。
- 大消息、长历史走分页或快照，不依赖单帧无限增长。
- 客户端断线重连先拿 `session.snapshot`，再按 `seq` 续流。

## 进程与 session

- 一个活动 session 一个 harness 进程；进程池设上限，空闲超时回收。
- `SessionRecord` 至少存：`id`、`harnessId`、`cwd`、`nativeSessionFile`、`model`、`title`、`createdAt`、`lastSeq`。
- native session 文件是事实源；`transcript cache` 只是派生索引，损坏可重建。
- 子代理 transcript 优先按 native `sessionFile` 读取；OMP 的 live registry 只覆盖当前进程，resume 后仍能查看历史子会话。
- 子代理事件同时带原始 `parentToolCallId` 和归一化 `parentToolId`；desktop 用后者绑定主消息 tool card。OMP 的 tool id 由 adapter 归一，Pi 的 tool id 即 RPC call id。
- `subagent.messages` 已由 desktop IPC 接到 `SubagentCard`；child tool part 带可选的 `toolName` / `toolArgs`，用于展示嵌套步骤，不把 child tool 直接暴露成 host tool。
- 桌面关闭不结束 session；只有显式关闭或空闲回收才 dispose。
- 同一 native session 同时只允许一个 core 持有，启动前查租约。
- 进程异常退出：置 `connected=false`；未完成的 `working` / `blocked` 回到 `idle`，`done` / `error` 保留为未读结果；保留 native 文件，下一次打开走 resume，不自动重放旧 turn。

## UI 请求路由

- adapter 把 harness 的 UI 请求转成 `ui.requested`，带方法、选项、超时和默认值。
- OMP 的 HTML `form` 在 core 归一成 `method=form` 的字段列表（文本、选择、单选、复选、隐藏），桌面不接收原始 HTML；无法解析或无字段时显式 `cancel`。
- 所有权顺序：已连接的 desktop → 允许审批的 mobile → 挂起等待 → 超时取 adapter 默认值。
- 同一请求只接受第一个有效答案，重复答案忽略；关闭对话框发 `cancel`。
- `secret` 输入不进 workspace 事件；OMP 的 secret 提示本身不支持 RPC，由 core 本地终端或桌面本地流程处理。
- 审批类请求没有可用 UI 时 **fail closed**，不自动放行。
- 挂起请求随 `session.snapshot` 重发；客户端重连不会丢对话框。

## Host tools

- 只有 `capabilities.hostTools` 为真的 adapter 才注册。
- core 通过 `set_host_tools` 暴露工具；harness 的 `host_tool_call` 转成 workspace 请求，交给拥有该资源的客户端执行。
- 调用带 `toolCallId`、超时与取消；客户端断线则取消并回错误，不让 harness 永久等待。
- 工具参数与结果都按 workspace schema 校验；桌面 pane 能力（files/browser/terminal/screen）后续按此接入。
- M1 不开放 host tools，只保留 capability 声明与 P4 设计；范围见 `docs/milestones/m1.md`。

## 传输与背压

- desktop：Unix socket / Windows named pipe，本地 token 鉴权；默认不开 TCP。socket 路径、0600 token 与 desktop 拉起/attach 见 [ADR-0006](../decisions/0006-core-host-and-ipc.md)；与 CLI control socket 分离。
- 版本：auth ack 携带 core 版本；打包版 desktop 在连接后发现版本不一致时停止旧 core，再启动随包版本。旧 core 无版本字段时按残留 core 处理。
- mobile：relay 隧道；配对后鉴权，只传 workspace 子集。
- 两种传输都用 JSONL；单帧有上限，超出走分页或快照。
- 每个客户端独立的有界发送队列；慢客户端降级为「只收快照」，不能阻塞 harness 读取。
- relay 只做字节转发与连接管理，不解析 harness 帧，也不持有 session 状态。

## 失败处理

| 情况 | 行为 |
| --- | --- |
| harness 启动失败 | session 标记 `error`，返回可读错误；不自动重试超过一次 |
| 进程崩溃 | 置 `connected=false`，`working` / `blocked` 回到 `idle`，已完成的 `done` / `error` 保留；保留 native 文件，恢复由用户或下一次打开触发 |
| core 重启 | desktop 重连先拿 `session.snapshot`；未完成 turn 标记 aborted，不自动重放；有 native 文件的 session 走 resume |
| token 失效 | desktop 重新读取 token 后重连；不降级为无鉴权 |
| 帧解析失败 | 记录原始帧摘要，结束当前 turn，core 继续服务其他 session |
| 协议版本不兼容 | adapter 拒绝启动，提示支持的版本；不降级猜测 |
| UI 超时 | 发 `cancel`，按 adapter 默认值继续，并通知发起方 |
| 客户端过慢 | 断开或降级为快照模式；不影响 session 运行 |
| 重复 session | 租约拒绝第二个 core；不并发写同一 native 文件 |

## TUI-only 与未接 RPC

这些能力没有可消费的 RPC/协议，不能在 odela 里假装支持：

| 能力 | 状态 |
| --- | --- |
| idle recap | OMP 仍是 TUI `RecapNotice`；odela 用 BTW 手动 recap 代替，自动 idle 触发未做 |
| collab / join / leave | OMP RPC 未暴露 |
| screen recording | OMP RPC 未暴露 |
| git UI / agents hub 管理 UI | OMP TUI 专属；odela 现有 files diff/branches 与 subagents 观察 pane，不是完整管理界面 |
| live voice / dictation | OMP RPC 有命令，但 odela 还没有音频采集/播放链路 |
| plan / vibe / loop / queue TUI 模式 | 大部分仍是 TUI-only；goal 已通过 RPC 接入 |
| Pi auth / BTW / goals / subagents / host tools | Pi 1.6.0 无对应 RPC；capability 保持 false |

## 版本与测试

- adapter 声明支持的 harness 版本范围；启动握手校验，未知版本拒绝。
- 每个 adapter 一份 **conformance suite**：spawn、prompt、delta、tool、UI、abort、settle、resume、崩溃恢复。
- 用 fake harness 二进制跑 CI，不依赖真实模型；真实 OMP/Pi 只做本地 smoke。
- 保存脱敏的协议 fixture，升级 harness 后先跑回放，再改 adapter。
- OMP 注意：`--mode rpc` 不带 `--no-ui` 仍可能发 `setWidget`，adapter 必须过滤未知 UI 帧。
- Pi 注意：1.6.0 无 `ready`，adapter 启动后发一次 `get_state` 作为健康检查，再对外宣告 session ready；`agent_settled` 驱动 session settle，turn settle 由 adapter 合成；必须显式指定可用 model，并丢弃 `agent_end` 里的 system/sections 帧。

## 实施阶段

| 阶段 | 内容 | 出口 |
| --- | --- | --- |
| P0 | workspace 契约、fake adapter、错误路径、重连快照 | 不接真 harness 也能回放完整会话并恢复 |
| P1 | OMP adapter 端到端 | 桌面能 prompt、流式渲染、abort、恢复 session、回答 `ask` |
| P2 | Pi adapter + 双 adapter conformance | 同一 UI 切换 OMP/Pi，行为一致 |
| P3 | mobile 经 relay 接入 | 手机看到同一 session，审批所有权明确 |
| P4 | host tools / pane 桥接 | 工具调用可路由到桌面资源并安全取消 |

## 怎么验证

- `just check` 通过。
- P0 后用 fake harness 跑：正常 turn、工具调用、UI 请求超时、进程崩溃、重连快照、core 重启 resume、token 失效重连。
- P1/P2 本地 smoke：真实 `omp --mode rpc-ui` 与 `pi --mode rpc` 各跑一轮 prompt，确认 delta、settle、abort、resume。
- 每次升级 harness 版本，先跑 fixture 回放与 conformance，再更新能力表。


## 会话状态

`Session.status` 直接使用 OSC 7501 Program Status Protocol 的五个值，不增加 `unknown`：

| 状态 | 含义 | 进入条件 |
| --- | --- | --- |
| `working` | 正在执行 | prompt / `turn.started` |
| `blocked` | 等用户处理 | 只有存在待处理 `ui.requested` 时才进入，且必须带 `blocked.kind` |
| `done` | 结果完成但未查看 | turn 完成后收到 `session.settled(idle)`，`completionSeq++` |
| `idle` | 空闲或未连接 | 新会话、abort/shutdown、`session.seen` 确认，或启动/attach/detach 时未完成的会话 |
| `error` | 失败停止且未查看 | spawn 失败或 turn/session 错误，`completionSeq++`，并带可展示的 `error` |

- `connected` 单独表示 core 是否有活跃 harness 进程；`connected=false` 不写成 `blocked`，也不改变业务状态。
- `blocked.kind` 只写 OSC 的 `permission` / `question` / `auth`；多个待处理 UI 请求处理完一个后仍有剩余时继续保持 `blocked`。
- `done` / `error` 是未读结果，保留到显式 `session.seen`。`completionSeq` 每完成一轮工作递增，`seenSeq` 记录已确认的完成序号。
- `session.seen` 必须携带 `completionSeq`；只有 `seenSeq >= completionSeq` 才把 `done` / `error` 转为 `idle` 并清空 `blocked` / `error`，旧确认不能清除更新的完成。重复确认无副作用。
- 客户端在用户点击会话行、显式聚焦或发送新消息时发送 `session.seen`；启动自动选中、读取 transcript、仅渲染完成不发送。任一客户端确认后所有客户端共享同一个收件箱。
- 启动、attach、detach 的映射：`done` → `done`，`error` → `error`，`idle` → `idle`，`working` / `blocked` → `idle` 并清空 `blocked`；`connected` 按进程事实维护。
- `harness.list` / `workspace.dirs` / `workspace.mkdir`：remote 客户端从 core 获取可用 harness、列出或新建桌面目录；客户端不写死 OMP/Pi，也不让用户手输桌面路径。
- 状态变化通过 `session.updated`（含 `status` / `completionSeq` / `seenSeq` / `error`）广播；`session.list` 是重连后的权威快照。
