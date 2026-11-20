# 路线

按里程碑推进，不按版本切范围。里程碑决定做什么，版本号只是发布结果：M1 出口发 0.1.0，M2 出口发 0.2.0。

## 里程碑总览

| 里程碑 | 主题 | 交付 | 发布 |
| --- | --- | --- | --- |
| M1 | 桌面完整形态 | desktop + core + OMP/Pi + 所有桌面 panes、remote machines、settings、更新；不含 mobile/relay | 0.1.0 公开发布 |
| M2 | 手机与中继 | relay + mobile + 配对、会话、审批、重连 | 0.2.0 公开发布 |
| M3 | 生态与扩展 | 插件市场、更多 harness、mobile 补齐 | 0.3.0 |
| M4 | 稳定与 1.0 | 契约冻结、兼容、性能/安全、迁移、支持矩阵 | 1.0.0 |

## M1 桌面完整形态

目标：0.1.0 公开发布。**除了 mobile 和 relay，桌面端与 core 的能力都要有。**

范围：

- Core：gateway / session host、OMP + Pi adapter、workspace 协议、持久化/恢复/重连、UI 路由、host tools、远程机器连接。
- Shell：三栏布局、spaces/sessions、agent 状态、空状态、错误状态。
- Chat：流式 Markdown、工具卡片、gen UI 卡片、审批、消息操作、session 重命名/压缩。
- Composer：模型切换、思考等级、context 用量、附件、slash、语音转文字。
- Panes：browser、files（树、diff、branches、预览）、terminal、screen；多 pane 调整、最大化、固定顺序。
- Sidebar：spaces、agents、remote machines、add remote machine、配对。
- Settings：常规、外观、machines、alerts、updates、plugins。
- Onboarding；签名/公证、自动更新、崩溃恢复；macOS / Windows / Linux 安装包。
- 质量：OMP / Pi 两套 conformance、fake harness、真实 smoke、性能预算。

依赖顺序（不是版本拆分）：core + OMP → shell/chat → panes/remote → Pi → 发布硬化。

出口：

1. 0.1.0 公开安装包可下载、安装、启动、升级、回滚。
2. OMP 与 Pi 各完成一次会话：流式、工具、审批、取消、恢复。
3. browser / files / terminal / screen 四类 pane 可用；多 pane 可调整。
4. 添加 remote machine，连接并打开其 session / screen。
5. 关窗重开、core 重启、网络断开后都能恢复。
6. 无 P0；P1 有明确列表与规避方式。

M1 不做：mobile、relay。

## M2 手机与中继

- relay：手机隧道、鉴权、重连；不解析 harness 帧。
- mobile：machines、spaces、sessions、chat、审批；后台恢复。
- 配对：扫码或六位码；设备列表与撤销。
- 多客户端：desktop 与 mobile 同时在线时的审批所有权。

出口：真机配对、prompt、审批；切网重连不丢 session；0.2.0 公开发布。

M2 不做：mobile 全量 panes、远程桌面串流。

## M3 生态与扩展

- 插件市场与插件 SDK；插件只在受控权限下运行。
- 更多 harness：一版一个 adapter；没有原生 RPC 的走 ACP fallback。
- mobile 补齐桌面 panes 的常用子集。
- 自动化：关键路径 E2E、回放 fixture、发布前自检。

出口：第三方插件可安装/卸载；新增 harness 不改 desktop / mobile；0.3.0 公开发布。

## M4 稳定与 1.0

- workspace 契约冻结，semver 与迁移规则落地。
- 性能、安全、依赖审计；崩溃报告 opt-in。
- 升级/回滚/数据迁移验证；支持矩阵与已知问题公开。
- 文档、引导、可访问性、i18n 收尾。

出口：30 天 dogfood；从 0.3 升级与回滚验证；无 P0；1.0.0 公开发布。

## 规则

- 同一时间只推进一个里程碑；M2+ 只定方向，不提前拆任务。
- 0.1.0 是 M1 的发布结果，不是 M1 内部的一个版本。
- patch 版本只修 bug，不加范围。
- 1.0 前允许破坏性变更，但必须写迁移；1.0 后按 semver。
- 范围变化先改 `docs/scope.md`，再改本页，最后动代码。
