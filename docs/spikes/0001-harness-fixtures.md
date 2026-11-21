# 0001 Harness fixtures：OMP 19.0.1 与 Pi 探针

## 状态

已完成（2026-11-21）。真实 OMP 帧已落盘并脱敏；Pi 已确认可安装、`--mode rpc` 可启动。维护版 Pi 1.6.0 用免费模型完成了真实单轮对话（无 `ready`，结束帧是 `agent_settled`），并已落盘脱敏 fixture。

## 问题

1. OMP `--mode rpc-ui` 的真实帧能否覆盖 M1 需要的握手、prompt、流式文本/思考、工具、UI 请求、abort、turn settle、session settle、resume？
2. 这些帧映射到 `contracts/workspace` v1 时，哪些 schema / 事件字段缺失或语义不明，必须在 adapter 或契约里补？
3. Pi 在本机是什么状态：能否发现、安装、启动 RPC？

## 时间盒

90 分钟。实际：OMP 主会话捕获约 11 秒、resume 约 4 秒；Pi 发现/安装、0.73.1 失败探针、1.6.0 成功探针合计约 2 分钟；其余为映射与脱敏。一次性脚本放在 `/tmp/omp_spike`，不进仓库。

## 结论摘要

- OMP 19.0.1 的 `--mode rpc-ui` 可以用 stdio JSONL 完整驱动；`ready` 是启动后第一帧，默认 `protocolVersion: 1`，同时声明支持 `[1,2]`。
- 一轮真实会话已覆盖：`ready` → `get_state` → `prompt` → `thinking_*` / `text_*` / `toolcall_*` → `tool_execution_start/update/end` → 审批 `select` UI 请求 → `prompt_result(completed)` → `session_settled`；第二轮覆盖 `abort` → 审批 `cancel` → 工具 `isError` → `prompt_result(aborted)` → `session_settled`。
- 用 `--resume <native session file>` 重启进程后，`ready` 正常，`sessionId` 保持，`get_state.messageCount` 从 abort 后的 8 变为 7，随后新 prompt 正常完成。**abort 的尾部没有按原 messageCount 持久化**，resume 后不能靠 `messageCount` 判断完整历史。
- 最大的契约缺口不是帧解析，而是 **snapshot / message 身份 / usage / UI 回答形状**：
  - `get_state` 不返回 messages、tools 或待答 UI 请求；
  - `get_messages_page` 返回的消息没有稳定 id；
  - `Message` 没有 usage；
  - `ui.response` 的 `value` 没有按 method 定义形状；
  - OMP 的 `cancel`、`setWidget` 等环境帧在 workspace 没有对应事件。
- Pi：`pi` 不在 PATH；`npx -y @mariozechner/pi-coding-agent --version` 返回 `0.73.1`，维护中的 `@earendil-works/pi-coding-agent` 返回 `1.6.0`。Pi `--mode rpc` 启动后**没有 `ready`**。
  - 0.73.1 的默认模型已弃用：`stopReason:"error"`，`errorMessage:"410 Model kimi-k2.6 has been deprecated."`。
  - 1.6.0 + 可用免费模型成功完成一轮：`get_state` → `prompt` → `agent_start/turn_start/message_*` → `agent_end` → **`agent_settled`**；助手消息 `stopReason:"stop"`，文本 `pi-ok`。
  - 因此 Pi 的结束信号在 1.6.0 是 `agent_settled`，不是 `agent_end`；也没有 `prompt_result`。

## 方法

### 环境

| 项 | 值 |
| --- | --- |
| OS / 架构 | macOS 27.2，arm64 |
| OMP | `omp/19.0.1`（Tern 安装路径；脚本里用 `$OMP`） |
| OMP 启动参数 | `--mode rpc-ui --cwd <临时目录> --session-dir <临时目录>/sessions --approval-mode always-ask --thinking low --no-extensions --no-skills --no-rules --no-context-files` |
| Pi 发现 | `command -v pi`、`pi --version`、`npm view`、`npx -y ...` |
| Pi 探针参数 | `npx -y @mariozechner/pi-coding-agent --mode rpc --no-session --no-tools --no-extensions --no-skills --no-context-files` |
| 工作目录 | 一次性临时目录；prompt 只写 `hello.txt`、跑 `sleep 45`，不访问用户文件 |

### 驱动方式

用一个临时 Python 驱动以子进程方式启动 OMP，逐行读 stdout、逐行写 stdin：

1. 读第一帧 `ready`。
2. 发 `get_state`（`id` 用于关联）。
3. 发 `set_ask_dialog {enabled:true}`，让 `ask` 类 UI 请求可被发出。
4. 发 `prompt`，自动回答 `confirm` / `select` / `input` / `editor` / `ask`；记录所有帧。
5. 收到 `prompt_result` 与 `session_settled` 后，再发一个会启动长命令的 prompt；看到 `tool_execution_start` 后发 `abort`。
6. 关闭进程，用 `--resume <sessionFile>` 重启，发 `get_state` 和一个短 prompt。
7. 另起 Pi 进程做 `get_state` 与单轮 prompt 探针。

### 脱敏规则

fixture 每行是 `{"dir":"omp->host"|"host->omp","frame":{...}}`，首行 `_meta` 记录 harness、版本、模式、捕获日期。落盘前统一处理：

- 删除 `systemPrompt`、`dumpTools`、`compatConfig`、`tokenizer`、`identity`、`providerPayload`、`trace`、`ttft`、`responseId`、`rootVpid`。
- `baseUrl` → `$MODEL_BASE_URL`；`provider` → `example-provider`；模型 id / name → `example-model` / `<model name>`。
- 绝对路径 → `$SPIKE_DIR` / `$SESSION_FILE`；`/Users/...` → `$PRIVATE_PATH`。
- `sessionId`、`messageId`、`toolCallId`、UI `id`、`targetId` 全部映射为 `session-1`、`msg-N`、`call-N`、`ui-N`，保留关联关系。
- 思考内容 → `<thinking: N chars>`；助手文本截断到 160 字符；启动 notice 只保留长度；`available_commands_update` 只保留前两条命令名。
- 删除工具结果里的 `details.trace`（OMP bash 会带一份 shell AST 跟踪，体积大且无协议价值）。
- 落盘后用 `grep` 扫描 `sujie`、`/Users/`、`/tmp/`、`127.0.0.1`、`magpie`、`deepseek`、`opencode`、`notion`、`kimi`、`autoresearch`、`sk-`、`Bearer`、`{{SECRET`，均为 0 命中。

## 命令

```bash
OMP="$HOME/Library/Application Support/Tern/omp/bin/omp"
"$OMP" --version
# omp/19.0.1

# OMP 主会话 + abort + resume（临时驱动，参数见上）
python3 /tmp/omp_spike/capture.py
python3 /tmp/omp_spike/resume.py
python3 /tmp/omp_spike/page.py

# Pi 发现
command -v pi
# 无输出，exit 1
pi --version
# bash: pi: command not found（exit 127）

npm view @mariozechner/pi-coding-agent version
# 0.73.1
npx -y @mariozechner/pi-coding-agent --version
# 0.73.1
npx -y @earendil-works/pi-coding-agent --version
# 1.6.0

# 只检查凭据状态，不打印 key
npx -y @earendil-works/pi-coding-agent@1.6.0 auth check --provider opencode --json --no-refresh
# {"status":"ready","provider":"opencode","authType":"api_key"}
npx -y @earendil-works/pi-coding-agent@1.6.0 --list-models
# 可用 provider：opencode、opencode-go；含免费模型
# 1.6.0 探针使用 opencode-go/beam-free（免费，无需余额）

npx -y @earendil-works/pi-coding-agent@1.6.0 --mode rpc --no-session --no-tools \
  --model opencode-go/beam-free --no-extensions --no-skills --no-context-files
```

Pi 0.73.1 的精确错误（原文）：

```text
assistant.stopReason = "error"
assistant.errorMessage = "410 Model kimi-k2.6 has been deprecated."
```

`npx` 同时打印：

```text
npm warn deprecated @mariozechner/pi-coding-agent@0.73.1:
  please use @earendil-works/pi-coding-agent instead going forward
```

## 证据

fixture 文件：

| 文件 | 内容 | 帧数 |
| --- | --- | --- |
| `fixtures/omp-19.0.1-rpc-ui-session.jsonl` | 握手、两轮 prompt、思考/文本/toolcall 增量、bash 工具、审批、abort、settle | 142 |
| `fixtures/omp-19.0.1-rpc-ui-resume.jsonl` | `--resume` 后握手、`get_state`、prompt、settle | 23 |
| `fixtures/omp-19.0.1-rpc-ui-page.jsonl` | `get_state`、`get_messages_page`、`get_entries`（分页与 native entry id） | 10 |
| `fixtures/pi-0.73.1-rpc-probe.jsonl` | 0.73.1：无 `ready`、单轮失败 | 10 |
| `fixtures/pi-1.6.0-rpc-turn.jsonl` | 1.6.0：无 `ready`、成功单轮、`agent_settled` | 23 |

### 1. 握手

```json
{"dir":"omp->host","frame":{"type":"ready","protocolVersion":1,"supportedProtocolVersions":[1,2],"maxFrameBytes":1048576,"maxReassembledFrameBytes":67108864,"supportsBashExcludeFromContext":true}}
```

要点：

- `ready` 一定先到；没有 `id`。
- 默认协商结果是 v1，即使服务端支持 v2。要用帧重组/`excludeFromContext`，adapter 必须主动发 `negotiate_protocol {protocolVersion:2}`。
- 1 MiB 是单帧上限；`agent_end` 自身文档说明帧过大时会丢掉已通过 `message_end` 投递过的前缀，并带 `messageCount`/`coverage`。因此 **历史不能依赖 `agent_end.messages`**。

### 2. `get_state` 与 session 身份

```json
{"dir":"omp->host","frame":{"id":"r-state-1","type":"response","command":"get_state","success":true,"data":{"sessionId":"session-1","sessionFile":"$SESSION_FILE","messageCount":0,"isSettled":true,"hasPendingAsyncWork":false,"thinkingLevel":"low","queuedMessages":{"steering":[],"followUp":[],"liveSteered":0},"todoPhases":[],"contextUsage":{"tokens":6993,"contextWindow":1000000,"percent":0.6993}}}}
```

要点：

- `get_state` 有 model、thinkingLevel、messageCount、queuedMessages、todoPhases、contextUsage、isSettled、hasPendingAsyncWork、sessionFile、sessionId；**没有 messages / tools / 待答 UI 请求**。
- 第一次 `get_state` 的 `messageCount` 是 0；第一轮结束后是 8；abort 后仍是 8；resume 后是 7。abort 的尾部（助手 aborted 消息、工具结果等）没有全部计入持久化历史。
- `sessionFile` 是 native 事实源；resume 时直接把它交给 `--resume`。

### 3. 一轮完整事件序列

第一轮（`r-prompt-1`）关键序列：

```text
response(prompt, success)
agent_start
turn_start
message_start(user)
message_end(user)
message_start(assistant)
message_update(thinking_start)
message_update(thinking_delta) ×9
message_update(thinking_end)
message_update(text_start)
message_update(text_delta) ×19
message_update(text_end)
message_update(toolcall_start)
message_update(toolcall_delta) ×?
message_update(toolcall_end)
tool_execution_start(bash)
extension_ui_request(select, "Allow tool: bash …")
tool_execution_update ×8
tool_execution_end(bash)
message_start(toolResult)
message_end(toolResult)
turn_start
message_start(assistant)
message_update(text_start/delta/end)
message_end(assistant)
turn_end
agent_end
prompt_result {status:"completed", sessionSettled:true}
session_settled
```

实际 fixture 中第一轮共 2 个 `turn_start`（工具前后各一个）、2 个 `turn_end`、2 个 `agent_start`。`prompt_result` 只在整个 prompt 结束时出现一次，不是每个 `turn_end` 一次。

### 4. 工具与 UI 审批

`select` 请求（脱敏后）：

```json
{"dir":"omp->host","frame":{"type":"extension_ui_request","id":"ui-2","method":"select","title":"<ui title>","options":["Approve","Approve bash for this session","Deny"]}}
```

宿主回答：

```json
{"dir":"host->omp","frame":{"type":"extension_ui_response","id":"ui-2","value":"Approve"}}
```

工具结束：

```json
{"dir":"omp->host","frame":{"type":"tool_execution_end","toolCallId":"call-1","toolName":"bash","result":{"content":[{"type":"text","text":"chunk1\nchunk2\nchunk3\n\n\nWall time: 1.34 seconds"}],"details":{}},"isError":false}}
```

要点：

- 审批是 `select`，不是 `confirm`；选项携带 “Approve bash for this session”，会在 OMP 进程内形成持久授权。
- `setWidget` 在 `rpc-ui` 下也会出现（`{"method":"setWidget","widgetKey":"widget-key"}`），必须由 adapter 过滤。
- `tool_execution_update` 的 `partialResult` 是流式输出；`tool_execution_end.result` 仍有 `content` + `details`，`details.trace` 可以很大。

### 5. abort

```json
{"dir":"host->omp","frame":{"type":"abort","id":"r-abort-1"}}
{"dir":"omp->host","frame":{"id":"r-abort-1","type":"response","command":"abort","success":true}}
{"dir":"omp->host","frame":{"type":"extension_ui_request","id":"ui-5","method":"cancel","targetId":"ui-4"}}
{"dir":"omp->host","frame":{"type":"tool_execution_end","toolCallId":"call-2","toolName":"bash","result":{"content":[{"type":"text","text":"Aborted: Cancelled"}],"details":{}},"isError":true}}
{"dir":"omp->host","frame":{"type":"prompt_result","id":"r-prompt-2","agentInvoked":true,"status":"aborted","sessionSettled":true}}
{"dir":"omp->host","frame":{"type":"session_settled"}}
```

要点：

- `abort` 有即时 `response(success:true)`，但真正的结束仍是 `prompt_result(status:"aborted")`。
- OMP 主动发 `cancel` 关闭尚未回答的审批（`targetId` 指向原 UI 请求）。
- 被 abort 的 bash 工具是 `isError:true` + 结果文本 “Aborted: Cancelled”，**没有独立的 cancelled 标志**。
- abort 后仍会产生一条 `assistant` 消息：`stopReason:"aborted"`、`errorMessage:"Interrupted by user"`、空 content。

### 6. turn settle / session settle

```json
{"type":"prompt_result","id":"r-prompt-1","agentInvoked":true,"status":"completed","sessionSettled":true}
{"type":"session_settled"}
```

- OMP 没有 `agent_settled`；结束信号是 `session_settled`。`prompt_result.sessionSettled:true` 表示“不会再有东西唤醒 session”，随后仍会收到 `session_settled`。
- `session_settled` 不带 reason、turnId、错误信息；原因只能由 adapter 记住最近的 `prompt_result` 推断。
- `agent_end` 带 `yielded`、`awaitingAsyncWork`、`isTerminal`；本会话两轮都是 `yielded:true`。后台任务/子代理时不能把 `turn_end` 当成 session 结束。

### 7. resume

```json
{"dir":"host->omp","frame":{"type":"get_state","id":"r-state-resume"}}
{"dir":"omp->host","frame":{"type":"response","command":"get_state","success":true,"data":{"sessionId":"session-1","sessionFile":"$SESSION_FILE","messageCount":7,"isSettled":true}}}
{"dir":"omp->host","frame":{"type":"prompt_result","id":"r-prompt-resume","agentInvoked":true,"status":"completed","sessionSettled":true}}
```

- 启动命令加 `--resume <sessionFile>` 即可；`sessionId` 保持。
- resume 后 `messageCount` 是 7，而不是 abort 后 live 状态的 8。
- resume 不会重放历史帧；要构建 `session.snapshot` 必须另发 `get_messages_page` / `get_entries`。
- `get_messages_page` 实测返回 9 条消息（`totalMessages:9`，无 `nextCursor`），消息键只有 `role/content/timestamp` 和助手侧的 `api/provider/model/usage/stopReason/...`，**没有 id**：

```json
{"type":"response","command":"get_messages_page","success":true,
 "data":{"messages":[{"role":"user","content":[{"type":"text","text":"…"}],"timestamp":1795239294477}],
         "totalMessages":9}}
```

- `get_entries` 返回 20 条 native entry，带 8 位 `id`、`parentId`、`type`、`timestamp`；`custom` 类型里有 `tool_execution_start`（含 `startedAt` 与 args）和 `session_exit`：

```json
{"type":"custom","customType":"tool_execution_start",
 "data":{"toolCallId":"call-1","toolName":"bash","startedAt":"2026-11-21T05:34:58.827Z"},
 "id":"entry-6","parentId":"entry-5","timestamp":"2026-11-21T05:34:58.827Z"}
```

这使得 **message id 与工具 startedAt 在 native session 文件里有稳定来源**，但 live 帧本身没有。

### 8. Pi 1.6.0 成功轮次

`pi` 不在 PATH；`~/.pi/agent/auth.json` 是空对象 `{}`。凭据来自环境变量（只看变量名：`OPENCODE_API_KEY` 存在），`auth check` 对 `opencode` 与 `opencode-go` 都返回 `ready`，没有打印 key。

1.6.0 的真实帧序（fixture `pi-1.6.0-rpc-turn.jsonl`）：

```json
{"dir":"host->pi","frame":{"type":"get_state","id":"r-state"}}
{"dir":"pi->host","frame":{"id":"r-state","type":"response","command":"get_state","success":true}}
{"dir":"host->pi","frame":{"type":"prompt","id":"p1","message":"Reply with exactly: pi-ok"}}
{"dir":"pi->host","frame":{"id":"p1","type":"response","command":"prompt","success":true,"data":{"disposition":"started"}}}
{"type":"agent_start"}
{"type":"turn_start"}
{"type":"message_start","message":{"role":"user",...}}
{"type":"message_end","message":{"role":"user",...}}
{"type":"message_start","message":{"role":"assistant","content":[],"stopReason":"pending"}}
{"type":"message_update","assistantMessageEvent":{"type":"thinking_start"}}
{"type":"message_update","assistantMessageEvent":{"type":"thinking_delta"}}
{"type":"message_update","assistantMessageEvent":{"type":"text_start"}}
{"type":"message_update","assistantMessageEvent":{"type":"text_delta","delta":"pi-ok"}}
{"type":"message_update","assistantMessageEvent":{"type":"thinking_end"}}
{"type":"message_update","assistantMessageEvent":{"type":"text_end"}}
{"type":"message_end","message":{"role":"assistant","content":[{"type":"thinking",...},{"type":"text","text":"pi-ok"}],"stopReason":"stop"}}
{"type":"turn_end"}
{"type":"agent_end","willRetry":false}
{"type":"agent_settled","aborted":false}
```

- 1.6.0 **没有 `ready` 帧**；空转 4 秒、不发任何命令时输出 0 帧，第一帧始终是对宿主命令的 `response`。adapter 启动后必须主动发 `get_state` 做健康检查。
- 结束信号是 **`agent_settled`**（`{aborted:false}`），不是 `agent_end`。`agent_end` 先到，带完整 messages 和 `willRetry`。
- 没有 `prompt_result`；成功/失败都从 `agent_end.messages` 与 `agent_settled` 判断。
- 成功助手消息：`stopReason:"stop"`，content 是 `thinking` + `text("pi-ok")`，usage 有 `input/output/reasoning/totalTokens`。
- `agent_end.messages` 里还有一条 `system` 消息，`sections` 包含 `preamble/tools/rules/docs`，`docs` 里带本机 npm 缓存路径。adapter 必须丢弃或只保留摘要，不能原样进 transcript。
- 使用 `opencode/deepseek-v4.1-flash` 时曾收到 `402 Insufficient balance`；改用 `opencode-go/beam-free`（免费）后成功。`opencode-go` 与 `opencode` 是两个 provider，不能混用。
- 0.73.1 的失败仍保留在 `pi-0.73.1-rpc-probe.jsonl`：默认模型弃用，`stopReason:"error"`，`errorMessage:"410 Model kimi-k2.6 has been deprecated."`；该版本只看到 `agent_end`，没有 `agent_settled`。

## OMP → workspace 映射（建议）

| OMP 帧 | workspace 事件 | 备注 |
| --- | --- | --- |
| `ready` | 无（握手） | 校验 `protocolVersion` ∈ `supportedProtocolVersions`；需要 v2 时发 `negotiate_protocol` |
| `turn_start` | `turn.started` | adapter 生成 `turnId`，并与当前 prompt 请求关联 |
| `message_start/update/end` | `message.delta` / `message.completed` | `message_update.assistantMessageEvent` 区分 thinking/text/toolcall |
| `tool_execution_start` | `tool.started` | `startedAt` 由 adapter 打时间戳 |
| `tool_execution_update` / `tool_stream_update` | `tool.updated` | 需要定义 partial result 语义 |
| `tool_execution_end` | `tool.completed` | `isError:true` → `failed`；abort 期间 → `cancelled` |
| `extension_ui_request` select/confirm/input/editor/ask | `ui.requested` | `id` 保留；method 同名映射 |
| `extension_ui_request` cancel | `ui.resolved(cancelled)` | `targetId` → `requestId`；不是新请求 |
| `extension_ui_response` | 命令应答 | 由 core 的 `ui.response` 编码 |
| `prompt_result` | `turn.settled` | status → completed/aborted/failed；`sessionSettled` 用于去重 |
| `session_settled` | `session.settled` | reason 由 adapter 推断 |
| `agent_start` / `agent_end` | 无独立事件 | 用于 settle/后台任务判断 |
| `setWidget` / `notify` / `setStatus` / `setTitle` / `set_editor_text` / `open_url` | 无 | M1 过滤；`setTitle` 可另更新 `session.title` |
| `available_commands_update` / `advisor_cost_changed` / `queue_update` / `todo_reminder` | 无 | M1 丢弃或后续加 notice |

## Pi 1.6.0 → workspace 映射（建议）

| Pi 帧 | workspace 事件 | 备注 |
| --- | --- | --- |
| 无 `ready` | 无 | spawn 后立刻发 `get_state`；收到 `response` 才算健康 |
| `response(get_state)` | `session.snapshot` 的种子 | 有 model/thinkingLevel/isStreaming/messageCount；没有 messages |
| `response(prompt, {disposition:"started"})` | 无 | 只是受理确认，不是 turn.started |
| `turn_start` | `turn.started` | adapter 生成 `turnId` |
| `message_start/update/end` | `message.delta` / `message.completed` | 与 OMP 形状相似；thinking delta 同样存在 |
| `tool_execution_start/update/end` | `tool.*` | 1.6.0 未在本次开启工具；wire 与 OMP 接近，需另录 |
| `agent_end` | 无独立事件 | 带完整 messages 和 `willRetry`；含一条 `system` 消息（见缺口 G21） |
| `agent_settled` | `session.settled` | `{aborted:boolean}`；1.6.0 的最终 settle |
| `turn_end` + `agent_settled` | `turn.settled` | Pi 没有 `prompt_result`，adapter 必须自行合成 turn 结束（见缺口 G22） |
| `extension_ui_request` | `ui.requested` | 本次未触发；Pi 也有 UI 请求，需单独录 |
| `system` message（`agent_end.messages[]`） | 无 | 不进入 transcript；只可用于调试摘要 |

## Workspace 模型缺口

按“是否必须改契约”排序。P0 表示不补就无法正确实现 M1 的 snapshot / UI / 恢复。

| # | 级别 | 现象（真实帧或 harness wire） | 需要改的契约/实现 |
| --- | --- | --- | --- |
| G1 | P0 | `get_state` 不含 messages/tools；resume 也不重放历史；`get_messages_page` 只给消息，不给 tools / 待答 UI | `session.snapshot` 目前要求一次给全量 `messages`/`tools`/`uiRequests`。需要 core 自己的事件日志 + `get_messages_page` 分页重建 messages；tools 从消息里的 toolCall/toolResult 与 native entry 重建；待答 UI 只能由 core 缓存。或给 snapshot 增加 cursor/分页命令 |
| G2 | P0 | `get_messages_page` 返回 `AgentMessage[]`，**没有 message id**；OMP wire 明确 `messageId` 仅进程内唯一；native `get_entries` 有 8 位 id | `message.id` 必须持久稳定。adapter 不能用 live `messageId`；要从 `get_entries` 的 entry id 或 core 持久化 id 生成。契约需写明 id 稳定性与 entry→message 的对应规则 |
| G3 | P0 | `message_end` 带 `usage`（input/output/cacheRead/cacheWrite/totalTokens/cost/reasoningTokens），`Message` 没有 | 在 `message.json` 增加 `usage`，或在 `message.completed` 增加 `usage`；core 模型列的 `Usage` 在契约里没有 schema |
| G4 | P0 | OMP `select` 有 `selectionMarker`/`checkedIndices`/`markableCount`/`initialIndex`/`optionDetails`；workspace 只有 `options[{value,label,description}]` | `ui-request.json` 增加多选/复选框字段，或规定多选一律走 `ask` |
| G5 | P0 | OMP `input` 有 `secret:true`；workspace 无 | 明确策略：secret 不产生 `ui.requested`，由 core 本地终端/桌面流程处理；或在 schema 加 `secret` 并保证不进事件 |
| G6 | P1 | OMP 审批选项 “Approve bash for this session” 是持久授权；workspace `UiOption` 无 scope | 若 core 要逐次审批，adapter 必须过滤该选项；否则给 `UiOption` 加 `scope`/`remember` 语义 |
| G7 | P0 | OMP 回答有 `{value}`、`{confirmed}`、`{answers}`、`{cancelled,timedOut}` 四种；`command-ui-response.value` 是任意 object | 增加按 method 定义的 `UiAnswer` oneOf；core 编码时按 method 选择 |
| G8 | P1 | `ui-request.json` 只有 `defaultValue`/`timeoutMs`，没有“必须回答/审批 fail closed” | 增加 `required:boolean`，或用 `kind: approval` / `kind: question` 区分审批与普通提问；否则核心文档的 fail-closed 无契约表达 |
| G9 | P1 | `ui.requested` 无 `setWidget`/`notify`/`setStatus`/`setTitle`/`set_editor_text`/`open_url` 对应 | M1 明确过滤；若要显示 harness 通知，新增 `notice` 事件而不是塞进 `ui.requested` |
| G10 | P1 | `tool_execution_update.partialResult` 与最终 `result` 同形；`Tool` 只有 `result` | `tool.json` 增加 `partialResult`/`progress`，或在文档规定 running 时 `result` 是累积值、completed 时才是最终值 |
| G10b | P2 | live `tool_execution_start` 没有时间戳；native `custom(tool_execution_start)` 有 `startedAt` | `Tool.startedAt` 在 live 流里由 adapter 打时间戳；resume 重建时优先用 native entry 的 `startedAt` |
| G11 | P1 | abort 的 bash 是 `isError:true`，无 cancelled 标志；`Tool.status` 有 `cancelled` | adapter 依据 turn abort 状态映射 `cancelled`；不能只看 `isError` |
| G12 | P1 | `session_settled` 无 reason；`session.settled.reason` 必填 | adapter 记住最近 `prompt_result.status`；abort → `aborted`，error → `error`，否则 `idle` |
| G13 | P1 | `prompt_result` 无 turnId；OMP 的 `message_update` 也没有 turnId，而 `message.delta` 必填 `turnId`；`turn.started`/`turn.settled` 只能靠 adapter 关联 prompt 命令 | `turn.started` 增加可选 `requestId`（对应 `CommandPrompt.id`），或在契约里规定 `turnId` 的生成、传播与关联规则 |
| G14 | P1 | OMP `AgentMessage.role` 还包含 `developer`/`bashExecution`/`pythonExecution`/`custom`/`hookMessage`/`branchSummary`/`compactionSummary`/`fileMention`；workspace 只有 user/assistant/tool/system | 明确映射：developer→system、bash/python/custom/hook→system 或 tool、summary→system；或扩展 `Message.role` |
| G15 | P2 | OMP thinking content 有 `narration?:boolean`（要求当答案文本展示） | `message-part.json` 的 thinking 部分加 `narration`，或 adapter 直接转成 text part |
| G16 | P2 | OMP content block 没有 part id；`MessagePart.id` 必填 | adapter 用 `messageId:contentIndex` 合成；需在契约写明 part id 只要求消息内唯一 |
| G17 | P2 | `get_state` 的 model/thinkingLevel/queuedMessages/todoPhases/contextUsage 在 snapshot 里无位置 | 若 M1 UI 要显示队列/待办/上下文占用，`session-snapshot.json` 增加可选 `state` 对象；否则 M1 丢掉 |
| G18 | P2 | `ready.maxFrameBytes=1 MiB`；`agent_end` 会丢前缀；snapshot 无分页 | 增加 `session.snapshot` cursor 或 `session.messages` 分页命令；adapter 记录 `maxFrameBytes` 并在超限时走分页 |
| G19 | P2 | `prompt_result.error` 有 `provider/model/httpStatus/code:"cost_cap"`；workspace error 只有 code/message/retryable | 把 provider/model/httpStatus 放 `details`；`cost_cap` 目前只能映射 `internal`/`unsupported`，需确认或补错误码 |
| G20 | P2 | OMP 支持 `set_host_tools`、`host_tool_call`、`set_host_uri_schemes`；workspace `hostTools` capability 存在但 M1 不开放 | 保持 capability=false；P4 时再补 host tool 事件 schema |
| G21 | P1 | Pi 1.6.0 的 `agent_end.messages` 含 `role:"system"`，`sections` 里有 `preamble/tools/rules/docs`，`docs` 还带本机 npm 缓存路径 | adapter 必须丢弃 system 消息或只留摘要；workspace 的 `Message.role:"system"` 不能承载 `sections`，也不应把宿主文档路径写进事件 |
| G22 | P1 | Pi 没有 `prompt_result`；1.6.0 只有 `agent_settled {aborted}`，而 workspace 需要 `turn.settled` 与 `session.settled` 两个事件 | adapter 需在 `agent_end` + `agent_settled` 处合成 `turn.settled`（status 由 assistant `stopReason`/`aborted` 推导），`agent_settled` 映射 `session.settled`；不能等 `prompt_result` |
| G23 | P2 | Pi 的 usage 字段是 `reasoning`，OMP 是 `reasoningTokens`；Pi prompt 受理返回 `{disposition:"started"}` | 统一到 workspace `Usage` 时归一化字段名；`disposition` 不进入事件。需在契约/文档写明 usage 字段映射 |

### 对 adapter 的直接影响

- **必须自己维护**：`turnId`、`requestId → turnId`、最近 `prompt_result`、abort 标记、待答 UI 请求、已分配 message id、seq。
- **必须在启动时做**：读 `ready`、校验版本、按需 `negotiate_protocol(2)`、`get_state` 健康检查、若声明 `ask` 能力则先 `set_ask_dialog(true)`。
- **必须在 resume 时做**：用 `get_state.sessionFile` 启动 `--resume`；再分页拉历史（单页已抓，多页未验）；不能依赖 `messageCount` 判断完整性。
- **必须过滤**：`setWidget`、`notify`、`setStatus`、`set_editor_text`、`open_url`、`available_commands_update`、`advisor_cost_changed`、`queue_update` 等 M1 无对应事件的帧。
- **Pi 额外**：没有 `ready`，先 `get_state`；`agent_end` 丢弃 system 消息；`agent_settled` 同时承担 session settle 与 turn settle 的推导；没有 `prompt_result`。

## 生产路径

1. **先补契约再写 adapter**（Wave 0 出口）：
   - `message.json` 加 `usage`（或 `message.completed.usage`）；写明 `message.id` 跨 resume 稳定。
   - 定义 `UiAnswer` oneOf；`ui.requested` 增加 `secret`/多选/required 语义，或明确 secret 与多选不进入 workspace。
   - `session.snapshot` 增加分页/cursor 或新增 `session.messages` 分页命令；补充 `state`（queue/todos/contextUsage）可选块。
   - `tool.json` 增加 partial/progress 语义；`turn.started` 增加 `requestId`。
2. **OMP adapter 骨架**：
   - spawn：`--mode rpc-ui --approval-mode always-ask`（是否保留 “Approve for session” 由产品决定；若逐次审批则过滤该选项）。
   - 握手：`ready` → 版本校验 → `get_state` → 可选 `negotiate_protocol(2)` → `set_ask_dialog(true)`。
   - 事件循环：按上表映射；维护 turn/abort/UI 状态；`prompt_result` 与 `session_settled` 去重。
   - resume：`--resume <nativeSessionFile>` + `get_messages_page` 分页；snapshot 由 core 事件日志 + 分页历史拼出。
   - 错误：`prompt_result.error` → workspace `error`；`agent_end` 的 `awaitingAsyncWork` 不能提前发 `session.settled`。
3. **Pi adapter 骨架**：
   - spawn：`--mode rpc`；没有 `ready`，先发 `get_state` 并等 `response`；凭据只从环境/`~/.pi/agent/auth.json` 解析，不落日志。
   - 事件循环：`turn_start` → `turn.started`；`message_*` → delta/completed；`agent_end` 丢弃 system 消息；`agent_settled` → `session.settled`，并据此合成 `turn.settled`。
   - 模型选择：不要硬编码本次的免费模型；由 session 设置/环境决定，并先跑 `auth check` 判断 readiness。
4. **Fixture 回放**：把本目录的 OMP/Pi JSONL 复制进 `apps/core/internal/harness/{omp,pi}/testdata/`（由 core owner 做），先回放断言帧序与映射，再接真实 smoke。
5. **版本门禁**：adapter 声明支持 OMP `19.x` / `protocolVersion 1..2`，Pi `1.6.x`；未知版本拒绝启动，不猜测。工作区协议版本仍是 `"1"`，不要和 harness 的 `protocolVersion` 混用。

## 未覆盖 / 后续

- 只抓了单页 `get_messages_page`（9 条，无 `nextCursor`）；未验证多页 cursor、`totalMessages` 与 aborted 尾部的关系。
- 未抓 `get_entries` 的完整消息内容映射；entry→workspace message 的稳定 id 规则仍需实现验证。
- 未触发 `confirm` / `input` / `editor` / `ask` UI；本会话只有 `select` 审批和 `setWidget`。`set_ask_dialog` 已开启，但没有扩展或工具主动发 `ask`。
- 未覆盖子代理、`setup`/`host_tool_call`、`switch_session`、`--restore`、崩溃恢复、frame 超限与 `rpc_frame_error`。
- Pi 1.6.0 只验证了成功文本/思考单轮；未覆盖工具、审批、abort、resume、子代理、UI 请求与错误路径。
- Pi 0.73.1 的失败 fixture 保留作对照；1.6.0 的免费模型可能限流，生产不能依赖它。
- Pi `agent_end` 的 system 消息只做了脱敏，未验证 adapter 丢弃后 transcript 是否仍完整。
- 未验证 `--no-ui` 与 `rpc-ui` 的 `setWidget` 差异；本次用 `rpc-ui`，已观察到 `setWidget`。
