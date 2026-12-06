# 契约

应用之间的协议、事件、错误码只在这里定义。`apps/` 里的代码是实现，不是事实源。

## 结构

```txt
contracts/
├─ redocly.yaml              # lint 配置：关闭与独立 JSON Schema 冲突的 struct 规则
├─ workspace/
│  ├─ v1.openapi.yaml        # Command / Event 的 oneOf + discriminator
│  ├─ schemas/
│  │  ├─ command-*.json      # session.open/list/get/rename/approval/delete、harness.list、workspace.dirs/mkdir、predict.word、subagent.messages、prompt、abort、ui.response、model.set、model.picker、thinking.set、queue.remove/promote/clear、btw.*、goal、auth.*、session.entries/tree/branch/fork/navigate/label、session.compact
│  │  ├─ event-*.json        # session.snapshot/updated/deleted、turn.*、message.*、tool.*、ui.*、commands.*、command.*、queue.updated、btw.*、goal.updated、session.settled、error
│  │  ├─ message.json  message-part.json  prompt-image.json  inline-image.json
│  │  ├─ tool.json  ui-request.json  ui-option.json  ui-form-field.json  ui-form-option.json
│  │  ├─ session.json  session-snapshot.json  harness-capabilities.json
│  │  ├─ response.json  error.json  protocol-version.json
│  │  └─ harness-id.json
│  └─ examples/              # 每个 schema 至少一个 golden fixture
├─ plugin/
│  └─ v1.schema.json         # 插件 manifest v1
└─ control/
   ├─ v1.openapi.yaml        # --skills 与 pane / browser / files 命令
   ├─ schemas/
   │  ├─ control-request.json  control-response.json  control-error.json  control-command-name.json
   │  ├─ skills-manifest.json  skills-command.json  skills-arg.json
   │  └─ pane.json  browser-tab.json  browser-snapshot.json  history-entry.json
   │     interactive-element.json  screenshot.json  eval-result.json  control-protocol-version.json
   └─ examples/
```

- `schemas/*.json` 是 JSON Schema，文件内带 `$schema`；不带 `.schema` 后缀，保证生成的 Go 类型名干净。
- `examples/*.json` 是 golden fixtures，由 schema 校验，不复制字段定义。
- `v1.openapi.yaml` 只做组合：`$ref` 到 schemas，不复制字段。
- 一个边界一个目录；M2 再加 `relay/`、`mobile/`。

## 生成

生成器不能直接吃跨文件 `oneOf`；必须先 bundle：

1. `redocly bundle` 每个边界到 `build/contracts/<boundary>.bundle.yaml`。
2. `oapi-codegen -generate types` 从 bundle 生成 Go：`workspace` → `apps/core/internal/protocol/workspace.types.gen.go`，`control` → `apps/cli/internal/protocol/control.types.gen.go`。
3. `openapi-typescript@7.13.0` 从同一个 bundle 生成 TypeScript：`apps/desktop/src/shared/protocol/workspace.ts` 与 `control.ts`，文件头标 auto-generated / `DO NOT EDIT`。
4. `check-contracts` 重新生成到临时目录并 diff 上面的全部 Go/TS 生成物。

`scripts/contracts.mjs` 负责整条链；`build/contracts/*.bundle.yaml` 不提交。

- `node scripts/contracts.mjs`：bundle 后写到各 app 的目标：Go 进 `apps/core` / `apps/cli` 的 `internal/protocol/`，TS 进 `apps/desktop/src/shared/protocol/`。
- `node scripts/contracts.mjs --out <dir>`：写到 `<dir>/<boundary>/<boundary>.types.gen.go` 与 `<dir>/<boundary>/<boundary>.ts`，用于临时校验。
- `node scripts/contracts.mjs --check-examples`：用 ajv（draft 2020-12）逐个校验 examples。
- Go 生成器加 `skip-prune`：`Event` / `Command` 是 components 里的 union，不被 path 直接引用，默认会被裁掉。
- TS 生成器固定版本并只用 `--output`，输出纯类型声明，不引入运行时依赖。
- lint 用 `--config contracts/redocly.yaml`；`$schema` / `$id` 是独立 JSON Schema 的必需关键字，OpenAPI 3.0 的 `struct` 规则会误报，故关闭。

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

Wave 0 状态：

- `control` 已补齐 ADR-0005 的 `status`、`browser.find`、`browser.zoom`、`browser.type`、`browser.content`，并生成 `Pane`/`ControlStatus` 等结果类型。
- `workspace` v1 的 UI 请求含 `select / confirm / input / editor / ask / form`；`form` 在 core 归一成字段并由桌面原生渲染。
- `workspace` v1 已能 bundle 生成并通过 examples 校验；OMP 19.0.1 fixture 已捕获，`docs/spikes/0001-harness-fixtures.md` 列出的 P0 缺口（message usage、stable id、UI answer、snapshot 分页）在 OMP adapter 前补齐。

OpenAPI 的 path 只描述逻辑请求/响应；实际传输是本地 JSONL。harness 的 stdio 协议是 core 内部实现，不进 `contracts/`。

M2 再加 relay / mobile 的协议。插件 manifest 是桌面侧扩展契约，见 `docs/plugins.md`；不参与 OpenAPI codegen，安装时由 `apps/desktop/src/main/plugins/manifest.ts` 按 schema 校验。
