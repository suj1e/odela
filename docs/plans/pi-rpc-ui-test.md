# Pi RPC UI 用户测试指南

适用于 odela `0.1.66` 及以上版本，Pi `1.10.0`。

这份指南只从使用角度说明：怎么触发、看到什么算通过、哪些地方目前还不完整。

## 结果先说

Pi 1.10 的 RPC extension UI 共 9 种方法，当前都已接入：

- 双向：`confirm`、`select`、`input`、`editor`
- 单向：`notify`、`setStatus`、`setWidget`、`setTitle`、`set_editor_text`

但还不是生产级 100%。已知缺口见文末「已知限制」。

## 开始前

本机已经放好测试扩展：

```text
%USERPROFILE%\.pi\agent\extensions\odela-rpc-ui-test.ts
```

其他机器放到：

```text
~/.pi/agent/extensions/odela-rpc-ui-test.ts
```

操作：

1. 重启 odela。
2. 新建一个 Pi 会话。旧会话不会重新加载扩展。
3. 在输入框输入 `/rpc-ui`，确认能看到命令。
4. 测完后删除这个扩展文件，避免以后每个新会话都弹测试通知。

## 一、四种弹窗

逐个执行：

```text
/rpc-ui confirm
/rpc-ui select
/rpc-ui input
/rpc-ui editor
```

### 通过标准

- [ ] `confirm` 出现内联卡片，有 Deny / Allow
- [ ] `confirm` 点 X 或按 Esc 会真正取消，不是只隐藏卡片
- [ ] `select` 能选一个选项并提交
- [ ] `select` 未选择时不能提交
- [ ] `input` 显示灰色 placeholder
- [ ] `input` 提交后卡片消失，命令有结果通知
- [ ] `editor` 初始内容是多行文本
- [ ] `editor` 可以换行
- [ ] `editor` 用 `Ctrl+Enter` 或 `Cmd+Enter` 保存
- [ ] 请求未处理时，输入框不能发送新消息
- [ ] 请求未处理时，仍可以滚动聊天、看历史

## 二、超时

执行：

```text
/rpc-ui timeout
```

不要点任何按钮，等 5 秒。

### 通过标准

- [ ] 卡片显示剩余秒数
- [ ] 最后 5 秒有警示色
- [ ] 到 0 后卡片自动消失
- [ ] 扩展收到 `false`
- [ ] 不能通过超时变成“批准”

## 三、多个请求排队

执行：

```text
/rpc-ui queue
```

### 通过标准

- [ ] 只显示第一张卡片
- [ ] 右上角显示 `1 / 2`
- [ ] 回答第一张后，第二张出现
- [ ] 第二张回答后，两个结果都回到扩展
- [ ] 取消第一张时，第二张仍能继续处理

## 四、单向 UI

执行：

```text
/rpc-ui host
```

然后观察：

- [ ] 通知中心出现 info / warning / error 三条记录（不再弹顶部 toast）
- [ ] composer 上方出现状态文字
- [ ] composer 上方出现 widget
- [ ] composer 下方出现 widget
- [ ] 窗口标题或页面标题变成 `RPC UI title`
- [ ] 空输入框被填入 `RPC UI editor text`
- [ ] 12 秒后状态、widget、标题自动清除

手动清理：

```text
/rpc-ui clear
```

### 额外检查

先在输入框里输入一段文字，再执行：

```text
/rpc-ui host
```

预期：已有草稿不应被静默覆盖。

## 五、重连恢复

执行：

```text
/rpc-ui editor
```

不要回答，关闭 odela 窗口，再打开。

### 通过标准

- [ ] 重新打开后，编辑卡片还在
- [ ] 可以继续提交或取消
- [ ] 不会出现重复卡片

## 六、桌面和手机同时处理

前提：手机已经和桌面完成配对，并打开同一个会话。

1. 在桌面执行 `/rpc-ui queue`。
2. 桌面和手机都会显示请求。
3. 在桌面回答第一个。
4. 在手机回答第二个。

### 通过标准

- [ ] 两端显示同一个请求
- [ ] 一端提交后，另一端自动关闭
- [ ] 后提交的一端不会覆盖先提交的结果
- [ ] 手机使用底部 sheet，不是桌面式内联卡片
- [ ] 手机按钮和输入区域不被键盘遮挡

## 七、Composer shell (!)

在 composer 输入并执行：

```text
!printf 'a\n'; sleep 2; printf 'b\n'
```

### 通过标准

- [ ] `!` 进入 Pi bash 卡片，运行期间能看到 `a`，而不是等命令结束才一次性出现
- [ ] 结束后显示 exit code，重连后历史卡片仍在
- [ ] `!!` 运行结果标记为不进入上下文
- [ ] 运行中不能切换上下文标记

再执行一个长命令并点 Stop：

```text
!ping -n 30 127.0.0.1
```

- [ ] 卡片 Stop 能及时中断
- [ ] 中断后输入框恢复可运行

## 八、会话详情和导出

在左侧会话菜单里检查：

- [ ] `Session details` 打开统计面板
- [ ] 缺失的统计显示 `Unavailable`，不伪造 0
- [ ] `Export as HTML` 能选择保存位置并打开文件
- [ ] `Copy last reply` 复制最后一条助手回复

## 九、Compact、Retry 和 Fork

### `/compact`

在 composer 执行：

```text
/compact
/compact keep the migration decisions
```

通过标准：

- [ ] 直接从 composer 触发 core 压缩，不发送 prompt
- [ ] 时间线出现 `CompactionNotice`，不生成假的 assistant 消息
- [ ] 可选的自定义说明传入 core
- [ ] 带附件时拒绝执行并提示

### Retry 状态

用一个会触发自动重试的 provider / 网络错误，或使用测试扩展模拟：

- [ ] 重试中 composer 上方出现 `RetryBar`：attempt / delay / Stop
- [ ] Stop 调 `abort_retry`，重试取消后状态条消失
- [ ] 成功后状态条消失，不额外生成错误卡
- [ ] 最终失败显示错误，状态条消失
- [ ] 断线重连后 active retry 从 snapshot 恢复

### Fork session

在会话菜单执行 `Fork session`：

- [ ] 调用 `session.fork`（无 `entryId`），由 Pi `clone` 复制当前分支
- [ ] 没有消息级 fork 或 `get_fork_messages` 入口
- [ ] 成功后刷新会话列表，失败显示可读错误

## 十、隐私检查

用 `/rpc-ui input` 输入：

```text
secret-test-value
```

然后检查：

```text
%APPDATA%\odela\core\transcripts\*.json
%APPDATA%\odela\logs\core.log
```

### 通过标准

- [ ] `secret-test-value` 不出现在 transcript
- [ ] 不出现在 core 日志
- [ ] 不出现在 `ui.resolved` 的 answer 里

## 收口状态

0.1.66 已收口以下行为：

- [x] `status`、`widget`、`title` 随 session snapshot 恢复
- [x] `notify` 进入通知中心；窗口不在前台时发系统通知
- [x] `setTitle` 覆盖顶部栏标题，会话标题仍保留在侧边栏
- [x] 已有草稿时，`set_editor_text` 显示替换建议，支持撤销
- [x] 所有单向 host 文本统一去除 ANSI
- [x] 未知 dialog 方法自动取消，不让 Pi 等到 timeout
- [x] 手机端渲染 status、widget、title、notify 和 editor 建议

仍有测试覆盖差异：

- [ ] 手机端没有独立通知中心，notify 以 toast 呈现
- [ ] 真实扩展端到端只做手动验证，尚未加入 CI

## 清理

测试完成后删除扩展：

```powershell
Remove-Item "$HOME\.pi\agent\extensions\odela-rpc-ui-test.ts"
```

然后重启 odela，或新建会话使其不再加载。
