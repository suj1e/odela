# 契约

应用之间的协议、事件、错误码只在这里定义。`apps/` 里的代码是实现，不是事实源。

## 结构

```txt
contracts/
├─ workspace/
│  ├─ v1.openapi.yaml
│  ├─ schemas/
│  │  ├─ message.json
│  │  ├─ tool.json
│  │  ├─ ui-request.json
│  │  ├─ event.json
│  │  └─ error.json
│  └─ examples/
│     ├─ message.json
│     ├─ tool.json
│     ├─ ui-request.json
│     └─ error.json
└─ control/
   ├─ v1.openapi.yaml
   ├─ schemas/
   └─ examples/
```

- `schemas/*.json` 是 JSON Schema，文件内带 `$schema`；不带 `.schema` 后缀，保证生成的 Go 类型名干净。
- `examples/*.json` 是 golden fixtures，由 schema 校验，不复制字段定义。
- `v1.openapi.yaml` 只做组合：`$ref` 到 schemas，不复制字段。
- 一个边界一个目录；M2 再加 `relay/`、`mobile/`。

## 生成

生成器不能直接吃跨文件 `oneOf`；必须先 bundle：

1. `redocly bundle` 每个边界到 `build/contracts/<boundary>.bundle.yaml`。
2. `oapi-codegen -generate types` 从 bundle 生成。
3. 写到 `apps/core/internal/protocol/`、`apps/desktop/internal/protocol/`；生成物标 `DO NOT EDIT`。
4. `just check` 重新生成到临时目录并 diff。

`scripts/contracts.mjs` 负责整条链；`build/contracts/*.bundle.yaml` 不提交。

## 规则

- 一个边界一个 OpenAPI；schemas/examples 按边界分目录。
- 改协议先改 schema，再改 examples，再 bundle/生成，最后改消费方。
- 优先做加法；破坏性变更升版本并写迁移。
- 字段名、事件名、错误码是公开 API，改名等于破坏性变更。
- 生成代码进构建，不手抄协议。
- `contracts/` 不是 Go module，也没有 `go.mod`；每个 app 自己 `go.mod`。

## 当前

M1 第一批协议：

- `contracts/workspace/v1.openapi.yaml`：desktop ↔ core 的命令、响应、事件、快照、错误码、版本。
- `contracts/control/v1.openapi.yaml`：`odela` CLI ↔ desktop 的能力清单、命令、权限、错误码。

OpenAPI 的 path 只描述逻辑请求/响应；实际传输是本地 JSONL。harness 的 stdio 协议是 core 内部实现，不进 `contracts/`。

M2 再加 relay / mobile 的协议。
