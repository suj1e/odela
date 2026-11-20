# 路线

按里程碑推进，不按版本切范围。里程碑决定做什么，版本号只是发布结果：M1 出口发 0.1.0，M2 出口发 0.2.0。

## 里程碑总览

| 里程碑 | 主题 | 交付 | 发布 |
| --- | --- | --- | --- |
| M1 | 本地桌面核心 | desktop + core + OMP/Pi + browser/files/terminal、settings、更新；不含 mobile/relay/remote/screen/配对 | 0.1.0 公开发布 |
| M2 | 手机、远程与中继 | relay + mobile + 配对 + remote machines + screen | 0.2.0 公开发布 |
| M3 | 生态与扩展 | 插件市场、更多 harness、mobile 补齐 | 0.3.0 |
| M4 | 稳定与 1.0 | 契约冻结、兼容、性能/安全、迁移、支持矩阵 | 1.0.0 |

## M1 本地桌面核心

目标：0.1.0 公开发布。M1 只做本地桌面核心；mobile、relay、remote machines、screen、配对都在 M2。

范围：

- Core：gateway / session host、OMP + Pi adapter、workspace 协议、持久化/恢复/重连、UI 路由、host tools。
- Shell：三栏布局、spaces/sessions、agent 状态、空状态、错误状态。
- Chat：流式 Markdown、工具卡片、审批、消息操作、session 重命名/压缩。
- Composer：模型切换、思考等级、context 用量、附件、slash。
- UI：纯原生 shell + mods；内置 pane 也是 mod；browser pane 是唯一 WebView（`ui.WebView`，untrusted），按标准浏览器做：多标签、地址栏、前进/后退/刷新、历史、书签、下载、查找、缩放、打印、真实页面交互；OMP 可操作页面。
- CLI：`--skills` 清单；pane / browser / files 命令（含 tabs/history/bookmarks、click/fill/snapshot/screenshot）；本机 socket + token。
- Panes：browser、files（树、编辑、保存、diff、branches、预览）、terminal；多 pane 调整、最大化、固定顺序。
- Sidebar：spaces、agents。
- Settings：常规、外观、alerts、updates、plugins / UI mods（内置 + 声明式）。
- Onboarding；未签名安装包、崩溃恢复；macOS / Windows / Linux。
- 界面默认中文；License MIT；遥测默认关，崩溃报告 opt-in。
- 质量：OMP / Pi 两套 conformance、fake harness、真实 smoke、性能预算。

依赖顺序（不是版本拆分）：core + OMP → shell/chat → panes → Pi → 发布硬化。

出口：

1. 0.1.0 未签名安装包可下载、安装、启动；手动覆盖升级可用。
2. OMP 与 Pi 各完成一次会话：流式、工具、审批、取消、恢复。
3. browser 是标准浏览器；files 可编辑保存；terminal 可用；多 pane 可调整。
4. OMP 用 `odela --skills` 发现能力，打开 browser pane 加载 URL、点击/填表，再打开 files / terminal。
5. UI mods：内置 mod 与声明式外部 mod 可启用/禁用，坏 mod 不影响启动。
6. 关窗重开、core 重启、网络断开后都能恢复。
7. 无 P0；P1 有明确列表与规避方式。

M1 不做：mobile、relay、remote machines、screen、配对；签名/公证/自动更新放到 M1 之后。

## M2 手机、远程与中继

- relay：手机隧道、鉴权、重连；不解析 harness 帧。
- mobile：machines、spaces、sessions、chat、审批；后台恢复。
- 语音转文字：桌面端 composer 的系统听写 / 语音输入。
- 配对：扫码或六位码；设备列表与撤销。
- remote machines：添加、连接、spaces/agents/screens；settings 增加 machines。
- screen pane：远程画面与控制，权限与断线处理。
- 多客户端：desktop 与 mobile 同时在线时的审批所有权。

出口：真机配对、prompt、审批；远程机器完成一次会话与 screen；语音输入可用；切网重连不丢 session；0.2.0 公开发布。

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
