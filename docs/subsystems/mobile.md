# mobile

状态：gluestack v5 + UniWind 已落地；iOS 已验收；Android debug APK 构建与核心界面/流程验收通过；真实 harness 审批与键盘极端场景待补。执行计划见 [`../plans/mobile-rewrite.md`](../plans/mobile-rewrite.md)。

## 职责边界

- 只做 iOS / Android：配对、会话、聊天、审批、设置与远程使用；不复制桌面全部能力。
- 只经 `apps/relay` 访问 core 的 remote gateway；不直连 core，不使用 desktop control socket。
- UI 只用 `gluestack-ui` v5 + UniWind 的生成组件；聊天用 gluestack ChatAI，Markdown 用 ChatAI 内置实现。
- 不引入 HeroUI、NativeWind、`@expo/ui`、Unistyles 或第二套组件/样式系统；换栈先写 ADR。
- 不 import desktop 的组件、hooks、样式或状态；共享的只有 `contracts/` 生成的协议类型。
- `app/` 只放 Expo Router 路由；组件、状态、数据与存储放在 `src/`。

## 状态与数据

- core 是 session、transcript 与审批的事实源；mobile 不做第二套业务状态机。
- TanStack Query 持有远端状态与缓存；Zustand 只持有配对、UI、草稿等本地状态。
- Expo SQLite 只做 transcript 缓存、离线 outbox 与同步游标，不做事实源；迁移必须可重复执行。
- Expo SecureStore 只存配对信息与令牌；令牌不进 SQLite、日志或 WebSocket URL 以外的持久化。
- `/events` 用 WebSocket；断线重连后以 `session.list` / `session.get` 重新对齐，事件只做增量。

## 请求 sheet

- Pi 的 `confirm` / `select` / `input` / `editor` 用 gluestack `Modal` 的底部 sheet（bottom-aligned content），不用 `@expo/ui`，也不做居中 web modal。
- 只展示 `uiRequests[0]`，标题显示 `1 of N`；resolved 后切换到下一个。
- 标题、timeout、消息、错误在 sheet；内容滚动，主/次操作固定在底部安全区；所有操作最小 44pt。
- timeout 按 `createdAt + timeoutMs` 显示；最后 5 秒 warning；到 0 禁用操作，等 core `ui.resolved(timeout)` 关闭。
- overlay、硬件 Back、下滑都不静默取消；只允许显式 `Cancel request`。
- 提交失败保留草稿并显示错误，允许重试；远端已处理时随 `ui.resolved` 关闭。
- input/editor 的 value 不写 transcript、不写日志；Pi 1.10 没有 secret / multiple / ask / form / open_url。

## 会怎么坏

- WebSocket 断线、后台回收或 relay 重启：指数退避重连，保留最后快照，不能把断线显示成空列表。
- ChatAI 内置 Markdown 较旧：长流式消息、代码块或 LaTeX 出问题时，只替换 ChatAI 的 `MessageResponse`，不另起 Markdown 栈。
- gluestack v5 组件是 copy-paste 源码：升级或修 bug 必须改本地生成组件，并记录来源版本。
- SQLite schema 变化：必须写迁移；失败时回退到远端快照，不能阻塞会话可读。
- 弱网与首屏：严格区分 loading / error / empty / content；首载未完成不显示空态，失败保留缓存内容并给重试。
- 审批提交：成功后关闭 sheet；失败保留表单、显示错误并允许重试，不自动重发。
- Web 不是当前支持目标；不把 mobile UI 复用到 web。

## 怎么验证

- `pnpm --dir apps/mobile typecheck`
- `npx expo-doctor`，确认 Expo 59 原生依赖没有被手动升到不兼容版本。
- iOS 模拟器 + Android APK 实机流程：配对、会话列表刷新、新建目录/会话、prompt 流式、审批表单、取消、重连、暗色/浅色。
- 视觉门禁：按 `expo-design-system`、`expo-native-ui`、`expo-animation`，并用 `impeccable` Operate 模式检查层级、状态、触控目标、文案与错误恢复；截图验收，不只看 typecheck。
- 断网、后台恢复、错误令牌、空列表、长 Markdown/代码块各跑一次。
- 仓库门禁：`just check`（docs、layout、contracts、Go、desktop）。
