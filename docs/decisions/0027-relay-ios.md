# 0027 odela-relay 与 iOS 原生 App（配对、盲中继与分发边界）

- 日期：2026-12-23
- 状态：已采纳（产品/UX 起草；协议/鉴权/部署拓扑细节由 architect 在实现 ADR/契约中定稿）
- 关联：[`plans/odela-full-product-plan.md`](../plans/odela-full-product-plan.md) §3.9、§7.1 决策 #4

## 背景

需求包含「手机端跨网络连接本地 odela daemon」（后续里程碑）。M1 后 `apps/mobile`、`apps/relay` 仅为占位 README（旧实现已删除）。用户新指令「整个新产品要做完」，本轮把 relay + iOS 纳入并给出可交付口径。

约束：
- daemon 在用户个人电脑上、无公网入口（NAT/防火墙）；手机在外网。
- 薄封装：relay 只做连接/转发，不托管 Bot、不存 agent 会话；消息语义与存储仍在本地 daemon；契约以 `contracts/` 为单一事实源。
- 桌面端关闭不影响 Bot/daemon；手机访问需要 daemon 运行/在线。
- iPhone 原生（Swift/SwiftUI）；Windows 本机无法编译/运行 iOS；公网部署与真机/TestFlight 分发依赖用户提供服务器/域名与 Apple 开发者账号。

## 选项

1. **直连（同一 Wi-Fi 局域网）**：实现最简单；但不满足「跨网络」场景（离开家/公司不可用）。
2. **公网 relay 中继（daemon 主动 outbound WSS 连接 relay，iOS 连 relay）**：NAT 友好；不暴露家用电脑端口；relay 可自托管；需要配对/鉴权/转发与运维。
3. **用户自建 VPN / Tailscale 等**：零开发；但要求用户配置网络工具，产品体验不完整，不满足「手机 App 即用」。
4. **云托管 Bot**：与产品本地优先边界冲突，不做。

## 结论

选 **2**：`apps/relay`（Go，独立服务/二进制）作为**盲中继**，`apps/core` 主动 outbound WSS 连接 relay，iOS 经 relay 使用与桌面同一套 JSON-RPC/事件语义的最小远程白名单。

- **配对与鉴权**：桌面 Settings「移动端连接」开启远程访问 → daemon 生成一次性配对码/二维码（含 relay URL、配对信息）；iOS 扫码或手输 → relay 完成配对；每设备独立 token，可撤销；token 不入日志；relay 仅按配对关系路由，不落消息正文/token 明文（离线队列可选 ≤20 条/15 分钟 TTL，由 architect 定；默认在线转发）。
- **远程白名单**：iOS 只允许 `bots.list/get`、`messages.list/sendToBot/answer`、`attachments.read`、`config.get` 等会话与读取；禁止 `bots.create/delete/update`、`config.update` 等管理面。
- **iOS 范围**：Swift + SwiftUI 原生工程（放 `apps/mobile/`，不引第三方 UI/网络库，网络用系统 URLSessionWebSocketTask）；功能=配对、Bot 列表（含未读/摘要/状态）、对话流（气泡/日期分隔/system 提示/QuestionCard 选项与回复/附件查看）、Composer 发送、连接状态/重连、设置（解除配对/关于）；不做 Bot 管理、不做附件上传（只查看/下载）、推送 APNs 视 Apple 账号条件（无账号时不做远程推送，不伪造）。
- **交付口径（leader 决策 #4）**：代码 + 本地 e2e（本机回环/本地 relay + 桌面/CLI 模拟，CI 可跑）+ CI 构建（macOS runner `xcodebuild build/test`）**本轮都做**；公网部署域名/TLS 与 iOS TestFlight/真机签名**需用户提供服务器/域名与 Apple 开发者账号**，未提供时：relay 保持可配置 relay URL + 自托管说明与本地验证；iOS 以模拟器/自签构建 + 单测为交付证据，并在清单列明待用户输入（不假装已上线）。
- **契约**：新增 `contracts/relay/`（配对/设备/转发/心跳/错误语义）与 core 远程配置/配对 RPC（`remote.status` / 配对/设备列表与撤销，命名 architect 定）；远程业务 RPC 复用现有方法/事件 schema，不复制第二套业务语义。`~/.odela/remote.json` 存远程配置与设备凭据（权限收紧，文件不含明文日志；token 落盘策略 architect 定）。

## 复审条件

- 用户未提供/不计划提供 Apple 开发者账号或可部署服务器：iOS 仅本地/模拟器与自托管 relay，重审「可交付」预期与发布计划。
- 需要多用户/团队共享 daemon、推送通知（APNs）、附件上传、或端到端加密时，另立 ADR 扩展协议与安全模型。
- relay 公网运维成本/滥用风险超预期（限流/ abuse）时评估托管策略或改用其他通道。

## 后果

- 变容易：跨网络手机访问、配对可撤销、本地优先架构不变；复用现有契约/事件。
- 变难：新增公网服务与安全面（配对/鉴权/限流/日志脱敏）；iOS 需 macOS CI 与 Apple 账号才可完整分发；relay 部署依赖用户资源。
- 必须同步：`contracts/relay/` 与新 RPC/schema、`apps/relay`（Go 服务）、`apps/core`（outbound/配对/白名单/远程配置）、`apps/desktop`（移动端连接/配对二维码/设备管理 UI）、`apps/mobile`（SwiftUI 工程 + CI）、`docs/tech-design.md`、`docs/scope.md`、`docs/runbooks/`、`justfile`/CI（本地 e2e、macOS build/test）。
