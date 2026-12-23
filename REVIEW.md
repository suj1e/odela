# 评审

按顺序看，前一项不过就不往后走。

1. **正确性**：改的行为是否真的修好了问题；边界、失败路径、并发；不可逆操作（删除 Bot：停并移除 `hc` 终端 → 删记录目录 → 删 workspace）是否有确认与失败处理。
2. **范围**：diff 是否只含本任务文件；无关改动退回；范围变化是否先改 `docs/scope.md` / `docs/roadmap.md`，新增能力是否先写 ADR。旧运行时、旧配置、迁移 shim 不保留。
3. **职责与边界**：
   - 薄封装：不实现 agent 循环/模型推理/工具运行时、不做 harness adapter、不解析 herdr-core 或 agent 输出、不读终端屏幕、不存第二份 agent 会话。
   - Go：`apps/core`（`odelad` daemon）与 `apps/cli`（`odela` CLI + `odela mcp`）是两个 module，不跨 app 引用 Go 源码；传输、协议、领域、持久化是否分层；不重复实现标准库/已有依赖能力。
   - Desktop：`main` 持本地 socket 与窄 IPC；`preload` 只暴露窄 `contextBridge`；`renderer` 不碰 Node/Electron API；features 只做 composition/业务状态/布局。
   - 禁止 `utils` / `common` / `helpers` 垃圾场目录；一个文件一个职责。
4. **herdr-core 集成**：只走官方 `hc` API（`hc connect` JSON-RPC：`terminal.run/send/get/list/kill/rm` + `events.subscribe`）；不解析 CLI 文本输出、不直连 herdr-core 内部 socket/DB、不用 PowerShell 或额外 env 包装起 agent。
   - `terminal.run`：`argv` 直接 agent、`cwd` = `~/odela-workspace/<bot>`、`name` = Bot 名、`env` 只注入 `ODELA_BOT_ID`/`ODELA_SOCKET`、`labels` 带 `odela=managed` + `odela.bot=<id>`、`no_parent`/`outlive_parent`/`no_notify`、`keep=false`。
   - 事件订阅：快照 + `events.subscribe`；heartbeat/missed 重连并以新快照对账；忽略 `title`/`turn` 等无关字段。状态只取 `Terminal.status.state`（OSC 7501 五态）或 `null` + `reason`，不做 `hc get` 定时轮询、不靠屏幕猜、不伪造状态。
   - `terminal.send` 失败（含 `blocked` 拒收、超时、终端缺失）必须留下可见 `role=system` 消息（`delivered=false`/`notice`），不静默；不得靠 `--force` 绕过。
5. **契约**：接口、事件、错误码、存储格式变化必须同 PR 更新 `contracts/`（`openrpc.json` OpenRPC 1.3、`schemas/` JSON Schema 2020-12、`meta/` 官方 meta 存档、`examples/`、`contracts/*.md`）与相关 docs。`just check-contracts` 必须绿；错误码只来自契约。M1 不做代码生成：Go 与 desktop `shared` 类型手工对齐，必须有对齐测试。
6. **UI 框架优先**：改 UI 必须先指出使用的 shadcn/ui、Radix 或 AI Elements 组件（ADR-0025：Electron + React + Tailwind 4 + shadcn/ui（`radix-vega`）+ AI Elements patterns + Lucide）。自写 primitive、自写 focus trap、点击外部关闭、滚动物理、每帧覆盖 `scrollTop`，直接 request changes。
   - 受保护文件（`components/ui/**`、`lib/utils.ts`、`hooks/use-mobile.ts` 及后续官方 hooks/lib，以 `apps/desktop/components.lock.json` 为准）手改或出现未登记文件直接 request changes；门禁 `just check-components`（当前 lock 27 文件）。
   - `styles.css`（产品主题 token）与 `app.css`（布局/焦点中和）是非受保护 app 文件；颜色/间距/圆角不写一次性魔法值；原型 `prototype/odela-desktop/` 只作参考，不搬手写 CSS。
   - 禁止 focus ring 双层壳；尊重 `prefers-reduced-motion`；BlobAvatar 为产品自有插画（颜色来自 daemon，形状由名字确定性派生），不引入头像库；不引入 CopilotKit/AG-UI。
7. **Bot 与工作空间**：默认 Bot 的 id 与名字均为 `odela`，目录 `~/odela-workspace/odela`，不写 default 兼容；新 Bot 默认随机名，目录 `~/odela-workspace/<name>`；消息时间线与元数据在 `~/.odela/`（JSONL），daemon 单写者，客户端不直接读写文件。
8. **测试**：新增测试在撤回修复后必须变红；没跑写明「未跑」。`just check` 是唯一门禁（check-docs / check-layout / check-contracts / check-components / check-go / check-desktop=typecheck+vitest），不依赖真实模型/真实 hc。真实 `hc`+pi 冒烟单独记录（T6 手测/冒烟），不混入 `just check`。桌面 smoke 必须隐藏窗口（`--hidden` / `ODELA_SMOKE_HIDDEN=1`、`show:false`、子进程 `windowsHide:true`），不得弹出可见窗口。
9. **安全与隐私**：不把密钥、令牌、用户数据写进仓库或日志；不泄露 agent 会话/终端屏幕内容；Bot 通道只走 odela MCP/skill；socket 权限与本地边界不放宽；不新增遥测（默认关）。
10. **性能与可维护**：热路径分配、阻塞调用、N+1、包体；命名、职责、重复；文件行数遵守布局门禁（300 行软限、500 行硬限）；不为风格吵架，能机检的交给工具。
11. **提交信息**：说清改了什么、为什么；关联需求/计划/ADR。

## 结论

- `approve`：可以合。
- `request changes`：必须改，逐条指到文件与行为。
- `comment`：不阻塞，但要说清是否需要在合并前处理。

## 证据

- 记录审过的 head sha。
- 记录跑了什么（`just check` 输出、相关 smoke/手测）、结果、没跑什么。
- 合并锁定该 sha；变了就重审。
