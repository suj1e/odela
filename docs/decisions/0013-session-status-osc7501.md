# 0013 会话状态采用 OSC 7501 五态 + 显式 seen

## 状态

已采纳。替换 core 文档中「`connected=false` 即 `blocked`」的旧结论。

## 背景

安装或 core 重启后，所有非 `done` 的历史会话被写成 `blocked`。`blocked` 同时表示：

- 等待审批/问题
- 进程未附着
- 历史会话未打开

用户无法区分真正的阻塞和只是没加载，且必须点开会话才恢复 `idle`。

`done` 也存在同样的问题：当前会话一完成就自动 `session.seen`，打开会话时 `attach` 又把状态写成 `idle`，导致 Done 基本不可见。

## 决策

### 状态值

`Session.status` 只使用 OSC 7501 的五个值：

```text
idle | working | done | blocked | error
```

不增加 `unknown`。进程是否附着由 `connected` 表示，不能用状态值代替。

### blocked

- 只在存在待处理的 `ui.requested` 时为 `blocked`
- 必须带 `blocked.kind`
- 多个待处理请求时，处理完一个但仍有剩余，继续保持 `blocked`
- 重启、detach、abort 时清空待处理 UI，状态回到 `idle`
- 禁止因为 `connected=false` 写 `blocked`

### done / error

- `done` 和 `error` 是未读结果，保留到显式 `session.seen`
- 新增 `completionSeq`，每完成一轮工作递增；`done` 和 `error` 都算完成
- 新增 `seenSeq`，记录已确认的完成序号
- `session.seen` 携带 `completionSeq`；旧 ack 不能清除新的完成
- `error` 带可展示的错误详情

### 启动 / attach / detach

| 情况 | 状态 |
| --- | --- |
| 持久化 `done` | 保留 |
| 持久化 `error` | 保留 |
| 持久化 `idle` | 保持 `idle` |
| 持久化 `working` | `idle` |
| 持久化 `blocked` | `idle`，清空 `blocked` |

`attach` 不再无条件写 `idle`；`connected` 单独维护。

### seen 触发

- 用户点击会话行、显式聚焦或发送新消息时发送 `session.seen`
- 应用启动自动选中、`SessionView` 挂载、读取 transcript、仅渲染完成都不发送 seen
- 当前会话完成也保留 Done，直到用户显式操作

### 客户端

最终只维护一份 server 级 `seenSeq`，桌面、手机、CLI 共享同一收件箱：任一客户端确认后，所有客户端看到 `idle`。本期不做 per-client seen。

### 兼容

破坏性变更，不写旧状态迁移：

- 旧客户端、旧字段不做 dual-write
- 旧 schema 不迁移
- 旧 session metadata 不保证可读
- native transcript 文件可以保留，但不参与新状态逻辑

## 后果

- 历史会话不再出现假 Blocked
- `connected=false` 的 idle 会话在 UI 中显示未连接，而不是 Blocked
- Done/Error 可稳定展示并在显式确认后清除
- 需要同步修改 contracts、core、desktop、mobile 的 seen 调用、文档和测试
- 多客户端共享 seen 是刻意的产品取舍，不是 Herdr 的 per-client 语义

## 关联

- OSC 7501: https://www.superlogical.com/rex/docs/build/program-status
- Herdr 状态语义: https://herdr.dev/tui/docs/agents/
- Herdr done/seen: https://herdr.dev/tui/docs/agent-automation/
- `docs/subsystems/core.md`
- `docs/design/ui-ux-standard.md`
