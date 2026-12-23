# 架构

本页是架构摘要；详细设计、API、存储与协议评估见 [`plans/odela-tech-design.md`](plans/odela-tech-design.md)。

## 组成

| 层 | 位置 | 说明 |
| --- | --- | --- |
| core | `apps/core` | Go module；`cmd/odelad` 本地 daemon：Bot 注册表、JSONL 时间线、`hc` 集成、本地 socket 服务端 |
| cli | `apps/cli` | Go module；`cmd/odela`：CLI 子命令 + `odela mcp`（stdio MCP bridge） |
| desktop | `apps/desktop` | Electron + React + TypeScript；main 持有 daemon socket，preload 窄 IPC，renderer 纯 UI |
| mobile | `apps/mobile` | 占位；后续 Swift 原生 |
| relay | `apps/relay` | 占位；后续 odela-relay |
| contracts | `contracts/` | JSON-RPC 方法、事件、消息行/meta 存储格式契约与 examples |

## 数据流

```txt
Desktop（Electron main + React renderer） ─┐
CLI（odela ...） ──────────────────────────┤  本地 socket + JSON-RPC 2.0 + NDJSON 事件流
Agent 侧 odela MCP（odela mcp） ───────────┤
                                           ▼
                                    odela daemon（odelad）
                                    ├─ ~/.odela/：config.json + bots/<id>/{meta.json,messages.jsonl}
                                    └─ hc 官方 API（`hc connect` JSON-RPC）→ herdr-core → Bot 常驻终端（默认 agent：pi）
```

- 用户消息由 daemon 写时间线并 `hc send` 给 Bot 的 leader；Bot 反馈/提问经 odela MCP/skill 写回时间线并推送客户端。
- 桌面关闭即退出 desktop 进程；daemon 与 Bot 终端继续运行。
- `apps/core`、`apps/cli` 各自独立 Go module，不跨 app 引用 Go 源码；交互只走本地 socket。
- 跨端类型与存储格式以 `contracts/` 为单一事实源（`openrpc.json` OpenRPC 1.3 + `schemas/` JSON Schema 2020-12 + `meta/` 官方 meta 存档，Ajv/check-contracts 校验）；M1 不做代码生成，Go 与 desktop `shared` 类型手工维护并用对齐测试校验。

## 约束与选型

- Go 1.27.4、无 cgo；Node 22.12+；pnpm 11；Electron 45；`just check` 唯一门禁。
- desktop UI 栈见 [`decisions/0025-desktop-ui-stack.md`](decisions/0025-desktop-ui-stack.md)：Electron + React + TS + Tailwind 4 + shadcn/ui（Radix）+ AI Elements patterns + Lucide；不采用 CopilotKit/AG-UI。
- 组件来源与受保护目录规则见 [`design/component-policy.md`](design/component-policy.md)；UI/UX 门禁见 [`design/ui-ux-standard.md`](design/ui-ux-standard.md)。
- 与 herdr-core 只通过官方 `hc` API 集成（`hc connect` JSON-RPC：`terminal.run/send/get/list/kill/rm` + `events.subscribe`）；不解析 CLI/终端输出、不存 agent 会话。
- 打包：M1 产出三平台安装包版本 **0.1.74**，**无应用内自动更新**。

## 未定

- daemon 开机自启各平台实现与 socket 路径规范细节。
- `messages.answer` 与 `send_to_bot` 的最终签名细节（以 `contracts/openrpc.json` 为准）。
- odela-relay 协议与 iOS 客户端（后续里程碑）。
- 桌面签名/公证（不在 M1）；后续版本升级方式（M1 无应用内自动更新）。

未定项定了先写 ADR，再更新本页与相关设计文档。
