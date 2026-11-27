# mobile

手机端应用，覆盖 iOS 与 Android：M2 交付配对、会话、审批与远程使用。

- 技术栈：M2 启动前写 ADR 决定；不复制 desktop 的 Electron UI，也不直接接 harness
- 接入：经 `apps/relay` 连到 core；不走 desktop 的本地控制 socket
- 契约：跨端协议只在 `contracts/`；mobile 只消费 workspace 子集
- 状态：未开始
