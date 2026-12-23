## 改了什么

<!-- 一句话说清目标；一个 PR 只做一件事 -->

## 怎么验证的

- [ ] `just check` 全绿（含 check-docs / check-layout / check-contracts / check-components / check-go / check-desktop），head `<sha>`
- [ ] 关键行为手工跑过（写命令与结果）；涉及真实 `hc`/pi 时跑 `just e2e-m1` 或记录手测
- [ ] UI 改动跑过 `just smoke-desktop`（隐藏窗口）并说明使用的 shadcn/Radix/AI Elements 组合；没有自写 primitive、滚动或 focus 逻辑

## 没验证什么

<!-- 空着等于没写 -->

## 契约与文档

<!-- 影响的 contracts/（openrpc.json + schemas/）与 docs/；没有写「无」 -->

## 回退方式
