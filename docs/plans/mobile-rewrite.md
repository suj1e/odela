# mobile 全量重构执行计划

状态：主体完成；iOS 已验收；Android debug APK 构建、配对/会话/聊天/暗色/审批样例已验收；真实 harness 审批与键盘极端场景待补。目标栈见 [`../decisions/0015-mobile-ui-stack.md`](../decisions/0015-mobile-ui-stack.md)；契约见 [`../subsystems/mobile.md`](../subsystems/mobile.md)。

## 目标

把 `apps/mobile` 的 UI、样式、状态、存储与实时连接一次性换成：

- Expo SDK 59 + React Native + TypeScript + Expo Router
- gluestack-ui v5 + UniWind（Tailwind CSS 4）
- gluestack ChatAI；Markdown 用 ChatAI 内置实现
- FlashList、Reanimated、Gesture Handler
- Zustand + TanStack Query
- Expo SQLite（缓存/outbox）+ Expo SecureStore
- WebSocket（RN 内置）

**不保留旧 Unistyles UI、旧手写 primitive 或兼容 shim。** mobile 的 workspace 协议与 core 行为不变；重构只换客户端。

## UI/UX 门禁

每个 Wave 都必须按 Expo 官方设计技能与通用设计审查执行：

- `expo-design-system`：token 只来自 `global.css`；颜色、间距、字号、圆角不写魔法值。
- `expo-native-ui`：平台语义、Safe Area、键盘、四态、可访问性、触控目标。
- `expo-animation`：按压反馈 100–150ms；sheet/modal 用平台或 gluestack 默认；不做装饰性动画；尊重 reduced motion。
- `impeccable` Operate 模式：层级、留白、状态、文案、错误恢复、空态；禁止卡片堆砌、渐变文字、emoji 图标、无意义装饰。
- `emil-design-eng`：按压反馈、可中断动效、正确的 easing/时长、键盘与手势细节。

验收前必须看真实渲染结果（iOS 模拟器 + Android；至少暗色/浅色各一张），不是只看 typecheck。

## 版本基线

在 Expo SDK 59 允许范围内取最新；原生依赖必须走 `expo install`，不手写 npm latest。

| 包 | 目标 |
| --- | --- |
| `expo` | 58.1.x |
| `expo-router` | 58.0.x，由 Expo 解析 |
| `gluestack-ui` | 5.0.3（CLI） |
| `@gluestack-ui/core` | 5.0.16 |
| `@gluestack-ui/utils` | 5.0.6 |
| `uniwind` | 1.14.0 |
| `tailwindcss` | 4.3.x |
| `@shopify/flash-list` | 2.3.x |
| `zustand` | 5.1.x |
| `@tanstack/react-query` | 5.108.x |
| `expo-sqlite` | ~58.0.18 |
| `expo-secure-store` | ~58.0.3 |
| `react-native-reanimated` | 4.7.1（SDK pin） |
| `react-native-worklets` | 0.13.0（SDK pin） |
| `react-native-gesture-handler` | ~3.3.0（SDK pin） |

不要升级到 npm 上更高的 Reanimated / Worklets / Gesture Handler；先跑 `npx expo install --fix` 与 `npx expo-doctor`。

## 目标结构

```txt
apps/mobile/
  global.css                    # UniWind + design tokens
  metro.config.js               # withUniwindConfig
  app/                          # 只放路由
    _layout.tsx
    index.tsx
    pair.tsx
    sessions/index.tsx
    sessions/new.tsx
    sessions/[id].tsx
    settings.tsx
  src/
    components/ui/              # gluestack v5 生成组件
    components/chat/            # gluestack ChatAI 生成组件
    components/                 # 领域组件
    db/                         # SQLite schema、migration、cache
    hooks/
    store/                      # Zustand
    workspace/                  # workspace client、协议、socket、adapter
```

- `app/` 不放假组件、类型或工具。
- `src/theme/` 删除；token 只在 `global.css` 与 gluestack provider 配置里。
- 旧 `*-styles.ts`、旧 `src/components/*`、`src/theme/` 在最终清理阶段删除。
- 不 import desktop 代码；只依赖 `contracts/` 生成的协议类型。

## 阶段

### Wave 0：Spike（先验证再删旧）

目标：确认 gluestack v5 + UniWind 在 Expo 59 / RN 0.89 / React 19.3 上能跑。

- 新分支，不改 main 的旧 UI。
- 用 `npx gluestack-ui@latest init` 选择 **UniWind**。
- 接 `GluestackUIProvider`、`global.css`、Metro。
- 只做三个样张：
  1. 一个 gluestack Button/Input/FormControl 表单
  2. 一个 Actionsheet 或 BottomSheet
  3. 一个 ChatAI Conversation + PromptInput（静态数据）
- iOS 模拟器 + Android APK 各跑一次。
- 记录：启动、键盘、sheet、暗色/浅色、构建失败点。

**出口**：三页在两端可交互，`expo-doctor` 无阻塞错误。失败就停止，不进入全量删除。

### Wave 1：基础壳与主题

- 删除 `react-native-unistyles` 的 Metro/Babel 接入。
- 装 UniWind；`global.css` 定义 canvas、surface、text、brand、border、radius、spacing、typography。
- 根布局顺序：`GestureHandlerRootView` → `GluestackUIProvider` → `QueryClientProvider` → `Stack`。
- 保留 Expo Router 路由与深链；不重命名 URL。
- 统一 loading / error / empty / content 四态组件。

**出口**：应用能启动，主题、暗色、Safe Area、键盘正常；旧 Unistyles 不再参与渲染。

### Wave 2：配对与设置

- `pair.tsx`：扫码/手动输入、配对提交、错误与重试。
- `settings.tsx`：连接状态、检查连接、断开确认。
- 用 gluestack `Button`、`Input`、`FormControl`、`AlertDialog`、`Badge`、`Spinner`。
- 删除对应旧样式与手写按钮/输入。

**出口**：配对、断开、重连、错误令牌路径可用。

### Wave 3：会话列表与新建会话

- `sessions/index.tsx`：FlashList、搜索、状态分组、下拉刷新、空态/错误态。
- `sessions/new.tsx`：agent 列表来自 `harness.list`；目录来自 `workspace.dirs` / `workspace.mkdir`。
- 目录选择器用 gluestack `Actionsheet`/`Modal` + `Input` + `Button`；不手写全屏 Modal。
- 删除 `new-session-styles.ts`、`folder-picker.styles.ts`、旧目录选择器。

**出口**：手机新建目录、创建会话、桌面实时出现；失败保留输入并显示错误。

### Wave 4：聊天与审批

- 用 gluestack ChatAI 生成 `components/chat/`：Conversation、Message、MessageResponse、PromptInput、Attachments。
- 写 `workspace/message-adapter.ts`：把 workspace message/parts 映射成 ChatAI 使用的消息结构；不要接 Vercel `useChat`，数据源仍是 core。
- Markdown：先用 ChatAI 内置 `react-native-markdown-display`；长流式/代码块验收后，如不足只替换 `MessageResponse`。
- 审批：用 gluestack `Modal` 的 bottom sheet / FormControl / Radio / Input / Textarea；替换旧 `ui-request-sheet`，不引入 `@expo/ui`。
- 保留真实工具、推理、图片、失败与取消状态；不伪造 UI。

**出口**：prompt 流式、tool、reasoning、审批 select/confirm/input/editor、timeout、取消与失败重试全通过。Pi 1.10 没有 ask/form。

### Wave 5：SQLite、WebSocket 与离线

- 只保留一个 WebSocket 连接：`workspace/socket.ts` 统一重连、退避、心跳、订阅分发；不要每个 hook 各开一条。
- `session.list` / `session.get` 作为重连后的权威快照；事件只做增量。
- Expo SQLite：
  - transcript 缓存
  - 待发送 prompt 的 outbox
  - 同步游标与 schema version
  - 不存 token
- SecureStore 继续只存配对信息/令牌；不把 token 写 SQLite 或日志。
- 后台恢复、断网、relay 重启各验证一次。

**出口**：断网可读缓存；恢复后不重复发送；连接断开不显示空列表。

### Wave 6：删除旧实现与验收

- 删除 `src/theme/`、旧 `src/components/*`、旧 `*-styles.ts`、旧 `ui-request-sheet`、旧 `folder-picker`、Unistyles 依赖。
- 删除旧 `@gorhom/bottom-sheet` 直接用法；如果 gluestack 生成组件仍依赖 gorhom，保留依赖但不再自写 sheet。
- 跑：
  - `pnpm --dir apps/mobile typecheck`
  - `npx expo-doctor`
  - `pnpm --dir apps/mobile exec expo prebuild --clean` + iOS/Android 构建
  - `just check`
- 手工/自动化流程：配对、会话列表、新建目录/会话、prompt、审批、取消、重连、暗色/浅色、长 Markdown。
- 更新 `docs/status.md` 与 `docs/milestones/m2.md` 的完成状态。

## 验证清单

- [ ] gluestack v5 + UniWind 在 Expo 59 两端可构建
- [ ] `expo-doctor` 无原生版本冲突
- [ ] `pnpm --dir apps/mobile typecheck` 通过
- [ ] 配对与断开
- [ ] 会话列表实时刷新
- [ ] 新建目录 + 新建会话
- [ ] prompt 流式、abort、重连
- [ ] 审批 select/confirm/input/editor、timeout、取消
- [ ] 断网缓存与 outbox 不重复发送
- [ ] 暗色/浅色、键盘、Safe Area
- [ ] 长 Markdown / 代码块
- [ ] `just check`
- [ ] 旧 Unistyles 组件与样式已删除

## 风险

| 风险 | 处理 |
| --- | --- |
| gluestack v5 + UniWind 与 Expo 59 实际不兼容 | Wave 0 阻断；不删旧 UI，直接停止 |
| ChatAI 内置 Markdown 不满足 | 只替换 `MessageResponse`，不另起 Markdown 栈 |
| gluestack BottomSheet 依赖 gorhom | 保留该 peer；不自写第二套 sheet |
| SQLite 缓存与 Query 重复 | SQLite 只做离线缓存/outbox；TanStack Query 管远端状态 |
| token 进入 URL/日志 | 继续用 SecureStore；WebSocket 连接避免把 token 写日志 |
| 全量重写范围失控 | 按 Wave 交付；每波独立可验证，最后一波才删旧代码 |
