## 改了什么

<!-- 一句话说清目标；一个 PR 只做一件事 -->

## 怎么验证的

- [ ] `just check` 全绿，head `<sha>`
- [ ] 关键行为手工跑过（写命令与结果）
- [ ] UI 改动已说明使用的 shadcn/Radix 组件；没有自写 primitive、滚动或 focus 逻辑
- [ ] 涉及 browser pane：说明原生视图的隐藏/恢复与 untrusted 边界
- [ ] 滚动改动有 wheel/trackpad 测试：离开底部不反弹，流式内容只在底部跟随

## 没验证什么

<!-- 空着等于没写 -->

## 契约与子系统

<!-- 影响的 contracts/ 与 docs/subsystems/；没有写「无」 -->

## 回退方式
