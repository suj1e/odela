# mobile

手机端应用，覆盖 iOS 与 Android：配对、会话、聊天、审批与远程使用。

- 状态：已按 ADR-0015 完成 gluestack v5 + UniWind 重构；旧 Unistyles 已删除。iOS 已验收；Android debug APK 构建与核心界面/流程验收通过；真实 harness 审批与键盘极端场景待补。
- 目标技术栈：Expo SDK 58 + React Native + TypeScript + Expo Router；UI 用 gluestack-ui v5 + UniWind；聊天用 gluestack ChatAI；列表用 FlashList；动画/手势用 Expo SDK 对齐的 Reanimated / Gesture Handler。
- 数据：Zustand（本地 UI）+ TanStack Query（远端状态）+ Expo SQLite（缓存/outbox）+ Expo SecureStore（配对与令牌）；实时事件走 WebSocket。
- 接入：经 `apps/relay` 连到 core 的 remote gateway；不直接接 harness，不走 desktop control socket。
- 当前 MVP 功能：扫码/手动配对、session.list、新建会话、session 聊天与流式事件、审批回答、取消、设置/断开、重连。
- 会话列表订阅 `/events` 的 `session.updated` / `session.deleted` / `session.settled`，新建、归档、改名、删除会立即刷新；60 秒轮询只作丢帧兜底。
- 新建会话时 agent 列表来自 core `harness.list`，目录来自 `workspace.dirs`；目录选择器可调用 `workspace.mkdir` 新建文件夹。mobile 不写死 harness，也不手输桌面路径。
- UI 约束：只用 gluestack v5 + UniWind + ChatAI；不引入 HeroUI、NativeWind、`@expo/ui`、Unistyles 或第二套组件/样式系统。ChatAI 的 Markdown 用内置实现，暂不另加 Markdown/高亮库。
- 构建：`pnpm install --node-linker=hoisted`，再 `pnpm exec expo prebuild --platform android`；或使用 `.github/workflows/mobile-builds.yml` 在 Linux CI 构建 release APK。
- 安全边界：当前 relay/core remote 是 LAN 明文 HTTP/WS + bearer token，仅用于可信网络；E2EE 尚未实现，不能当作公网产品能力。
- iOS：工程保持可构建；实际安装包需要 macOS/Xcode 与 Apple 签名/TestFlight，本地 Windows 无法产出。

契约与验收见 [`docs/subsystems/mobile.md`](../../docs/subsystems/mobile.md)，UI 决策见 [`docs/decisions/0015-mobile-ui-stack.md`](../../docs/decisions/0015-mobile-ui-stack.md)。
