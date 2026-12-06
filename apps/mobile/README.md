# mobile

手机端应用，覆盖 iOS 与 Android：配对、会话、聊天、审批与远程使用。

- 技术栈：React Native + Expo + TypeScript + Expo Router；native build 使用 Expo prebuild/dev client。
- 接入：经 `apps/relay` 连到 core 的 remote gateway；不直接接 harness，不走 desktop control socket。
- 当前 MVP：扫码/手动配对、session.list、新建会话、session 聊天与流式事件、审批回答、取消、设置/断开、重连。
- 会话列表订阅 `/events` 的 `session.updated` / `session.deleted` / `session.settled`，新建、归档、改名、删除会立即刷新；60 秒轮询只作丢帧兜底。
- 构建：`pnpm install --node-linker=hoisted`，再 `pnpm exec expo prebuild --platform android`；或使用 `.github/workflows/mobile-builds.yml` 在 Linux CI 构建 release APK。
- 安全边界：当前 relay/core remote 是 LAN 明文 HTTP/WS + bearer token，仅用于可信网络；E2EE 尚未实现，不能当作公网产品能力。
- iOS：工程保持可构建；实际安装包需要 macOS/Xcode 与 Apple 签名/TestFlight，本地 Windows 无法产出。
