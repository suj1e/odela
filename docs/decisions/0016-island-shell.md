# 0016 桌面 shell 采用 island 布局

状态：被 0018 取代（2026-12-08）

## 背景

旧桌面 shell 是三列 full-bleed：sidebar、chat、right dock 贴边，用 1px 边框分隔，没有外层 padding 或独立卡片。它紧凑，但三个区域像一条连续的控制台，层级只靠边框表达。

Harbor 原型验证了另一种方向：canvas 作为工作台底面，sidebar、chat、right dock 是三块 surface island，用间距、圆角和浅阴影分层。它更像一个桌面工作台，而不是三段拼接的面板。

## 决策

- 桌面主体是 canvas；外沿与列间默认 1.2px（设置 → 外观可调，0.5–4px），列间用透明 `ResizableHandle`，不画 1px 分隔线。
- chat、right dock 默认是 surface island：12px 圆角、1.2px border（跟随设置）、`--shadow-raised`，统一 `overflow-hidden`；左侧栏默认 full-bleed，可在设置 → 外观开启 island。
- 设置等大型 utility modal 也用同一套 island：canvas 外壳、左侧导航 island、右侧内容 island、底部操作 island。
- 36px 原生标题栏保持 canvas；不把标题栏做成 island。
- chat island 内部继续承载 header、消息流和 composer；composer 不再单独套一层卡片。
- browser pane 的 `WebContentsView` 不可被 CSS 圆角裁切：内容区在 island 内 inset 4px，native bounds 随之收窄；全局弹层仍先隐藏/挂起 view。
- sidebar / right dock 收起后 chat island 占满剩余宽度；right dock 最大化保留 sidebar，right island 占满 workspace。
- 不做四向 docking，也不把 island 做成可自由拖拽的卡片。

## 替代方案

- **full-bleed 三栏**：宽度利用率最高，但层级弱，和 Harbor 的原型目标不符。
- **Quay（只让 chrome 浮起）**：日常使用更稳，但 island 感弱；保留为后续窄屏/专注模式候选。
- **Atoll（icon rail + 底部 dock）**：辨识度最高，但 dock 发现性差，暂不采用。

## 代价

- 可用内容宽度减少约 2×1.2px + island border；窄窗口更明显。
- island 阴影和大面积 surface 增加绘制成本；只用静态阴影，不做 blur/每帧动画。
- browser 原生视图必须单独处理 inset，不能靠 `overflow-hidden` 解决。
- light canvas 从 `#fbfaf6` 调整为 `#f3f0e8`，窗口背景、browser view 背景同步；这是 island 分离度所需的 token 调整。
