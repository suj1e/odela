# 契约

应用之间的协议、事件、错误码只在这里定义。`apps/` 里的代码是实现，不是事实源。

## 放什么

- JSON Schema：消息、事件、命令、错误码、版本。
- 协议说明、兼容规则、连接生命周期。
- 生成规则；生成的 Go 代码不放这里。

## 规则

- 一个边界一个 schema：`contracts/workspace/v1.schema.json`、`contracts/control/v1.schema.json`。
- 改动必须同 PR 更新消费方与 `docs/subsystems/`。
- 优先做加法；破坏性变更升版本并写迁移。
- 字段名、事件名、错误码是公开 API，改名等于破坏性变更。
- 生成代码进构建，不手抄协议。

## 代码放哪

- `contracts/` 不是 Go module，也没有 `go.mod`。
- 生成物放各 app 内部：`apps/core/internal/protocol/`、`apps/desktop/internal/protocol/`。
- 同一份 schema 可以生成到多个 app；重复的是生成代码，不是手写代码。
- 每个 app 自己 `go.mod`，不共享 Go 包，不需要 replace。

## 当前

M1 第一批协议：

- `contracts/workspace/v1.schema.json`：desktop ↔ core 的命令、事件、快照、错误码、版本。
- `contracts/control/v1.schema.json`：`odela` CLI ↔ desktop 的能力清单、命令、权限、错误码。

先写 schema，再生成到 app，再实现；harness 的 stdio 协议是 core 内部实现，不进 `contracts/`。

M2 再加 relay / mobile 的协议。
