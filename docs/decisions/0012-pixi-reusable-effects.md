# 0012 PixiJS 作为可复用效果层

- 日期：2026-12-01
- 状态：已采纳；扩展 0011，并替代其中“Pixi 只用于模型选择器 / 单 Application”的限制
- 关联：0011 PixiJS 只做视觉效果层

## 背景

空会话需要一个 GPU 字符场和点击波纹；模型选择器的周期表效果仍需要独立的 Dialog 效果 canvas。两者生命周期不同：背景在空会话期间常驻，选择器只在 Dialog 打开时出现。若强行把背景和选择器塞进同一个 canvas，切换时会把背景 canvas 移走，且模型选择器关闭后无法自然恢复。

## 结论

- PixiJS 仍是纯视觉效果层，不承载文本、焦点、键盘、输入法或业务数据；`aria-hidden`、`pointer-events: none`、DOM 是唯一交互事实源。
- 允许两个按需创建的 Pixi `Application`：
  - `getPixiBackgroundHost()`：空会话背景，常驻但只在新建会话为空时挂载；
  - `getPixiEffectsHost()`：模型选择器等 Dialog 效果层，沿用 0011 的单场景 host。
- 两者都通过动态 `import('pixi.js/unsafe-eval')` + `import('pixi.js')` 加载，不进入首屏静态 chunk；背景初始化失败或 WebGL 丢失时保留 CSS 光晕，不阻塞空状态和 composer。
- 背景 application 使用独立 ticker，最高 30fps；空闲时字符与 aura 完全静止，只有点击空白处才启动波纹，波纹结束后重新冻结；`prefers-reduced-motion` 时限制为 2fps 并冻结字符与波纹；组件卸载、文档隐藏时停止/释放。
- 背景字符场使用 glyph atlas + Sprite，不使用逐字 `Text`；新会话背景支持「打水漂 / 波纹 / 无」，默认打水漂；打水漂是一颗石子随机向任意方向跳 3–5 下的点击反馈，只产生局部字符提亮、椭圆水环和卡通水花，不注入波纹模式的径向波源；波纹模式本身只生成一个缓慢扩散的椭圆水环和局部字符提亮，不移动整个字符场。两者都只做装饰，不编码上下文/token 数据。
- 不引入 `pixi-filters`、`@pixi/react`；效果优先用 Sprite/Graphics/Container。
- 0011 中关于模型选择器 DOM 语义、动态加载、CSP、降级和 `prefers-reduced-motion` 的规则继续有效；其中“每个窗口只保留一个 Pixi Application”由本条扩展为“一个背景 Application + 一个 Dialog 效果 Application”。

## 后果

- 新会话背景可在 Pixi 内单独暂停、销毁，不受模型选择器 canvas 移动影响。
- 同时打开空会话和模型选择器时最多两个 WebGL 上下文；均按需创建，背景可 CSS 降级。
