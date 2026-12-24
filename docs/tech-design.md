# 架构

本页是架构摘要；详细设计、API、存储与协议评估见 [`plans/odela-tech-design.md`](plans/odela-tech-design.md)。

## 组成

| 层 | 位置 | 说明 |
| --- | --- | --- |
| core | `apps/core` | Go module；`cmd/odelad` 本地 daemon：Bot 注册表、JSONL 时间线、`hc` 集成、本地 socket 服务端 |
| cli | `apps/cli` | Go module；`cmd/odela`：CLI 子命令 + `odela mcp`（stdio MCP bridge） |
| desktop | `apps/desktop` | Electron + React + TypeScript；main 持有 daemon socket，preload 窄 IPC，renderer 纯 UI；含 herdr-app 可选集成（main） |
| mobile | `apps/mobile` | 占位；本轮不建工程，后续未排期（原生 Swift） |
| relay | `apps/relay` | 占位；本轮不建工程，后续未排期（odela-relay） |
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
- 应用内自动更新（ADR-0026）：启用 electron-updater，更新源 `publish: github suj1e/odela-releases`（公开 Release 资产 `latest*.yml`/blockmap/mac zip + 随包 `resources/app-update.yml`）；`autoDownload = !manualRequired`（Windows/Linux 自动静默下载；macOS ad-hoc `manual-required` 不自动下载，提示前往下载页 `https://github.com/suj1e/odela-releases/releases/latest`）；`autoInstallOnAppQuit = false`；所有平台 `disableDifferentialDownload = true`（blockmap 仍生成上传）；状态 `disabled/idle/checking/not-available/available/downloading/downloaded/manual-required/error`；开发/未打包态为 `disabled`；版本从 **v0.1.75** 起（`v0.1.74` tag 冻结未发布、不含 updater）。
- herdr-app 集成（可选，默认开启；ADR-0028 §7）：desktop main 仅调用官方 `herdr-app` CLI（`ls`、`do space.new/space.select/tab.select/tab.close/terminal.keep/terminal.park`，不碰内部文件/socket），把 Bot 终端（`terminal_ref`）以 tab 放入专用 space `odela bots`（folder=`workspaceRoot`）；操作前记录 active space/tab 并在完成后（含失败）尝试恢复；启用同步仅 park 本会话 owned/迁移的 Bot 终端；关闭状态启动/同步时只读 `ls` 定位专用 space，park 其中匹配当前 Bot `terminal_ref`/终端名或 owned 的终端（保留 space，不动其它 space/tab/终端）；herdr-app 不可用/失败/输出无法解析时静默降级并上报真实状态（`idle/synced/disabled/unavailable/error`）；偏好 `preferences.json` 第 5 字段 `showBotInHerdrApp` 默认 `true`（Settings 可关闭）；不新增 daemon 契约。

## 未定

- daemon 开机自启各平台实现与 socket 路径规范细节。
- odela-relay 协议与 iOS 客户端（移出本轮，后续未排期；ADR-0027 暂缓）。
- 桌面签名/公证与升级签名限制（M1 之外）；自动更新按 ADR-0026 启用（macOS 正式应用内安装待 Developer ID 签名 + 公证；当前 ad-hoc 走 `manual-required` 前往下载页）。

未定项定了先写 ADR，再更新本页与相关设计文档。
