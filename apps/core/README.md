# core

odela 本地 daemon（二进制 `odelad`，Go module `github.com/suj1e/odela/apps/core`，`go 1.27.4`，无 cgo）：Bot 注册表、JSONL 消息时间线、`hc` 官方 JSON-RPC API 客户端、本地 socket JSON-RPC 2.0 服务端与 NDJSON 事件流。

契约是单一事实源：[`contracts/README.md`](../../contracts/README.md)（[`jsonrpc.md`](../../contracts/jsonrpc.md)、[`events.md`](../../contracts/events.md)、[`storage.md`](../../contracts/storage.md)、`schemas/`、`openrpc.json`）。Go 类型按契约手工对齐，`internal/model/contracts_test.go` 读取 `contracts/examples/` 做对齐测试。

## 结构

| 路径 | 职责 |
| --- | --- |
| `cmd/odelad` | 进程入口：flag/env 解析、信号退出、`--version`；只做装配 |
| `internal/daemon` | 启动顺序、实例锁（`odela.lock`）、socket 准备/清理、装配 service/rpc/事件订阅 |
| `internal/socket` | socket 路径规则、Unix socket（标准库）与 Windows named pipe（go-winio）、陈旧 socket 清理 |
| `internal/store` | `config.json`、`meta.json`、`read.json` 原子写；`messages.jsonl` 追加/容错读/重写标记已回答；附件 `attachments/<id>/{meta.json,blob}` 原子落盘/分块读/GC |
| `internal/hc` | 唯一 hc 协议适配层：`hc connect` 官方 JSON-RPC 2.0（持久请求连接 + 独立 events.subscribe 连接） |
| `internal/service` | Bot 生命周期/更新、消息与未读（`markRead`/`bot.unread`）、附件导入/读取/投递/丢弃、搜索与上下文（`search.query`/`messages.context`）、头像派生、状态缓存与事件映射 |
| `internal/hub` | 订阅者管理与有界事件广播（慢订阅者断开重连） |
| `internal/rpc` | 本地 socket JSON-RPC 2.0 编解码、方法分发、NDJSON 事件写出 |
| `internal/model` | 契约对齐的领域/线协议类型、错误码、时间戳/ID |
| `internal/hidewindow` | Windows 子进程隐藏控制台窗口（`SysProcAttr.HideWindow=true`）；非 Windows 空操作 |
| `internal/fakehc` | 仅测试用的 fake `hc connect` JSON-RPC 2.0 服务端（官方协议，持久连接/并发/events/错型） |

## 运行与参数

```sh
odelad [serve] [flags]
  --socket <path>          覆盖本地 socket（默认见下）
  --data-dir <dir>         覆盖数据目录（默认 ODELA_HOME 或 ~/.odela）
  --workspace-root <dir>   覆盖 workspace 根（默认 ODELA_WORKSPACE_ROOT 或 ~/odela-workspace）
  --hc <path>              覆盖 hc 可执行文件（默认 ODELA_HC 或 hc）
  --agent <name>           覆盖默认 agent（默认 config.json.default_agent，初始 pi）
  --version                打印版本并退出
```

- 版本默认 `dev`，构建时 `-ldflags "-X main.version=<version>"` 注入（`go build -ldflags "-X main.version=0.1.0" ./cmd/odelad`）。
- 单实例锁：`<data-dir>/odela.lock` 记录 pid 与 socket 路径；已有存活 daemon 时第二个 `odelad` 启动失败。
- 日志用 `log/slog` 输出 stderr；不打印密钥/令牌/用户数据。
- 所有子进程（`hc connect`、测试 fake hc）在 Windows 通过 `internal/hidewindow` 设置 `SysProcAttr{HideWindow:true}`，不弹控制台窗口。

### 本地 socket 与数据目录

| 平台 | 默认 socket |
| --- | --- |
| macOS / Linux | `<ODELA_HOME>/odela.sock`（`ODELA_HOME` 默认 `~/.odela`） |
| Windows | `\\.\pipe\odela` |

- `ODELA_SOCKET` 非空时覆盖默认路径；`--socket` 优先于 `ODELA_SOCKET`。
- 数据目录：`~/.odela/`（`ODELA_HOME` / `--data-dir` 覆盖）：`config.json`、`bots/<id>/{meta.json,read.json,messages.jsonl,attachments/<attachment-id>/{meta.json,blob}}`、`odela.lock`。
- 环境变量：`ODELA_HOME`、`ODELA_SOCKET`、`ODELA_WORKSPACE_ROOT`、`ODELA_HC`、`ODELA_BOT_ID`（注入 Bot 终端；CLI/MCP 默认归属）。细节见 [`contracts/README.md`](../../contracts/README.md)。

### 依赖说明

- 仅新增 `github.com/Microsoft/go-winio`（MIT，间接 `golang.org/x/sys`），只用于 Windows named pipe 的 `net.Listener`/`net.Conn`。
- 理由：Go 标准库 `net` 不支持 Windows named pipe；手写 `syscall` 缺 deadline/取消语义且易错。go-winio 提供带 deadline 的 pipe 监听/连接；Unix 仍用标准库 `net.Listen("unix")`。无 cgo。

## hc 官方能力使用清单

odela 只通过 `hc connect` 的官方 JSON-RPC 2.0（行分隔，schema 见 `hc schema`）调用 herdr-core；不直接连 herdr-core socket/DB，不解析任何 CLI 文本输出，不用 PowerShell/env 包装，不手写终端/环境注入。

| 官方方法 | 使用位置 | 说明 |
| --- | --- | --- |
| `terminal.run` | 启动/对账重拉 | params: `argv:[agent]`（直接 agent，如 `["pi"]`）、`name`、`cwd=workspace`、`env={ODELA_BOT_ID,ODELA_SOCKET}`（仅叠加两键，不改 argv/终端身份）、`labels={"odela":"managed","odela.bot":"<id>"}`、`no_notify:true`、`no_parent:true`、`outlive_parent:true`；`keep` 保持默认 false，由启动对账重拉。返回 `address`/初始 `Terminal` 写入 `terminal_ref` 并 seed 状态缓存 |
| `terminal.send` | `messages.sendToBot` / `messages.answer` 回送 leader | 不传 `force`；`blocked`/`not_found`/`finished` 等按官方 `error.data.kind` 映射，失败写 `role=system` 可见提示。默认超时 75s（`hc send` 会等待用户未完成草稿，可经 `Client.SendTimeout` 配置）；daemon 请求路径不提前取消 |
| `terminal.get` | 冒烟/诊断（不轮询） | 读取终端 `state` 与 OSC 7501 `status`；daemon 状态更新不靠它 |
| `terminal.list` | 启动对账 | 按 `labels={"odela":"managed"}` 查存活终端；`terminal.list` 失败只记告警并跳过对账/重拉，保留现有 `terminal_ref`，不会误当全部死亡去 rm/重拉 |
| `terminal.kill` / `terminal.rm` | 删除 Bot / 对账清理死终端 | kill 后确认 finished 再 rm；失败不阻止本地记录与 workspace 删除 |
| `events.subscribe` | 状态与生命周期事件 | 独立持久 `hc connect` 连接；`labels={"odela":"managed"}`；初始/重连快照对账；只消费 `status`/`created`/`lost`/`finished`/`removed`（`restarted` 在 `keep=false` 下不会发生，忽略；`title`/`turn`/`size`/`doc`/`labels`/`foreground` 高频噪声忽略）；`missed`、seq 缺口、心跳超时（45s 无任何行）或进程退出均带回退重连并拿新快照；stderr 只保留尾部 4KB |

未使用的官方能力（明确不需要）：`terminal.read`/`wait`/`keys`/`interrupt`/`put`/`attach`、`exec`、`file.*`、`doc.*`、`machine.*`、`templates.*`。odela 不读屏幕、不等待终端输出、不读写远端文件、不管理其他机器。

协议客户端实现：

- 请求连接：单个持久 `hc connect` 进程，NDJSON `id` 关联，`pending` map + 并发安全写出；每个请求带 ctx/超时；子进程退出使所有 pending 失败并按指数退避（100ms→2s）重连；`Close` 关闭 stdin + kill + `Wait`，无常驻孤儿（`internal/hc/request_conn.go`）。
- 事件连接：与请求连接分离的持久 `hc connect`，带 `events.subscribe` 快照/事件解析与心跳看门狗（`internal/hc/events.go`）。
- 真实 hc 事件原始 payload 存于 `internal/hc/testdata/real_events.ndjson`（`created`/`status`/`finished`/`removed` 等），由 `internal/hc/events_test.go` 与 `internal/service` 对齐测试校验。

## Bot 规则与状态

- 首启自动创建默认 Bot **`odela`**：id/name `odela`、颜色 `#3ecf9a`、avatar 按 id 派生（`blob-4`）、workspace `<workspace-root>/odela`、agent `pi`；不保留旧 `default` 兼容。启动对账确保 `odela` 存在，用官方 `terminal.list` 查存活终端，不存活则 `terminal.run` 重拉并更新 `meta.json.terminal_ref`；同时确保每个 Bot 的 `read.json` 并做附件启动 GC（清 `.staging-*` 与 >24h 未引用孤儿）。
- 新建：名字小写 `[a-z0-9][a-z0-9_-]{0,31}`（同时作 hc 终端名与目录名，禁路径穿越）；省略时随机；重名追加 `-2`、`-3`…（截断后仍合法）；颜色 `#rrggbb`，默认从调色板选未用色；`avatar` 可选 `blob-0`..`blob-4`（省略按新 id FNV-1a 派生）。目录 `<workspace-root>/<name>`。
- 编辑：`bots.update` 只原子改 `meta.name/color/avatar`，`id/workspace/terminal_ref/agent/created_at` 不变、不搬目录/不重启终端（对账重拉用 workspace basename 作 hc 终端名以保持稳定）；改名需唯一（冲突 `-32602`，不自动后缀），推送 `bot.updated`。
- `bots.suggest` 用同一套规则，无副作用（不写盘、不建目录、不调 hc）。
- Bot 引用：所有 `{id}`/`{botId}` 接受 Bot id 或唯一 name；先 id 后 name；非法/歧义 `invalid_params`（`-32602`），不存在 `bot_not_found`（`-32001`）。
- 状态：事件驱动，只映射官方 `events.subscribe` 快照/`status` 事件中的 OSC 7501 五态（`idle`/`working`/`done`/`blocked`/`error`）；无状态/无报告为 `status:null` + `reason`（`no_status` / `terminal_missing`），不设第六态；不轮询；仅在变化时推 `bot.status`（启动/快照先 seed 缓存，避免首连伪变化）。
- 删除：`terminal.kill` → `terminal.rm` → 删 `bots/<id>/` → 删 workspace（仅当位于 workspace 根内）。`hc` 清理失败不阻止本地删除。
- 未读：`read.json` 独立存储（`last_read_message_id`/`updated_at`）；旧 Bot 无文件或损坏按「历史已读」初始化到最后一条消息；`unread_count` 只计游标之后 `role=bot`（含 question，不含 user/system）；`messages.markRead` 只前进/幂等（省略=最新，未知消息 `-32002`），变化时推 `bot.unread`；bot 新消息按 `message.created` → `bot.unread` 顺序。
- 附件：`attachments.import` 仅本机 socket，校验绝对路径/Lstat 普通非符号链接/1..20MiB、按内容嗅探白名单（png/jpeg/gif/webp/pdf/plain/markdown/json/csv；拒 SVG/HTML/JS/可执行/压缩包）、清洗 basename、staging 目录 + rename 原子写入 `attachments/<id>/{meta.json,blob}`（含 sha256，不存/不日志来源路径）；`attachments.read` 分块 base64（默认 512KiB、最大 1MiB）；`attachments.discard` 仅未引用可删（已引用 `-32014`）；消息方法 `attachments?: string[]`（≤10、唯一、属于该 Bot），纯附件时 `text` 可空（`askUser` 仍必填）；`sendToBot`/`answer` 投递文本追加 `[附件] <name> → <abs blob path>`（wire 不返回宿主路径）。
- 搜索/上下文：`search.query` 大小写不敏感字面子串扫描 Bot name 与消息 text（所有 role），bots 最多 20、messages 按 ts desc（同 ts 按 bot 顺序/id）默认 50/上限 100，snippet ≤120 字符折叠空白带省略号；`messages.context` 返回包含目标的连续窗口（默认 100/1..200）。
- 存储：daemon 单写者；`meta.json`/`config.json`/`read.json` 临时文件 + `rename` 原子写；`messages.jsonl` 追加，`messages.answer` 原子重写标记 `answered=true`；读取跳过损坏行并保留原始行；`question` 缺 `answered` 按 `false` 输出；附件目录原子落盘、删除 Bot 一并删除。

## 验证

```sh
cd apps/core
go vet ./...
go test ./...
```

- 每个包均有测试：`store`（read.json 迁移/损坏、附件存储/分块/丢弃/GC、JSONL 附件与空 text 规则）/`model`（契约 examples/schema 对齐、avatar 向量、事件序列化）/`hc`（持久单连接/并发乱序 id/超时/子进程退出重连/blocked data.kind/events 快照与心跳/真实事件 fixture）/`service`（头像/编辑/重名冲突、未读/标读/事件顺序、附件嗅探/导入/读取/投递/错误码/GC、搜索/上下文/snippet/性能基线、慢 hc 隔离与超时、真实 fixture、Init 对账/list 失败跳过）/`hub`/`rpc`/`socket`/`hidewindow`/`fakehc`/`cmd/odelad`/`daemon`（fake hc JSON-RPC 端到端含未读/附件投递/update/search/context/事件、重启对账、单实例锁、路径安全、损坏 JSONL）。
- Windows 子进程隐藏：全部 `exec.Cmd` 经 `internal/hidewindow`；测试不会弹出可见窗口/控制台。

真实 `hc` + `pi` 冒烟（需本机 `hc` 与 `pi`，创建并清理无窗口 headless 终端，会真实启动/结束临时 pi 终端）：

```sh
cd apps/core
ODELA_REAL_HC_SMOKE=1 go test ./internal/hc -run TestRealHCSmoke -v
ODELA_REAL_HC_SMOKE=1 go test ./internal/daemon -run TestRealDaemonSmoke -v
```

覆盖：`terminal.run` env 注入与 argv 不变、pi 终端 `status.app=pi`/OSC 7501 状态、`terminal.send` 多行与含连字符文本、daemon RPC askUser/answer 事件链路、终端清理（Kill 后确认 finished 再 rm）且无残留。

架构见 [`docs/tech-design.md`](../../docs/tech-design.md)，设计见 [`docs/plans/odela-tech-design.md`](../../docs/plans/odela-tech-design.md)，契约见 [`contracts/README.md`](../../contracts/README.md)。
