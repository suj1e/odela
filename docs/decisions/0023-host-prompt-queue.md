# 0023 core 持有待发送 prompt 队列

## 背景

Pi 提供 `streamingBehavior: steer | followUp` 和 `clear_queue`，但没有单条队列的 remove/promote RPC。要让 GUI 的每条 Next 消息都有可用的“立即插入”和“删除”，不能把 Pi 的队列当成唯一事实源，也不能用 clear + 重发伪造。

## 决定

- core 的 session 持有尚未交给 harness 的 follow-up 队列。
- 运行中收到的 follow-up 入 core 队列，不发给 Pi；turn 结束（`session.settled`）后按 FIFO 发送下一条。abort / shutdown 不自动发送；error 允许继续发送下一条以恢复队列。
- 队列行的删除直接操作 core 队列；箭头把该条以 `steer` 发给 Pi 并移出队列。
- Pi 已持有的 steering / follow-up 外部队列仍只读；`clear` 同时清理 core 队列与 Pi 队列。
- `queue.remove` / `queue.promote` / `queue.clear` 的桌面入口由 core 聚合后的 capability 控制，不按 Pi 的 adapter 能力隐藏。
- 当前 turn 的执行、模型、审批、压缩和工具策略仍由 Pi 拥有；core 只增加 prompt 发送调度，不复制 Pi 状态机。

## 后果

- GUI 可以真实支持单条删除和立即插入，不依赖不存在的 Pi RPC。
- 队列在 core 内存中；core 重启会丢失未发送项，需要在后续持久化时补。
- Pi TUI 与 GUI 同时使用时，Pi 外部队列项保持只读；不同时使用是当前约定。
