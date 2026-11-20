# 契约

应用之间的协议、事件、错误码只在这里定义。`apps/` 里的代码是实现，不是事实源。

## 放什么

- 消息与事件 schema：字段、类型、必填、默认值。
- 错误码与重试语义。
- 版本与兼容规则。
- 连接生命周期：建立、心跳、断线、重连。

## 规则

- 一个边界一个文件：`contracts/<boundary>.md` 或对应的 schema 文件。
- 改动必须同 PR 更新所有消费方与 `docs/subsystems/`。
- 优先做加法；破坏性变更升版本并写迁移。
- 字段名、事件名、错误码是公开 API，改名等于破坏性变更。
- 生成代码进构建，不手抄协议。

## 当前

M1 第一批协议，不是 M2：

- `contracts/workspace.md`：desktop ↔ core 的命令、事件、快照、错误码、版本。
- `contracts/control.md`：`odela` CLI ↔ desktop 的能力清单、命令、权限、错误码。

先写 schema，再生成类型，再实现；harness 的 stdio 协议是 core 内部实现，不进 `contracts/`。

`contracts` 是独立 Go module；消费方用本地 `replace` 指向它。发布后去掉 replace，换正式版本。

M2 再加 relay / mobile 的协议。
