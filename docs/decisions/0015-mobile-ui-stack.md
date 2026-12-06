# 0015 mobile UI 采用 gluestack-ui v5 + UniWind

- 日期：2026-12-06
- 状态：已采纳

## 背景

mobile 现有 UI 是自建 Pressable / TextInput / Modal 组合，样式系统是 `react-native-unistyles`。组件复用、交互状态、弹层和聊天界面都靠手写，维护成本高，也容易与桌面 UI 形成两套习惯。

目标是选一套成熟、组件覆盖广、能长期维护的 mobile UI 栈，并接受一次全量重构，不为旧实现保留兼容层。

## 选项

1. **HeroUI Native**：组件完整、版本矩阵贴近 Expo 58；但 AI 组件属于 Pro，且必须引入 Uniwind，和现有 Unistyles 冲突。
2. **NativeWind v5 + gluestack-ui v5**：className 生态成熟，但 NativeWind v5 当前是 RC，依赖 `react-native-css` RC，性能与稳定性风险高。
3. **gluestack-ui v5 + UniWind**：Tailwind CSS 4、Metro-only、无需 Babel preset 与 ThemeProvider；gluestack v5 官方支持，ChatAI 免费；代价是放弃 Unistyles 与平台原生控件。

## 结论

采用 **gluestack-ui v5 + UniWind**：

- UI 组件用 gluestack v5 的 copy-paste 源码，放在 `src/components/ui/`。
- 样式只用 UniWind（Tailwind CSS 4），不引入 NativeWind。
- 聊天用 gluestack ChatAI；Markdown 用它内置的 `react-native-markdown-display`，暂不引入第二套 Markdown/高亮栈。
- 导航用 Expo Router；列表用 FlashList；动画/手势用 Expo SDK 对齐的 Reanimated / Gesture Handler。
- 远端状态用 TanStack Query，本地状态用 Zustand；Expo SQLite 只做缓存/outbox，令牌只放 SecureStore。
- 旧 Unistyles 组件、样式和 `@gorhom/bottom-sheet` 直接删除，不写兼容 shim；gluestack 自身需要 gorhom 的组件除外。

理由：UniWind 是稳定版且 gluestack v5 官方支持；NativeWind v5 仍是 RC。ChatAI 让聊天界面不用从零拆，且不需要 HeroUI Pro。

## 复审条件

- UniWind 或 gluestack v5 在 Expo 58 / RN 0.88 / React 19.3 上出现阻塞性兼容问题。
- ChatAI 内置 Markdown 无法满足流式、长代码块或可访问性要求，且局部替换成本过高。
- 产品需要 web 端复用 mobile UI。
- gluestack v5 或 UniWind 的主版本升级引入不可接受的重写。

## 后果

- 变容易：表单、弹层、列表行、聊天输入与消息结构有统一来源；样式 token 只在 UniWind/global.css 维护。
- 变难：放弃 Unistyles 和平台原生控件；gluestack 组件是本地源码，升级要手动同步；NativeWind 生态资料不能直接照搬。
- 必须同步：`apps/mobile/README.md`、`docs/subsystems/mobile.md`、`docs/tech-design.md`、`docs/coding-standard.md`、`AGENTS.md`、`docs/plans/mobile-rewrite.md`。
