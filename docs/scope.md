# 范围

本页只写产品边界、核心需求与应用职责。需求细节见 [`plans/refactor-product-requirements.md`](plans/refactor-product-requirements.md)，架构见 [`tech-design.md`](tech-design.md)，里程碑见 [`roadmap.md`](roadmap.md)。

## 一句话

odela 是个人电脑上的常驻 Bot 产品：每个 Bot 是一个由 herdr-core（`hc`）拉起的常驻 agent（默认 pi），有自己的名字、头像和目录；用户通过桌面、CLI、MCP 随时找它、看它干活、回它的话。

## 核心需求

1. **本地优先**：daemon、Bot 终端、消息存储都在本机；桌面关闭不影响 Bot 与 daemon。
2. **薄封装**：odela 只负责拉起 Bot、经 `hc send` 送消息、记录与展示消息；不实现 agent 循环、模型推理、工具运行时，不做 harness adapter 层。
3. **不解析输出**：odela 不读终端屏幕、不解析 herdr-core 或 agent 输出；Bot 的回复、提问都经 odela 自己的 MCP/skill 通道发出。
4. **单一事实源**：跨端协议与存储格式只来自 `contracts/`；消息时间线持久化在 `~/.odela/`。
5. **入口一致**：桌面、CLI、MCP 共用同一套本地 daemon 能力，不另写一套逻辑。
6. **可验证**：`just check` 是唯一门禁；不靠口头「跑过了」。

## 应用边界

| 应用 | 做什么 | 不做什么 |
| --- | --- | --- |
| `core` | 本地 daemon（`odelad`）：Bot 生命周期、消息时间线、`hc` 集成、本地 socket JSON-RPC/事件流 | 不渲染 UI；不解析终端输出；不存 agent 会话 |
| `cli` | `odela` CLI 与 `odela mcp`：参数/协议转换到本地 daemon | 不持有业务状态；不直接读写 `~/.odela/` |
| `desktop` | Electron + React 客户端：Bot 列表、对话流、QuestionCard、新建/删除/设置；通知/托盘/快捷键、附件、头像+编辑、搜索、应用内自动更新 | 不持有 Bot 进程与业务状态；不直接连 `hc`；不直接读写 `~/.odela` |
| `mobile` | 原生 Swift/SwiftUI：配对、Bot 列表/未读、对话/QuestionCard、附件查看、回复（经 relay） | 不做 Bot 管理/附件上传；密码/密钥不进仓库 |
| `relay` | Go 盲中继：配对、鉴权、转发本地 daemon 的会话白名单 RPC/事件 | 不托管 Bot、不存消息正文/agent 会话、不做第二套业务语义 |

## 全局不做

- 不实现 agent 循环、模型推理、工具运行时。
- 不解析 herdr-core 输出或终端屏幕。
- 桌面端应用内自动更新走 `suj1e/odela-releases`（electron-updater，见 ADR-0026）；手机端仅经 odela-relay 跨网络接入（见 ADR-0027）。
- 不存第二份 agent 会话；不做 harness adapter 层。
- 不做独立审批系统（QuestionCard 只是 `kind=question` 消息 + `answered` 标记）。
- 不做云端托管 Bot、多用户、团队权限、云端多租户。
- 不做 UI mods 或第三方 UI 扩展。
- 不保留旧 odela 运行时、旧配置或兼容 shim。

## 范围变更

新增以下任一项，先写 ADR，再改本页与 `roadmap.md`，最后动代码：

- 新应用、新平台。
- 新网络边界或远程访问方式。
- 新持久化数据或权限。
- 新协议或破坏性变更。

不在本页的功能不进 PR；先讨论范围。
