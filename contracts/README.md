# contracts

odela 的协议与存储契约单一事实源。M1 不做代码生成：Go（`apps/core`、`apps/cli`）与 desktop `shared` 类型手工按本目录对齐，并用对齐测试校验（如 `apps/core/internal/model/contracts_test.go`、`apps/cli/internal/daemontest/contracts_test.go`）。改接口、事件、错误码或存储格式必须同 PR 更新本目录、实现与相关文档。

## 目录

- [`openrpc.json`](openrpc.json)：canonical 机器可读契约，标准 OpenRPC 1.3.2（`paramStructure: "by-name"`）：19 个方法（含 `messages.markRead`、`messages.context`、`bots.update`、`search.query`、`attachments.import/read/discard`）、参数/结果 schema 引用、18 个错误码（`components.errors`，含 `-32010`..`-32015` 附件错误）与 6 种事件扩展（`x-odela-events`）。
- [`schemas/`](schemas/)：标准 JSON Schema 2020-12：`primitives`、`config`、`meta`、`message`、`messages`、`bot`、`events`、`jsonrpc`、`attachment`、`read`。`$id` 使用 URN（`urn:odela:contracts:schemas:<file>`，不绑定任何域名），OpenRPC `components.schemas` 通过 `$ref` 引用同一份 schema，不保留第二套定义。
- [`meta/`](meta/)：原样存档的官方 meta-schema（不手改）：
  - `openrpc-1.3-meta-schema.json`：来源 <https://meta.open-rpc.org/>（OpenRPC 官方 meta-schema，支持到 OpenRPC 1.3.2，对应 npm `@open-rpc/meta-schema@1.14.9`），许可证 Apache-2.0（<https://github.com/open-rpc/meta-schema>）。
  - `json-schema-meta-schema.json`：来源 <https://meta.json-schema.tools/>（OpenRPC meta-schema 的 `JSONSchema` 引用目标，对应 npm `@json-schema-tools/meta-schema@1.8.3`），许可证 Apache-2.0（<https://github.com/json-schema-tools/meta-schema>）。
  - `2020-12/schema.json` 与 `2020-12/meta/*.json`：来源 <https://json-schema.org/draft/2020-12/schema> 及其 vocabulary meta-schemas（JSON Schema 2020-12 官方 meta-schema），许可证 BSD-3-Clause（<https://github.com/json-schema-org/json-schema-spec>）。
- [`jsonrpc.md`](jsonrpc.md)：本地 socket JSON-RPC 2.0 方法、参数、结果与错误码（人类可读，与 `openrpc.json` 一致）。
- [`events.md`](events.md)：`events.subscribe` 之后的 NDJSON 事件流（与 `schemas/events.schema.json` 一致）。
- [`storage.md`](storage.md)：`~/.odela/` 下 `config.json`、`meta.json`、`read.json`、`messages.jsonl`、`attachments/<attachment-id>/{meta.json,blob}` 的存储格式（与 `schemas/*.schema.json` 一致）。
- [`examples/`](examples/)：与环境无关的 JSON / JSONL / NDJSON 样例；全部由 `schemas/` 校验。

## 机器可读契约

- `openrpc.json` 是方法与错误码的单一事实源；JSON Schema 2020-12 文件在 `schemas/`，`openrpc.json` 的 `components.schemas` 只通过 `$ref` 引用它们。
- OpenRPC 没有通知/服务端推送的原生模型，因此事件用 `openrpc.json` 的 `x-odela-events` 扩展声明，事件对象 schema 在 `schemas/events.schema.json`；存储布局在 `x-odela-storage` 指向对应 schema。
- 校验入口：`node scripts/check-contracts.mjs`（即 `just check-contracts`；使用 `apps/desktop` devDependencies 中的 Ajv 8 + ajv-formats）。脚本实际加载 `meta/` 中的官方存档：用 OpenRPC meta-schema 校验 `openrpc.json`，用 2020-12 官方 meta-schema 校验 `schemas/*.schema.json`，再编译 schema 对 `examples/` 全量校验（含 JSON-RPC 请求参数与结果对齐 OpenRPC 方法 schema）。失败时退出码非 0。
- 新增依赖理由：Ajv 是成熟 JSON Schema 校验器，`ajv-formats` 提供 `date-time` 等标准 format；不手写 validator。

## 传输

- 客户端（CLI/MCP、桌面 main、外部 agent）只连 daemon 的本地 socket，不直接读写存储文件；daemon 是存储唯一写者。
- 所有消息按行编码（NDJSON）：一行一个 JSON 对象，UTF-8，以 `\n` 结尾；对象内部不换行。
  - 请求/响应：JSON-RPC 2.0，见 [`jsonrpc.md`](jsonrpc.md)。
  - 事件：订阅后由 daemon 主动推送的事件对象，以 `type` 字段区分，见 [`events.md`](events.md)。
- 同一连接可以连续发多个 JSON-RPC 请求；响应**不保证**按请求顺序返回，必须按 `id` 匹配。每个请求必须带 `id`（本协议不使用 JSON-RPC notification）。
- `events.subscribe` 成功后，该连接继续收到无 `id` 的事件行。建议订阅连接与其他 RPC 连接分开，或按 `jsonrpc` 与 `type` 字段分发。

## 本地 socket 路径

| 平台 | 默认路径 |
| --- | --- |
| macOS / Linux | `<ODELA_HOME>/odela.sock`（`ODELA_HOME` 默认 `~/.odela`） |
| Windows | `\\.\pipe\odela` |

- `ODELA_SOCKET` 非空时覆盖默认路径：Unix 为 socket 文件路径，Windows 为 named pipe 路径。
- daemon 参数 `--socket` 优先于 `ODELA_SOCKET`；`--data-dir` 优先于 `ODELA_HOME`。
- daemon 注入给 Bot 终端的 `ODELA_SOCKET` 即上述最终路径；Bot 侧 CLI/MCP 直接使用它连回 daemon。

## 环境变量

| 变量 | 作用 |
| --- | --- |
| `ODELA_HOME` | daemon 数据目录，默认 `~/.odela`；可用 `--data-dir` 覆盖 |
| `ODELA_SOCKET` | 本地 socket 路径覆盖（Unix socket 文件 / Windows named pipe） |
| `ODELA_WORKSPACE_ROOT` | Bot 工作空间根目录，默认 `~/odela-workspace` |
| `ODELA_HC` | `hc` 可执行文件路径，默认 `hc`（可用 `--hc` 覆盖） |
| `ODELA_BOT_ID` | daemon 拉起 Bot 终端时注入；CLI/MCP 在调用 `messages.sendToUser`、`messages.askUser` 且未显式传 `botId` 时用它自动归属；MCP `get_messages` 省略 `bot` 时也按它归属 |

## 约定

- 时间戳 `ts` / `created_at`：RFC3339 UTC、毫秒精度，如 `2026-12-23T08:00:00.000Z`。
- 颜色：`#rrggbb` 小写十六进制；默认调色板为 `#3ecf9a`、`#9b5cf6`、`#ec4fa0`、`#3b82f6`、`#3fbf6f`、`#f97316`、`#f2c14e`、`#ef5f5f`。
- 默认 Bot：首启确保 `id`/`name` 均为 `odela`，`workspace` 为 `<ODELA_WORKSPACE_ROOT>/odela`，颜色 `#3ecf9a`；不保留旧的默认命名兼容。
- Bot 展示字段：`avatar`（`blob-0`..`blob-4`，旧 meta 缺省按 id FNV-1a 派生）、`unread_count`（游标后 `role=bot` 消息数，不含 user/system）、`last_read_message_id`（`read.json` 游标，可 `null`）。
- 附件：`Attachment {id,name,mime,size,sha256,kind}`（无主机/来源路径）；`Message.attachments?` ≤10 唯一附件 id 元数据；附件存储 `bots/<id>/attachments/<attachmentId>/{meta.json,blob}`；纯附件消息 `text` 可空（`askUser` 仍必须非空）；投递给 Bot 的 `hc terminal.send` 文本追加 `[附件] <name> → <abs blob path>` 行，wire 不返回路径。
- Bot 名字：小写 `a-z0-9_-`，首字符为字母或数字，1–32 字符（同时满足 `hc terminal.run` 名称约束与目录安全）；重名自动追加 `-2`、`-3`… 后缀。
- Bot 引用解析：协议里所有 `{id}` / `{botId}` 字段统一接受 **Bot id 或唯一 name**。解析顺序先按 id 精确匹配，再按 name 精确匹配；都找不到返回 `bot_not_found`（`-32001`）；格式非法或 name 命中多条（异常数据/歧义）返回 `invalid_params`（`-32602`）。解析由 daemon 统一完成。
- 与 herdr-core 只通过官方 `hc` API 集成：`hc connect` 的 JSON-RPC 2.0 方法 `terminal.run` / `terminal.send` / `terminal.get` / `terminal.kill` / `terminal.rm` / `terminal.list` 与 `events.subscribe`（schema 见 `hc schema`）。odela 不解析终端输出/屏幕、不存第二份 agent 会话或状态机。
- Bot 状态是事件驱动的：来自官方 `events.subscribe` 的终端快照与 `status` 通知中的 OSC 7501 `status.state`，取值只有 `idle` / `working` / `done` / `blocked` / `error` 五态；无状态报告或终端不可用时为 **null**（带 `reason`：`no_status` / `terminal_missing`），不是第六态；不轮询。界面只在 `working` 时显示 typing/working 指示。

设计背景见 [`docs/plans/odela-tech-design.md`](../docs/plans/odela-tech-design.md)。
