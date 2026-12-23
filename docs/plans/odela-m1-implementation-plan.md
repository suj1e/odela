# odela M1 实施计划（桌面核心）

状态：实施计划草案，待用户批准后执行。需求见 [`refactor-product-requirements.md`](refactor-product-requirements.md)，技术设计见 [`odela-tech-design.md`](odela-tech-design.md)。

## 1. 原则与已定决策

- **原地重构，直接删旧，不做兼容/共存/shim**。旧 odela 代码在 `main`（v0.1.73）保留，需要时查 git 历史；本分支不保留旧运行时、旧配置、旧协议。
- **新结构按新 odela 建立**（见第 3 节）。
- 唯一门禁仍是 `just check`，随重构更新为检验新产品事实。
- 只改文档阶段不 commit；删除与实现动作在用户批准本计划后进行。
- AG-UI 评估：**M1 不采用**，只借鉴 interrupt/技法与消息标识；详见 [`odela-tech-design.md`](odela-tech-design.md) 第 6 节。

## 2. 删除清单与顺序（先列清单，批准后再动）

### 2.1 删除顺序

1. 确认新文档落盘（本计划 + 需求 + 技术设计），在新分支上工作。
2. 删除旧应用目录（全部替换为新结构时再建）。
3. 删除旧协议与旧脚本中不再服务的部分，重写 `justfile`。
4. 重写根文档（README/AGENTS/DEVELOPMENT）、`docs/` 中旧产品文档，清理 `docs/README.md` 索引。
5. 脚手架落地，跑通新 `just check`。

### 2.2 待删清单（保留顶层目录骨架，删旧内容后重建）

| 路径 | 处理 | 理由 |
| --- | --- | --- |
| `apps/core/` | **保留目录**，删内部旧代码（Pi adapter/session/control 实现与旧 go.mod 依赖） | 重建为新 Go daemon 模块（`cmd/odelad` + `internal/*`） |
| `apps/cli/` | **保留目录**，删内部旧代码 | 重建为新 Go CLI 模块（`cmd/odela`：CLI 子命令 + `odela mcp`） |
| `apps/desktop/` | **保留目录**，删旧实现（shell/panes/session UI 与旧 contracts 生成类型），保留/重建 Electron 脚手架 | 按原型重建 Electron + React + TS |
| `apps/mobile/` | **保留目录**，删内部旧实现，只留 `README.md` 占位 | 后续里程碑（原生 Swift）重建 |
| `apps/relay/` | **保留目录**，删内部旧实现，只留 `README.md` 占位 | 后续里程碑 odela-relay 重建 |
| `contracts/` | **保留目录**，删旧 OpenAPI/Schema/生成类型，重建为新契约 | 新 JSON-RPC 方法、事件、消息行/meta 存储格式契约 |
| `docs/subsystems/`、`docs/milestones/`、`docs/design/` | 删或重写（M1 先删） | 描述旧产品（panes、Pi adapter、移动端、组件/pane 设计系统）；保留并重写 `docs/design/component-policy.md` 与 `docs/design/ui-ux-standard.md`（去 Pi/旧 pane/session 条款，保留组件来源、受保护目录与 hash 校验、通用 UI/UX 门禁） |
| `docs/plans/pi-native-ade.md`、`pi-extension-ui-checklist.md`、`pi-rpc-ui-test.md`、`mobile-rewrite.md` | 删 | 旧产品计划，已不服务 |
| `docs/decisions/`（0015/0017/0023/0024 等） | 视需要保留少量仍有约束力的，其余删 | 避免旧结论误导；历史在 git |
| `docs/scope.md`、`docs/roadmap.md`、`docs/tech-design.md`、`docs/status.md` | 重写为新 odela 版本 | 旧事实全部失效 |
| `scripts/check-contracts.mjs`、`contracts.mjs`、`check-capabilities.mjs`、`check-surfaces.mjs`、`check-retired-desktop.mjs`、`check-components.mjs`、`check-doc-state.mjs` 中旧断言、`check-docs.mjs` 旧必需文件清单 | 删/重写 | 旧产品事实校验；保留/重写为新产品可机检项 |
| `build/`（若存在） | 删 | 旧构建产物 |
| `.github/` 工作流中旧 app 构建/发布步骤 | 重写 | 后续再接新版 |

### 2.3 保留/暂留

- `docs/coding-standard.md`（新结构仍遵循；去除旧 pane/harness 章节中不再适用的条目）
- `docs/design/component-policy.md`、`docs/design/ui-ux-standard.md`（重写去旧条款；保留组件来源顺序/受保护目录/hash 校验与通用 UI/UX 门禁）
- `docs/release.md`、`docs/runbooks/`（发布与回滚规则，按新结构后续更新）
- `docs/design/ui-ux-standard.md` 中通用 UI/UX 门禁（可选，按需精简）
- `prototype/odela-desktop/`（M1 期间作为桌面视觉/交互基准，不进产品包；收尾时再定去留）
- `LESSONS.md`、`REVIEW.md`、`CONTRIBUTING.md`（流程依据，保留）

## 3. 新结构（目标）

```txt
apps/
  core/            # Go module：daemon（cmd/odelad + internal/*）
  cli/             # Go module：odela CLI + odela mcp（cmd/odela）
  desktop/         # Electron + React + TypeScript + Tailwind/shadcn
    src/main/      # 窗口、daemon socket 客户端、IPC
    src/preload/   # contextBridge 窄接口
    src/renderer/  # React UI（按 prototype/odela-desktop 布局）
    src/shared/    # 前后端共享类型/常量
  mobile/          # 占位 README（后续 Swift）
  relay/           # 占位 README（后续 odela-relay）
contracts/         # 新契约：JSON-RPC 方法、事件、消息行/meta 存储格式 + examples
  README.md
  jsonrpc.md / *.schema.json
  examples/
prototype/         # 仅参考
```

- `apps/core`、`apps/cli` 各自独立 Go module（`go 1.27.4`，无 cgo），不跨 app 引用 Go 源码；交互只走本地 socket JSON-RPC。
- `apps/mobile`、`apps/relay` 本轮只保留目录与 README 占位，不建工程。
- `contracts/` 保留并重写为新协议/存储契约，Go 与 desktop `shared` 类型按它对齐（M1 不做代码生成，用手工类型 + 对齐测试）。
- desktop 按原型重建，但遵循 `docs/coding-standard.md`：renderer 不碰 Node/Electron API，经 preload 通信；main 持有 daemon socket。

## 4. 实施步骤与每步验收

### T0 清理与门禁

- 执行第 2 节删除清单；重写 `justfile`（保留唯一入口 `just check`，新增 `build`、`dev-daemon`、`dev-desktop`、`test`、`e2e-m1`、`smoke-desktop`）。
- 重写 `scripts/check-docs.mjs`、`check-layout.mjs`、`check-go.mjs` 到新结构（必需文件、行数、垃圾场目录、Go vet/test）；删除旧 checks。
- 更新 `docs/README.md`、根 README、AGENTS.md、DEVELOPMENT.md 到新事实。
- **验收**：`just check` 在只有文档/空结构时跑通；`just --list` 列出新 recipe。

### T1 Go 模块骨架（apps/core + apps/cli）

- `apps/core` 新 module：`cmd/odelad` daemon 入口；数据目录 `~/.odela/`（跨平台用户数据目录）、`config.json`；单实例锁；`log/slog` 日志；本地 socket 路径规范（Unix socket / Windows named pipe，可被 `ODELA_SOCKET` 覆盖）。
- `apps/cli` 新 module：`cmd/odela` 子命令入口：`bots ls/new/rm`、`send`、`messages`、`mcp`；只调本地 socket；daemon 未运行时可拉起。
- `contracts/` 初版：JSON-RPC 方法、事件、消息行/meta 存储格式 schema + examples。
- **验收**：`odelad` 启动 daemon；`odela bots ls` 返回空列表 JSON；Go 单测通过。

### T2 Bot 注册表 + JSONL 存储

- `meta.json`（原子写）与 `messages.jsonl`（追加）；随机名字池与配色；目录 `~/odela-workspace/<名字>` 校验与重名后缀；首启创建 `default` Bot。
- 消息模型：`id/ts/role/kind(text|question)/text/options?/answered?`。
- **验收**：Go 单测覆盖读写、损坏文件容错、重名、问题回答；`odela bots ls` 可见 `default` Bot。

### T3 hc 集成 + JSON-RPC/NDJSON

- `hc` 调用封装：`run --bg`（取终端地址）、`send`、`get`（状态）、`kill`/`rm`；注入 `ODELA_BOT_ID`、`ODELA_SOCKET`；daemon 启动对账与重拉；`hc send` 失败转可见系统消息。
- 本地 socket JSON-RPC 2.0 服务端：`bots.list/get/create/delete`、`messages.list/sendToBot/sendToUser/askUser/answer`、`events.subscribe`（NDJSON）。
- CLI 全命令对接；用 fake `hc`（测试桩）跑 e2e。
- **验收**：fake `hc` 下跑通 创建→拉起→发消息→收事件→提问回答→删除；真实本机 `hc` 冒烟通过。

### T4 MCP + skill

- `odela mcp`（`apps/cli`）：stdio MCP server，8 个工具（`list_bots`、`get_bot`、`create_bot`、`delete_bot`、`get_messages`、`send_to_bot`、`send_to_user`、`ask_user`）转调 daemon；`ODELA_BOT_ID` 自动归属 Bot。
- skill 文档初版（说明 agent 如何用 odela MCP/CLI 回报用户、提问）。
- **验收**：MCP 客户端脚本调通全部工具；fake agent 闭环：发消息 → agent 调 `send_to_user`/`ask_user` → 用户回答回流。

### T5 Desktop（Electron + React + Tailwind + shadcn/ui + AI Elements）

- 脚手架：Electron main + preload + React renderer + Tailwind CSS 4；初始化 shadcn/ui（Radix，preset `radix-vega`）与 AI Elements 依赖的 shadcn 基础组件，Lucide 图标；重建 `components.lock.json` 与 hash 校验脚本；不采用 CopilotKit/AG-UI（ADR-0025）。
- main 持 daemon socket（JSON-RPC + 事件流）、断线重连；preload 暴露窄 IPC。
- UI 按原型布局与交互用 shadcn/AI Elements 组合实现：侧栏（搜索、新建、Bot 列表摘要、删除、设置）、对话流（日期分隔、气泡、QuestionCard）、Composer（`+` 占位）、新建 Bot 弹窗（随机名/配色+改+目录预览）、删除确认、设置弹窗；不搬原型手写 CSS，颜色/间距/圆角走 Tailwind token。
- typing/working 由 `bot.status`（hc 状态）驱动；不保留原型演示逻辑。
- **验收**：`just dev-desktop` 走查；typecheck + vitest + 组件 hash 校验通过；`just smoke-desktop` 生成截图。

### T6 真实端到端验收（M1 出口）

逐条过需求文档 8 条验收：真实 `hc` + 本机 pi：启动 daemon → default Bot 起来 → 桌面对话 → sender 经 odela MCP 回复/提问 → 回答回 leader → 新建/删除 Bot（终端/记录/目录清掉）→ 关桌面重开历史在 → CLI/MCP 无界面可用；全程 odela 不解析终端输出。
- 用 `just e2e-m1`（脚本化可跑部分）+ 一份手测清单记录真实 hc/pi 项。

## 5. 工程约束

- Go 1.27.4、无 cgo；Node 22.12+；pnpm 11；Electron 45；`just check` 唯一门禁。
- 测试：Go 单测 + fake `hc` e2e；desktop typecheck + vitest；`just check` 不依赖真实模型/真实 hc。
- 新增依赖须说明理由；Go 优先标准库；desktop 遵循 `docs/coding-standard.md`（Electron/React 官方能力、shadcn/ui + Radix、Tailwind token）。
- 文件行数/垃圾场目录等布局门禁继续生效（300 行软限、500 硬限）。
- 不手改生成代码；M1 暂不做协议代码生成。

## 6. 风险与未决

- **门禁/文档重写范围**：旧 `scripts/` 与 docs 断言量大，T0 可能工作量不小；先按删除清单落地，跑到绿。
- **真实 agent 侧约定**：sender 行为依赖用户给 agent 配好的 odela skill/MCP；M1 需提供 skill 文档与最小行为约定，否则 T6 要手工配置。
- **`hc send` 在 blocked 状态会拒绝**：要明确处理（失败写入可见系统消息，必要时引导用户用 `--force`/接管）。
- **Desktop UI 基线**：已提议采用 Electron + React + TS + Tailwind + shadcn/ui + AI Elements，不用 CopilotKit、不搬原型手写 CSS（ADR-0025，待用户确认）。
- **协议单一事实源**：`contracts/` 重写为 JSON-RPC/事件/存储契约；M1 由 Go + desktop shared 类型手工维护 + 对齐测试，不做旧式代码生成。
- **表单/组件源**：按 `component-policy` 重写版执行：AI Elements → shadcn/ui → Lucide；受保护组件目录与 `components.lock.json` hash 校验重建到新 desktop。
- 未决：daemon 开机自启各平台实现；头像 blob 规则；desktop 打包/签名（不在 M1）；`messages.answer` 与 `send_to_bot` 的最终签名。
- AG-UI：M1 不采用；复审条件见技术设计第 6 节。
