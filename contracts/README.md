# 契约

应用之间的协议、事件、错误码只在这里定义。`apps/` 里的代码是实现，不是事实源。

## 放什么

- OpenAPI 3.0 文档：命令、响应、事件 schema、错误码、版本。
- 协议说明、兼容规则、连接生命周期。
- 生成规则；生成的 Go 代码不放这里。

## 规则

- 一个边界一个文件：`contracts/workspace/v1.openapi.yaml`、`contracts/control/v1.openapi.yaml`。
- 改动必须同 PR 更新消费方与 `docs/subsystems/`。
- 优先做加法；破坏性变更升版本并写迁移。
- 字段名、事件名、错误码是公开 API，改名等于破坏性变更。
- 生成代码进构建，不手抄协议。

## 代码放哪

- `contracts/` 不是 Go module，也没有 `go.mod`。
- 生成物放各 app 内部：`apps/core/internal/protocol/`、`apps/desktop/internal/protocol/`。
- 同一份 OpenAPI 可以生成到多个 app；重复的是生成代码，不是手写代码。
- 每个 app 自己 `go.mod`，不共享 Go 包，不需要 replace。

## 生成

- 工具：`oapi-codegen`，只生成 types。
- 文件中用 `oneOf` + `discriminator` 表达命令/事件联合。
- 实际传输是本地 JSONL；OpenAPI 的 path 只描述逻辑请求/响应，不是 HTTP 服务。
- `scripts/contracts.mjs` 负责调用生成器，写进 core/desktop；生成文件标记 `DO NOT EDIT`。
- `just check` 校验生成物是否过期。

## 当前

M1 第一批协议：

- `contracts/workspace/v1.openapi.yaml`：desktop ↔ core 的命令、响应、事件、快照、错误码、版本。
- `contracts/control/v1.openapi.yaml`：`odela` CLI ↔ desktop 的能力清单、命令、权限、错误码。

先写 OpenAPI，再生成到 app，再实现；harness 的 stdio 协议是 core 内部实现，不进 `contracts/`。

M2 再加 relay / mobile 的协议。
