# core

odela 本地 daemon（二进制 `odelad`）：Bot 注册表、JSONL 消息时间线、`hc` CLI 集成、本地 socket JSON-RPC 服务端与 NDJSON 事件流。

- 状态：占位；T1 重建 Go module（`go 1.27.4`，无 cgo）。
- 目标结构：`cmd/odelad` + `internal/*`。
- 数据目录：`~/.odela/`（`config.json`、`bots/<bot-id>/meta.json`、`bots/<bot-id>/messages.jsonl`）。
- 只通过 `hc` CLI 集成 herdr-core；不解析终端输出、不存 agent 会话。

架构见 [`docs/tech-design.md`](../../docs/tech-design.md)，设计见 [`docs/plans/odela-tech-design.md`](../../docs/plans/odela-tech-design.md)，契约见 [`contracts/README.md`](../../contracts/README.md)。
