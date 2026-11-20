# M1 执行方案

目标：0.1.0 本地桌面核心。协议先行，子代理并行，一个集成 owner 负责最后拼装。

## 原则

- **协议先行**：`contracts/workspace` 与 `contracts/control` 的 v1 先冻结，再写 feature 代码。
- **一个 slice 一个 owner**：每个子代理只改自己的目录；共享文件只有集成 owner 改。
- **fake 先行**：core 用 fake harness，desktop 用 fake client，互不等待真实 OMP/Pi。
- **窄测试**：子代理只跑本 slice 的测试；全量构建、打包、E2E 由集成 owner 最后一次跑。
- **没有验收不算完成**：每个 slice 在任务里写清可观察结果。

## Wave 0：协议与骨架

| 任务 | 拥有 | 交付 |
| --- | --- | --- |
| contracts | `contracts/`、`apps/core/internal/protocol/` | workspace/control schema、生成类型、fixtures |
| core skeleton | `apps/core/cmd/`、`internal/harness/adapter.go`、`ndjson/`、`fake/`、`session/`、`transport/` | 可启动的 core、fake harness 往返、session/transport 接口 |
| desktop skeleton | `apps/desktop/main.go`、`internal/shell/`、`internal/client/` | 三栏壳、pane 接口、fake client、`--skills` 骨架 |

依赖：contracts 先冻结；core/desktop skeleton 只在接口层并行。

出口：skeleton 能 `go test ./...`；fake harness + fake client 跑通一个 turn 的事件流。

## Wave 1：并行 feature slices

| Slice | 拥有 | 验收 |
| --- | --- | --- |
| OMP adapter | `apps/core/internal/harness/omp/` | prompt、流式、工具、审批、abort、resume；真实 OMP smoke |
| desktop shell + chat | `apps/desktop/internal/shell/`、`internal/panes/chat/` | fake 事件下完成会话、流式、审批、恢复 |
| browser pane | `apps/desktop/internal/panes/browser/` | 多标签、历史、下载、查找、缩放；untrusted 页面 |
| files pane | `apps/desktop/internal/panes/files/` | 树、编辑、保存、diff、branches；保存失败可读 |
| terminal pane | `apps/desktop/internal/panes/terminal/` | shell、cwd、resize、退出清理 |

并行前提：Wave 0 的 shell/pane 接口与 workspace 契约已冻结；任何契约变化由 contracts owner 改。

## Wave 2：接线

| 任务 | 拥有 | 验收 |
| --- | --- | --- |
| CLI control | `apps/desktop/internal/control/`、命令解析 | `--skills`、pane/browser/files 命令、socket/token、错误码 |
| Pi adapter | `apps/core/internal/harness/pi/` | 与 OMP 同一套 conformance |
| integration + E2E | `go.work`、CI、`test/e2e/` | OMP/Pi 各一次会话；CLI 控制 browser/files；崩溃/重连 |

## Wave 3：发布硬化

- 三平台未签名安装包；安装说明写清 macOS Gatekeeper / Windows SmartScreen。
- 崩溃恢复、升级覆盖、日志与支持包。
- 全量 `just check`、conformance、真机 smoke；只由集成 owner 跑。

## 子代理规则

- 每个任务给：目标、拥有目录、不可改文件、接口签名、验收命令。
- 不跨 slice import；共享逻辑先上移到 `workspace/` 或 `shell/`，由 owner 改。
- 子代理不跑全量构建、不改 `contracts/`、不改根 `go.work`、不提交。
- 集成 owner 负责合并顺序：contracts → core skeleton → shell → panes → CLI → Pi → release。
