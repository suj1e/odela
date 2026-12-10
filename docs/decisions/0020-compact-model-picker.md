# 0020 模型选择器收敛为单个紧凑 Popover

- 日期：2026-12-10
- 状态：已采纳
- 关联：0011 / 0012（Pixi 效果层）

## 背景

模型选择器同时有紧凑 Popover 和 18×7 周期表 Dialog。用户需要搜索全部模型、直接在同一个面板里浏览并调整推理等级；两个入口造成重复、滚动和焦点回收复杂，且完整 Dialog 是 0012 中第二个 Pixi Effects Application 的唯一使用者。

## 结论

- 只保留一个紧凑 Popover：顶部搜索、全部匹配模型滚动列表、底部固定推理滑块。
- 删除完整模型 Dialog、周期表、详情井、溢出列表和对应 Pixi effects/`getPixiEffectsHost`。
- 推理等级在触发器中用文字显示；上下文窗口不再放在模型触发器里。
- 背景 ocean 的 `getPixiBackgroundHost` 保留；0012 的“两个 Pixi Application”现状由本条收敛为一个背景 Application。
- 模型搜索、选择和 thinking 写入逻辑不变。

## 复审条件

- 模型目录大到需要虚拟滚动或分组导航；
- 需要独立的模型详情/认证页；
- 未来重新引入第二个 Dialog 视觉效果，需要新的 ADR 说明 renderer 生命周期。

## 后果

- 少一套 Dialog 状态、Pixi effects 和约 400 行 CSS/组件；
- 模型列表承担全部滚动；超过数百个模型时需要评估虚拟滚动；
- 第一次打开 Popover 的搜索输入会成为焦点，不再自动聚焦选中模型行。
