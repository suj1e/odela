# 路线

按版本推进，不按日期。每个版本只在出口条件满足后发布；未完成的项留在原版本，不提前塞进下一版。

## 版本总览

| 版本 | 主题 | 主要交付 | 出口 |
| --- | --- | --- | --- |
| 0.1.0 | 本地 alpha | desktop 壳 + core + OMP；chat / terminal / files；本地持久化 | 7 步验收全过；macOS + Windows dev build |
| 0.2.0 | 双 harness | Pi adapter；harness 切换与能力表 | 同一 UI 对 OMP / Pi 行为一致；加第三个 fake harness 不改客户端 |
| 0.3.0 | 手机接入 | relay、配对、mobile 会话与审批 | 真机配对、prompt、审批、断网重连 |
| 0.4.0 | 工作区深度 | 多 pane、browser、diff/branches、附件、slash、通知、搜索/fork | 连续一周作为主客户端使用，无回退终端 |
| 0.5.0 | 远程与自动化 | remote machines、screen pane、host tools、ACP fallback、E2E | 远程机器会话 + screen；host tool 往返；ACP harness 可用 |
| 1.0.0 | 公开发布 | 签名、自动更新、Linux、引导、性能/安全预算、稳定契约 | 30 天 dogfood；升级与回滚验证；无 P0 |

```mermaid
flowchart LR
  A[0.1 本地 alpha] --> B[0.2 双 harness]
  A --> C[0.3 手机接入]
  B --> D[0.4 工作区深度]
  C --> D
  D --> E[0.5 远程与自动化]
  E --> F[1.0 公开发布]
```

## 0.1.0 本地 alpha

目标：一个 workspace、一个 OMP 会话、一个能日常用的桌面壳。

- Desktop：三栏壳、spaces/sessions、agent 状态、流式 chat、工具卡片、审批、模型/思考/context、terminal pane、files 只读。
- Core：本地 daemon、workspace 协议、OMP adapter、session 持久化/恢复、断线重连、错误处理。
- 设置：主题、默认模型、OMP 路径与版本、日志。
- 分发：macOS + Windows dev build；Linux 只保证编译。
- 质量：fake harness conformance、真实 OMP smoke、崩溃与重连测试。

出口：

1. 添加 workspace，创建 OMP session。
2. prompt 后看到流式回答、工具调用、可取消。
3. 触发并回答一次 `ask`。
4. terminal 能跑命令；files 能预览。
5. 关窗重开，session 与 transcript 还在，能继续。
6. 杀掉 core，能显示断线并在重启后接上。
7. 没有已知的 P0 数据丢失或崩溃。

本版不做：Pi、mobile/relay、browser、多 pane、附件、slash、语音、自动更新。

## 0.2.0 双 harness

- Pi adapter：spawn、事件映射、session 恢复、UI 请求。
- harness 能力表：UI 方法、fork、resume、host tools 逐项声明。
- Add space 时选择 OMP / Pi；同一 UI 不出现 harness 分支逻辑。
- 两套 conformance fixture；版本不兼容时拒绝启动。
- 新增一个 fake harness，验证只加 adapter 不动客户端。

出口：0.1.0 的 7 步验收在 OMP 与 Pi 上各跑一遍；能力差异由 UI 隐藏而不是报错。

本版不做：ACP fallback、第三方 harness 市场。

## 0.3.0 手机接入

- relay 服务：手机隧道、鉴权、重连；不解析 harness 帧。
- 配对：扫码或六位码；设备列表与撤销。
- mobile：machines、spaces、sessions、chat、审批；后台恢复。
- 多客户端：desktop 与 mobile 同时在线时的审批所有权。
- 网络变化：切换 Wi-Fi/蜂窝后恢复会话。

出口：真机完成配对、prompt、审批；断网重连不丢 session。

本版不做：mobile 全量 panes、远程桌面、screen 串流。

## 0.4.0 工作区深度

- 多 pane：分栏、拖拽调整、最大化、pane 顺序。
- browser pane：地址栏、页面 mock 或真实 WebView、权限边界。
- files：diff、branches、编辑与保存。
- chat：附件、slash 命令、消息搜索、session fork。
- 通知与未读状态；首次引导。
- 性能预算进入 CI：长列表、流式 Markdown、启动时间。

出口：连续一周用 odela 做日常开发，不需要回到终端；无 P0/P1 阻塞。

本版不做：remote machines、screen pane、host tools。

## 0.5.0 远程与自动化

- remote machines：添加、连接、spaces/agents/screens。
- screen pane：远程画面与控制，权限与断线处理。
- host tools：桌面 pane 能力注册给 harness，调用可取消、可超时。
- ACP fallback：没有原生 RPC 的第三方 harness 走 ACP。
- 自动化：`mygo-automation` 跑端到端；关键路径有回放 fixture。

出口：远程机器完成一次会话与 screen；host tool 往返成功；ACP harness 能读能写。

本版不做：插件市场、团队/多用户。

## 1.0.0 公开发布

- macOS 签名/公证；Windows 签名；Linux 安装包。
- 自动更新与回滚；版本兼容与迁移说明。
- 引导、错误恢复、可访问性、i18n。
- 性能与安全预算；依赖审计；崩溃报告 opt-in。
- 稳定 workspace 契约与 semver 规则。

出口：30 天 dogfood；从 0.5 升级与回滚验证；无 P0；支持矩阵与已知问题公开。

## 横向轨道

| 轨道 | 要求 |
| --- | --- |
| 质量 | 每版跑 `just check`、adapter conformance、崩溃/重连；P0/P1 清零才发 |
| 协议 | `contracts/` 单一事实源；破坏性变更升版本并写迁移 |
| 文档 | 范围、ADR、子系统页与代码同 PR；每版写 release notes |
| 分发 | 0.1 dev build；0.4 起 beta 签名；1.0 全平台正式包 |
| harness | 0.1 OMP；0.2 Pi；之后一版一个 adapter；无原生 RPC 才走 ACP |
| 安全 | 审批 fail closed；密钥进系统凭据；第三方页面 untrusted |

## 规则

- 一个版本一个主题；后一版的功能不提前进当前 PR。
- patch 版本只修 bug，不加范围。
- 1.0 前允许破坏性变更，但必须写迁移；1.0 后按 semver。
- 范围变化先改 `docs/scope.md`，再改本页，最后动代码。
- 1.0 之后的候选（不承诺）：插件市场、团队/多用户、更多 harness、远程 desktop。
