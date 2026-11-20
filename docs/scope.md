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
| mobile | 配对、会话、审批、远程使用 | M2 起复制桌面常用子集 |

## M1 / 0.1.0 范围

M1 的目标是 0.1.0 公开发布，只做本地桌面核心：**mobile、relay、remote machines、screen、配对都在 M2。**

### 做

- Core：gateway / session host、OMP + Pi adapter、workspace 协议、持久化/恢复/重连、UI 路由、host tools。
- Desktop：纯原生 UI，shell + mods；browser pane 用 `ui.WebView`（untrusted），按标准浏览器做（多标签、历史、下载、查找、缩放）；三栏壳、spaces/sessions、agent 状态、chat（流式、工具卡、审批）、composer（模型/思考/context/附件/slash）、files（可编辑保存）/terminal pane、多 pane 调整。
- CLI：`odela --skills` 能力清单；pane / browser / files 命令（含 tabs/history、click/fill/snapshot/screenshot）；本机 socket + token；OMP / Pi 可直接调。
- Settings：常规、外观、alerts、updates、plugins / UI mods（内置 + 声明式）。
- Onboarding；未签名安装包、崩溃恢复；macOS / Windows / Linux；界面默认中文；License MIT；遥测默认关。
- OMP / Pi 两套 conformance 与真实 smoke。

### 不做

- mobile、relay、remote machines、screen、配对；语音转文字（M2）。
- 签名、公证、自动更新（M1 之后）。
- 主界面不做网页窗口、HTML 前端或 Bun 构建；browser pane 例外。
- 不实现 agent 循环、模型推理、工具运行时；用 OMP / Pi。
- 不 fork MyGo。
- 不把 OMP / Pi 协议直接暴露给 desktop / mobile。
- M1 不做插件市场与第三方插件分发；插件只在 settings 里管理。
- M1 不做多用户、团队权限、云端多租户。

## 里程碑边界

| 里程碑 | 主题 | 发布 |
| --- | --- | --- |
| M1 | 本地桌面核心：除 mobile/relay/remote/screen/配对 外 | 0.1.0 公开发布 |
| M2 | 手机、远程与中继：mobile + relay + remote machines + screen + 配对 | 0.2.0 公开发布 |
| M3 | 生态与扩展 | 0.3.0 |
| M4 | 稳定与 1.0 | 1.0.0 |

里程碑决定范围，版本号是发布结果；M1 内不再按版本切。每版完整范围、依赖顺序与出口见 `docs/roadmap.md`。

## 范围变更

新增以下任一项，先写 ADR，再改本页与 roadmap，最后动代码：

- 新应用、新平台、新 harness。
- 新网络边界或远程访问方式。
- 新持久化数据或权限。
- 新协议或破坏性变更。

不在本页的功能不进 PR；先讨论范围。
