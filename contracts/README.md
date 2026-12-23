# contracts

odela 的协议与存储契约单一事实源；T1 随 daemon 与 CLI 骨架重建初版。

## 目标内容

- 本地 socket JSON-RPC 2.0 方法与错误码（`bots.*`、`messages.*`、`events.subscribe`）。
- NDJSON 事件流（`message.created`、`bot.created`、`bot.deleted`、`bot.status`）。
- 存储格式：`~/.odela/bots/<bot-id>/meta.json` 与 `messages.jsonl` 消息行 schema + examples。

## 约束

- M1 不做代码生成：Go 与 desktop `shared` 类型手工维护，并用对齐测试保证与契约一致。
- 改接口、事件、错误码必须同 PR 更新本目录与相关文档。
- 状态：占位；T1 重建具体 schema 与 examples。

设计见 [`docs/plans/odela-tech-design.md`](../docs/plans/odela-tech-design.md) 第 2 节。
