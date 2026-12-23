# odela 产品需求（重构）

状态：M1 已实现并对齐；后续变更按 `docs/scope.md` 流程。

## 一句话

odela 是个人电脑上的常驻 Bot 产品：每个 Bot 是一个由 herdr-core（`hc`）拉起的常驻 agent（默认 pi），有自己的名字、头像和目录；用户通过桌面、CLI、MCP 随时找它、看它干活、回它的话。

## 目标用户与核心场景

- **目标用户**：使用个人电脑、希望把重复事务委托给常驻 agent 的个人用户；以及其他想无界面驱动 odela 的 coding agent。
- **核心场景**：
  1. 给 Bot 交代一件事，它自己用 `hc` 派 worker 干活，干完或需要拍板时回来找用户。
  2. Bot 一段时间盯 A 项目、一段时间盯 B 项目：Bot 归属自己的工作空间，不与项目绑定。
  3. 用户离开电脑，Bot 与它的 `hc` 终端继续跑；回来打开客户端看到消息与回复。
  4. 外部 agent（包括别的 IDE 里的 agent）通过 odela 的 CLI / MCP / skill 无界面给 Bot 发消息、读消息、管理 Bot。

## 核心概念

| 概念 | 说明 |
| --- | --- |
| Bot | 名字（新建随机生成）+ 头像/颜色 + 目录 `~/odela-workspace/<bot>` + 一个常驻 `hc` 终端（默认 agent 为 pi） |
| leader | hc 启动的常驻 agent 会话（默认 pi），Bot 的大脑，唯一直接处理用户消息的 |
| bot-sender | leader 派出去的 `hc` 子终端；通过 odela 的 skill/MCP 把反馈和问题发给用户 |
| worker | leader 自己用 `hc` 派生的执行子终端；odela 不感知、不编排 |
| odela | 本地守护进程：管理 Bot 生命周期、收发与记录消息、向客户端提供同一套能力 |
| odela-relay | 手机端跨网络连接本地 odela 的中继（后续未排期；本轮不做） |

### 消息链路

```txt
用户 / 外部 agent
      │ 发送消息
      ▼
    odela ── 写消息时间线 ── hc send ──> bot-leader（hc 启动的常驻 agent，默认 pi）
                                            │
                              有反馈 / 要问用户
                                            ▼
                          bot-sender ── odela MCP/skill send_to_user ──> odela 时间线 ──推送──> 客户端
```

- 用户消息由 **odela 直接调用 `hc send`** 送给 leader；不需要 watcher 之类的监听了终端。
- Bot 的任何对外反馈（回复、提问、审批）都走 **odela 自己的 MCP/skill**，由 leader 派 bot-sender 发出来；odela **不解析 herdr-core 输出、不读终端屏幕**。
- 审批不是独立系统：sender 发一条问题消息，用户在对话流里回复，回复作为用户消息经 `hc send` 回到 leader。
- worker、其他子终端、定时/盯梢任务都是 leader 自己用 `hc` 完成；odela 只负责拉起 Bot 并把消息送进 Bot 终端。

## 入口

| 入口 | 首版 | 说明 |
| --- | --- | --- |
| 桌面（Electron + React + TypeScript） | 做 | 左栏 Bot 列表（头像/颜色 + 名字 + 最近一条消息摘要）；右栏选中 Bot 的对话流与输入框；新建/删除 Bot |
| CLI | 做 | 与 MCP 共用同一套本地 daemon 能力 |
| MCP + skill | 做 | odela 产品的无界面入口；skill/MCP 由用户预先配置到 agent 上，odela 不注入 |
| iOS（原生 Swift） | 后续未排期 | 经 odela-relay 连接；本轮不做 |
| odela-relay | 后续未排期 | 手机跨网络接入；本轮不做 |

## 能力清单（首版）

### Bot 生命周期

- 首次启动自动创建 `odela` Bot（id 与名字均为 `odela`），目录 `~/odela-workspace/odela`，由 `hc` 拉起 agent 终端（默认 pi）。
- 新建 Bot：默认随机生成名字（可改），目录 `~/odela-workspace/<名字>`，由 `hc` 拉起 agent 终端（默认 pi）。
- 删除 Bot：停止并关闭对应 `hc` 终端、删除 odela 记录、删除该 Bot 目录。
- Bot 默认 agent 为 pi；与 herdr-core 集成只走官方 `hc` API（`hc connect` JSON-RPC：`terminal.run/send/get/list/kill/rm` + `events.subscribe`），不绑定具体 agent，不解析 CLI 输出。

### 消息

- 用户/外部 agent 给 Bot 发消息：写入时间线，并 `hc send` 给该 Bot 的 leader。
- Bot 通过 odela MCP/skill 发消息给用户：写入时间线并推送给桌面客户端。
- 提问卡片（QuestionCard）：Bot 通过 `ask_user` 发 `kind=question` 消息（含 options）；用户回答后标记 `answered`，回答作为用户消息写时间线并 `hc send` 回 leader。
- 左栏摘要 = 该 Bot 最近一条消息摘要；不做自定义状态接口。typing 指示由 `hc` 终端状态（working）映射，不解析终端输出。
- 消息时间线持久化，重开客户端可见历史。

### 桌面端（Electron + React）

- 渲染层：Electron + React + TypeScript + Tailwind 4 + shadcn/ui（Radix）+ AI Elements patterns（ADR-0025）；渲染进程不碰 Node，经 preload 与 main 通信。
- 左栏：搜索、新建 Bot、Bot 列表（头像/颜色、名字、最近消息摘要）、删除、设置入口。
- 右栏：选中 Bot 的对话流（日期分隔、消息气泡、QuestionCard）+ Composer（`+` 附件首版占位）。
- 新建 Bot 弹窗（随机名字/配色，可改，显示目录）、删除确认（提示停终端 + 删消息 + 删目录）、设置（默认 agent、工作空间路径、关于）。
- 应用图标沿用旧 odela 图标资源（`resources/` 与 renderer 的 `odela-icon.png`）。
- 打包产出 **0.1.74**（三平台安装包，历史冻结未发布）；应用内自动更新后由 ADR-0026 取代并启用 electron-updater（版本从 **v0.1.75** 起；更新源 `suj1e/odela-releases`）。

### CLI / MCP + skill

同一套能力、两个入口：

- `list_bots` / `get_bot`：查看 Bot 列表与单个 Bot。
- `create_bot` / `delete_bot`：管理 Bot。
- `send_to_bot(bot, text)`：用户/外部 agent → Bot（写时间线 + `hc send`）。
- `send_to_user(bot, text)`：Bot sender → 用户（写时间线 + 推送）。
- `ask_user(bot, question, options?)`：Bot sender → 用户提问（`kind=question` 消息，写时间线 + 推送）。
- `get_messages(bot, after?, limit?)`：读取消息时间线。
- CLI 同名命令（如 `odela bots ls`、`odela send <bot> "..."`、`odela messages <bot>`），不另写一套逻辑；MCP 为 `odela mcp` 的 stdio server，内部转调本地 daemon。
- odela 经 `hc` 拉起 Bot 时注入 `ODELA_BOT_ID` 与 `ODELA_SOCKET`（本地 socket 路径），Bot 侧调用 odela MCP/CLI 时自动识别所属 Bot。

## 存储（JSONL）

```txt
~/.odela/
  config.json                 # 全局设置（默认 agent=pi 等）
  bots/<bot-id>/
    meta.json                 # 名字、头像/颜色、目录、agent、hc 终端引用、创建时间
    messages.jsonl            # 消息时间线，一行一条 JSON
```

- 消息行：`{"id","ts","role":"user|bot","kind":"text|question","text"}`；question 额外带 `options?`、`answered?`。
- 只存经过 odela 通道的消息与 Bot 元数据。
- 不存：终端屏幕、agent 会话、workspace 文件内容、审批状态表。

## 契约标准

- **单一事实源**：`contracts/openrpc.json` 为 OpenRPC 1.3（`1.3.2`）机器可读契约（方法、参数/结果 schema 引用、错误码、事件扩展 `x-odela-events`）；数据类型在 `contracts/schemas/`，为 JSON Schema 2020-12（`$schema` 固定）。
- **官方 meta 校验**：`contracts/meta/` 固定存档 OpenRPC 1.3 meta-schema 与 JSON Schema meta-schema；用 Ajv 8 + ajv-formats + 官方 meta 校验（`node scripts/check-contracts.mjs`）校验所有 schema、examples 与 OpenRPC 文档；`check-contracts` 已纳入 `just check` 契约门禁。
- **M1 不做代码生成**：Go（core/cli）与 desktop `shared` 类型手工维护，并用对齐测试校验与契约一致；改接口/事件/存储格式必须同 PR 更新 `contracts/`、实现与文档。

## 服务形态

- odela 是**独立本地 daemon**（Go）：登录后常驻；桌面、CLI、MCP 以及后续手机都连它；桌面关闭不影响 Bot 与 daemon。daemon（`apps/core`，二进制 `odelad`）与 CLI/MCP（`apps/cli`，二进制 `odela`）为两个 Go module。
- 客户端与 daemon 的传输：本地 socket（Unix domain socket / Windows named pipe）+ JSON-RPC 2.0 + NDJSON 事件流。
- 桌面端（Electron + React）是纯客户端，不持有 Bot 进程与业务状态。

## 明确不做

- 不实现 agent 循环、模型推理、工具运行时。
- 不解析 herdr-core 输出或终端屏幕。
- 不存第二份 agent 会话。
- 不做 harness adapter 层。
- 不做云端托管 Bot。
- 不做多用户、团队权限、云端多租户。
- 不做独立审批系统。
- 不做 UI mods / 第三方 UI 扩展。

## 里程碑

- **M1 桌面核心**：odela 独立 daemon、`odela` Bot 拉起、桌面端 Electron + React（Bot 列表/对话/发送/新建/删除/QuestionCard）、JSONL 存储、CLI + MCP/skill 最小工具集、三平台打包产出 **0.1.74**（tag 冻结未发布，后续版本从 v0.1.75 起按 ADR-0026 启用自动更新）。
- **本轮范围（R2 + R2-U + R3）**：R2 体验补齐（通知、未读、附件、头像与编辑、搜索、重试等）、R2-U 应用内自动更新、R3 验收固化；详见 [`odela-full-product-plan.md`](odela-full-product-plan.md)。
- **后续未排期**：odela-relay + iOS 原生 App（列表、对话、回复）；`apps/relay`、`apps/mobile` 保持 README 占位。

## 验收标准（M1）

1. 启动 odela daemon → 自动存在 `odela` Bot（id 与名字均为 `odela`），目录 `~/odela-workspace/odela`，其 agent 终端（默认 pi）由 `hc` 拉起并在跑。
2. 桌面端给 `odela` Bot 发消息 → 消息写入时间线并到达 leader → leader 派 sender 经 odela MCP 回复 → 桌面对话流显示回复。
3. 提问卡片场景：sender 经 `ask_user` 发问题（带选项），用户点选/回复 QuestionCard，回答标记 answered 并作为用户消息经 `hc send` 回到 leader。
4. 新建 Bot：随机名字、目录 `~/odela-workspace/<名字>`、agent 终端（默认 pi）拉起，能正常对话。
5. 删除 Bot：终端停止关闭、odela 记录与目录都被删除。
6. 关掉桌面重开：Bot 与 leader 仍在跑，消息历史完整可见。
7. 不打开桌面：CLI 与 MCP 能完成列 Bot、发消息、读消息。
8. 全程 odela 不解析终端输出：Bot 反馈只来自 odela MCP/skill。

## 未决问题

- MCP/skill 具体工具签名与 skill 文本由谁维护、放哪。
- 随机名字生成规则、头像/颜色默认与可选范围。
- 桌面端窗口/菜单/快捷键等平台行为与打包发布方式。
- 打包版本决定：M1 产出 0.1.74（tag 冻结未发布）；应用内自动更新按 ADR-0026 自 v0.1.75 起启用（取代早先 M1 的临时决定）。
- odela-relay 协议与是否复用现有仓库 relay 资产（后续未排期再说）。
- 现有 odela 仓库哪些资产可复用（Electron 桌面、Go core、CLI、relay 等）在需求定稿后单独评估，不作为需求推导前提。

技术设计（core + desktop）见 [`odela-tech-design.md`](odela-tech-design.md)。
