# 0019 上下文装饰采用可插拔 registry，玻璃球使用 Three.js

- 日期：2026-12-10
- 状态：已采纳
- 关联：0011 / 0012（PixiJS 效果层）、0018（两区域 shell）

## 背景

上下文 Dialog 原有一个 WebGL2 水试管。产品希望把它换成更精致的玻璃球液面，并允许以后增加或移除装饰；装饰不能承载数据，也不能让 Context Dialog、设置页或首屏静态依赖某个 3D 引擎。

## 选项

1. 继续维护水试管：改动小，但视觉和 Three.js 玻璃折射的差距明显。
2. 用 `@pixi/3d`：复用现有 Pixi renderer，但 0.1.0 较新，透明传输与液体折射的实现风险高。
3. 用 Three.js：透明玻璃、液体裁剪、HDR 环境、焦散/气泡的可控性最好；代价是新依赖、WebGL 生命周期和更大的懒加载 chunk。
4. 只用 CSS/SVG 静态球：最轻，但没有实时玻璃折射和液面反馈。

## 结论

- 上下文装饰由 `contextVisual` 设置控制：`glass-orb` / `none`，默认 `glass-orb`。
- 装饰通过 `features/context-visuals` registry 注册；registry 只放元数据（id、labelKey、Dialog/slot 宽度、动态 loader）。
- `ContextVisualSlot` 用 `lazy` 加载具体模块；设置页、Context Dialog 和首屏只读元数据，不静态导入 Three。`none` 不加载 chunk。
- 当前唯一实现是 `glass-orb`，使用 Three.js。它：
  - 只有一层 transmission（玻璃壳）；液体是不透明、被水平剪裁面裁切的球体；
  - 不做底座、地面阴影、背景光环或焦散线；
  - 液面气泡只放在真实液面；hover/click 是纯装饰反馈；
  - canvas `aria-hidden`，不承担数据或键盘路径；数据仍在右侧 DOM；
  - WebGL2 不可用、context lost 或模块失败时使用 CSS fallback；遵守 `prefers-reduced-motion`；
  - 关闭 Dialog 立即停止 RAF 并释放 renderer、材质、几何和纹理。
- Three 只允许出现在 context visual 模块内；不得变成通用 3D 栈，也不得替换 Pixi 背景效果层。
- 新增装饰 = shared id + registry entry + 一个模块 + i18n label；设置页和 Dialog 不改。删除装饰 = 移除 registry entry/id；旧配置由 `parseSettings` 回默认值。

## 复审条件

- `@pixi/3d` 成熟且能替代 Three 而无需第二套 renderer；
- Three chunk、GPU 占用或 WebGL 上下文数量成为问题；
- 装饰需要承载数据、键盘交互或通用 3D；
- 新增第二种装饰需要不同的 Dialog 布局或生命周期。

## 后果

- 多一个仅按需加载的 Three.js chunk；设置 page 和首屏不承担它的体积。
- Context Dialog 宽度由 registry 的 `dialogWidth` 决定；`none` 回到 560px 单列。
- 需要维护 WebGL fallback、reduced-motion、生命周期和 registry 测试。
- 0011 / 0012 的 Pixi 规则继续适用于背景和模型选择器；Three 例外仅限本 ADR。
