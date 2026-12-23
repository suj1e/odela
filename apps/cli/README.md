# cli

`odela` CLI 与 `odela mcp`（stdio MCP server）：只做参数/协议转换，业务状态在 daemon。

- 状态：占位；T1 重建 Go module（`go 1.27.4`，无 cgo）。
- 目标结构：`cmd/odela`。
- 目标子命令：`bots ls|new|rm`、`send`、`messages`、`mcp`；只调本地 socket JSON-RPC；daemon 未运行时可拉起。

设计见 [`docs/plans/odela-tech-design.md`](../../docs/plans/odela-tech-design.md) 第 4 节，契约见 [`contracts/README.md`](../../contracts/README.md)。
