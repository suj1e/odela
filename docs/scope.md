# 范围

本页是范围边界的单一事实源：先定不做什么，再定怎么做。范围变化先改这里，再改 `docs/roadmap.md` 和代码。

## 一句话

odela 是以 MyGo 桌面端为入口、由 core 托管多个 agent harness、手机经 relay 接入的工作台。

## 应用边界

| 应用 | 做什么 | 不做什么 |
| --- | --- | --- |
| desktop | MyGo 客户端；chat、panes、审批、设置 | 不持有 session；不直接连 harness |
| core | 网关与会话宿主；持有 harness 进程、session、事件流 | 不渲染 UI；不解析 relay 传输细节 |
| relay | 手机端隧道 | 不承载 desktop；不解析 harness 帧；不存 session |
| mobile | 配对、会话、审批、远程使用 | 首版不复制桌面全部能力 |

## 首版范围

### 做

- OMP + Pi 两个 harness，经 adapter 接入；后续 harness 只加 adapter。
- 会话创建、恢复、切换；桌面关闭后 core 继续运行。
- desktop ↔ core 本地 IPC；mobile ↔ core 经 relay。
- workspace 协议是 desktop / mobile 的唯一协议；harness 原始帧不出 core。
- MyGo 原生 UI 为主；浏览器 pane 嵌 WebView；终端用官方插件。
- macOS 12+ / Windows 10/11 / Linux x64/arm64；桌面端不使用 cgo。

### 不做

- 不实现 agent 循环、模型推理、工具运行时；用 OMP / Pi。
- 不 fork MyGo。
- 不把 OMP / Pi 协议直接暴露给 desktop / mobile。
- relay 不做通用 VPN，不承载 desktop。
- 首版不做多用户、团队权限、云端多租户；按本地单用户设计。
- 首版不做插件市场与第三方插件分发。
- 首版不做远程 desktop；需要时另写 ADR。
- mobile 首版不做桌面全部 panes。

## 阶段边界

| 阶段 | 范围 | 出口 |
| --- | --- | --- |
| M0 | 仓库骨架、规范、检查 | `just check` 绿，CI 与分支保护生效 |
| M1 | desktop 壳：UI 形态、窗口、导航 | 至少一个平台完成启动/交互/退出冒烟 |
| M2 | core + OMP + 本地 IPC | 关掉桌面窗口，session 还在，重开能接上 |
| M3 | Pi adapter + conformance | 同一 UI 可切换 OMP / Pi，行为一致 |
| M4 | mobile 经 relay 配对与审批 | 真机完成配对与最小操作 |

任务与细节见 `docs/roadmap.md`。

## 范围变更

新增以下任一项，先写 ADR，再改本页与 roadmap，最后动代码：

- 新应用、新平台、新 harness。
- 新网络边界或远程访问方式。
- 新持久化数据或权限。
- 新协议或破坏性变更。

不在本页的功能不进 PR；先讨论范围。
