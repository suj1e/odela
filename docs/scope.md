# 范围

本页只写产品边界、核心需求和应用职责。里程碑见 `roadmap.md`，M1 细节见 `milestones/m1.md`。

## 一句话

odela 是以 Electron 桌面端为入口、由 Go `core` 托管 harness 会话、手机在 M2 经 relay 接入的本地 agent 工作台；Pi 是第一个接入的 harness。

## 核心需求

1. **本地优先**：desktop 走 core 的本地 IPC，不经过 relay；只有 mobile 走 relay。
2. **Harness 边界**：core 用 adapter 接入 harness，向上归一成 workspace 模型；Pi 是第一个、也是当前唯一随版本发布的 harness。新增 harness 只加 adapter 与 conformance，不重写 desktop / mobile。
3. **窗口关闭后继续**：core 持有 session 与 harness 进程，重开桌面能接上。
4. **协议单一事实源**：跨端类型只来自 `contracts/`；harness 原始帧不出 core。
5. **安全默认**：extension 请求没有可用 UI 时 fail closed；密钥进系统凭据存储；browser pane 是唯一远程内容面，一律按 untrusted 处理。
6. **可验证**：`just check` + adapter conformance + 本地 smoke，不靠口头「跑过了」。
7. **Agent 可控**：`odela` CLI 暴露语义命令；agent 通过 shell 发现并控制 pane，不依赖坐标点击。
8. **发布口径**：界面默认英文；License Apache-2.0；遥测默认关，崩溃报告 opt-in。

## 应用边界

| 应用 | 做什么 | 不做什么 |
| --- | --- | --- |
| desktop | Electron 客户端；chat、panes、extension UI、设置 | 不持有 session；不直接连 harness |
| cli | `odela` 语义命令；连 desktop 的本地控制 socket | 不开 TCP；不读秘密；不做坐标点击 |
| core | 网关与会话宿主；持有 harness 进程（当前 Pi）、session、事件流 | 不渲染 UI；不解析 relay 传输细节 |
| relay | 手机端隧道 | 不承载 desktop；不解析 harness 帧；不存 session |
| mobile | 配对、会话、交互、远程使用 | 不复制桌面全部能力 |

## 全局不做

- 不实现 agent 循环、模型推理、工具运行时；交给 harness（当前是 Pi）。
- 不重建第二套桌面 UI 栈；desktop 固定 Electron + React。
- 不手搓 UI 基础组件；用 shadcn/ui + Radix + AI Elements。
- 不把 harness 协议直接暴露给 desktop / mobile。
- 不做 UI mods 或第三方 UI 扩展。
- 不嵌套 harness SDK，不解析或包装 harness TUI。
- relay 不做通用 VPN，不承载 desktop。
- 不做多用户、团队权限、云端多租户。
- 不保留旧桌面运行时、旧配置或迁移 shim。

## 范围变更

新增以下任一项，先写 ADR，再改本页与 `roadmap.md`，最后动代码：

- 新应用、新平台、新 harness。
- 新网络边界或远程访问方式。
- 新持久化数据或权限。
- 新协议或破坏性变更。

不在本页的功能不进 PR；先讨论范围。
