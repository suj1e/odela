# cli

`odela` CLI 与 `odela mcp`（stdio MCP server）：只做参数/协议转换，业务状态在 daemon。

- Go module（`go 1.27.4`，无 cgo，纯标准库）；入口 `cmd/odela`。
- 子命令：`bots ls|new|edit|suggest|rm`、`send <bot> [text] [--attach PATH]...`、`messages`、`read`、`search`、`config`、`mcp`；只调本地 socket JSON-RPC；daemon 未运行时可按需拉起 `odelad serve`。
- 附件：CLI `send --attach` 可重复（最多 10 个；纯附件时 text 可省）先调 `attachments.import` 再 `messages.sendToBot`，失败自动清理已导入附件；MCP `send_to_user` / `ask_user` 的 `attachments` 同样接受本机路径列表（≤10）并先 import。
- Bot 编辑：`odela bots edit <bot> --name/--color/--avatar blob-0..4`（调 `bots.update`）；未读：`odela read <bot> [--up-to MESSAGE_ID]`（`messages.markRead`）；搜索：`odela search <query> [--bot BOT] [--limit N]`（`search.query`）。
- 首启默认 Bot 的 id/name 均为 `odela`（工作目录 `~/odela-workspace/odela`）；例：`odela send odela "hi"`。
- 全局参数：`--socket PATH`、`--data-dir DIR`、`--version`、`--help`；环境变量 `ODELA_SOCKET`、`ODELA_HOME`、`ODELA_BOT_ID`。
- 默认 socket：Unix `<ODELA_HOME>/odela.sock`（默认 `~/.odela/odela.sock`），Windows `\\.\pipe\odela`。
- 调用超时默认 30s；`messages.sendToBot`/`messages.answer`/`attachments.import`/`attachments.discard` 使用 120s 长超时（覆盖 hc send 75s 与 20MiB 附件复制）。Windows named pipe 的 `SetDeadline` 为 no-op，以 ctx 取消/超时关闭连接兜底（CloseHandle 唤醒阻塞读）；Windows 真机路径由 `just e2e-m1` 覆盖。
- 错误输出带契约 `code` 与 `data.kind`（如 `-32010 attachment_not_found`、`-32602 invalid_params`）；退出码：0 成功、1 daemon/运行错误、2 用法错误。
- MCP 工具（8 个，`odela mcp`）：`list_bots`、`get_bot`、`create_bot`、`delete_bot`、`get_messages`、`send_to_bot`、`send_to_user`、`ask_user`；`send_to_user` / `ask_user` / `get_messages` 省略 `bot` 时按 `ODELA_BOT_ID` 自动归属。`create_bot` 支持可选 `avatar`；`send_to_user` / `ask_user` 支持可选 `attachments`（本机路径，≤10）；消息输出透传 `attachments` 等新字段。

## MCP 实现：官方 Go SDK

- 使用官方 [`github.com/modelcontextprotocol/go-sdk`](https://github.com/modelcontextprotocol/go-sdk) `v1.9.1`（其 `go.mod` 要求 Go ≥ 1.25，当前 Go 1.27.4 兼容）；stdio NDJSON 帧、`initialize` / `tools/list` / `tools/call` 协议与参数 JSON Schema 校验均由 SDK 负责，原手写协议栈已删除。
- 8 个工具的输入 schema 仍按 `contracts/` 字段显式写在 `internal/mcp/schema.go`，handler 用 SDK 泛型 `mcp.AddTool[In, any]` 做类型化参数与错误包装；`ODELA_BOT_ID` 缺省归属保持在 `internal/mcp/tools.go`。
- 依赖理由：MCP 协议/传输/校验属于框架已有基础能力，官方 SDK 已提供并随规范更新；新增的传递依赖（`github.com/google/jsonschema-go`、`segmentio/encoding`、`uritemplate`、`x/oauth2` 等）都来自该 SDK，没有另行引入三方库。
- skill 初版：`apps/cli/skill/odela/SKILL.md`。

## 构建与版本注入

版本号默认 `dev`，构建时通过 `-ldflags -X` 注入（同时用于 `odela --version` 与 MCP `serverInfo.version`）：

```bash
cd apps/cli
go build -ldflags "-X github.com/suj1e/odela/apps/cli/internal/version.Version=0.1.0" -o odela ./cmd/odela
```

## 测试

```bash
cd apps/cli
go vet ./... && go test ./...
```

设计见 [`docs/plans/odela-tech-design.md`](../../docs/plans/odela-tech-design.md) 第 2、4 节，契约见 [`contracts/README.md`](../../contracts/README.md)。
