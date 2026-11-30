# 0011 PixiJS 只做视觉效果层

- 日期：2026-11-30
- 状态：已采纳

## 背景

模型选择器要从普通下拉改成 18×7 的二维周期表。周期表的聚光、邻近变暗、选中粒子和冲击波如果都用 DOM/CSS 实现，会产生大量节点、常驻 rAF 和难以控制的合成层；如果整块改成 canvas，又会失去文本、焦点、键盘、输入法和可测试性。滑块星尘随后按 Prism 原实现改为 22 颗 DOM/CSS 星尘，不引入 Pixi 表面。

## 选项

1. **纯 DOM/CSS**：依赖最少，但粒子与冲击波只能做有限近似，节点和动画成本高。
2. **PixiJS 画整个选择器**：效果最强，但文本、焦点、键盘、IME、可访问性和测试都要重做。
3. **DOM 画 UI，PixiJS 只画周期表效果层**：DOM 保留语义与交互，PixiJS 负责周期表的聚光、选中粒子和冲击波；滑块星尘/渐变仍用 DOM/CSS。

## 结论

选 3。

- `pixi.js` 固定 `8.23.0`，MIT；只通过动态 `import()` 在选择器打开时加载，不进入首屏 chunk。
- canvas 必须是 `aria-hidden="true"`、`pointer-events: none`；DOM 是唯一的文本、按钮、焦点和键盘事实源。
- 每个窗口只保留一个 Pixi `Application`；选择器打开时把共享 canvas 挂到对话框效果层，关闭时停止 ticker、移除场景和 canvas，Application 留给后续宠物/环境效果复用。
- `preference: 'webgl'`，`backgroundAlpha: 0`，`resolution: min(devicePixelRatio, 2)`，ticker 上限 60fps；`document.hidden` 或对话框关闭时停止。
- PixiJS v8 在严格 CSP 下会拒绝运行；先动态加载 `pixi.js/unsafe-eval`。该入口实际安装不使用 `eval` 的 polyfill，不放开 Electron 的 `unsafe-eval` CSP。
- 初始化失败、WebGL 上下文丢失或动态加载失败时隐藏 canvas，保留 CSS 动效；功能不依赖 PixiJS。
- 粒子池上限 120；不引入 `pixi-filters` 和 `@pixi/react`，先用 Sprite/Graphics 足够。滑块不挂 Pixi：22 颗星尘、energy 渐变和刻度是 CSS/DOM，和 Prism 的 `upstream-client.js` 一致。
- `prefers-reduced-motion` 或设置中的“减少动效”关闭 Pixi ticker 和 DOM 大动效；这是无障碍行为，不随 ultra 档位覆盖。
- 对话框需要自己的 canvas 才能出现在面板背景之上；因此共享 Application 的 canvas 在对话框打开时移动到对话框内，关闭后移出。同一时刻最多一个选择器，宠物后续复用同一个 Application 或独立的环境场景。

## 复审条件

- 首屏或安装包体积因 PixiJS 不可接受，或选择器打开延迟明显。
- Electron/Chromium 上 WebGL 初始化失败率不可忽略。
- 需要同时显示多个独立 Pixi 表面，单个 Application 无法满足。
- PixiJS 许可证或 v8 API 发生不兼容变化。
