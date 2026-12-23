# 本地验收（M1：新 odela）

发布前由本人按本页操作；没有本页证据不发布。打包/发布验收另行按 [`../release.md`](../release.md)；本页覆盖源码构建的 daemon、CLI/MCP 与桌面隐藏 smoke。未验证项如实写「进行中/未跑」。

## 环境

- Go 1.27.4（无 cgo）、Node 22.12+、pnpm 11、just；桌面隐藏 smoke 需要 Electron（随 pnpm 依赖安装）。
- 真实冒烟项需要本机可用 `hc`（herdr-core，`hc --version`）与默认 agent `pi` 在 PATH；按 skill 配好 `odela mcp`（见 `apps/cli/skill/odela/SKILL.md`）。
- 建议用临时目录验收，不污染真实数据：

```sh
export ODELA_HOME="$HOME/.odela-accept"
export ODELA_SOCKET="$HOME/.odela-accept/odela.sock"
export ODELA_WORKSPACE_ROOT="$HOME/odela-workspace-accept"
```

## 1. 构建与门禁

```sh
just build          # 产出 build/bin/odelad、build/bin/odela 与 apps/desktop/out
just check          # check-docs/layout/contracts/components/go/desktop(typecheck+vitest)
```

预期：

- `just check` 全绿，含 `check-contracts`（OpenRPC 1.3 meta-schema + JSON Schema 2020-12 + examples）、`check-components`（lock 27 文件）、Go 测试、desktop typecheck + vitest。
- `just build` 产出 `build/bin/odelad`、`build/bin/odela`；`./build/bin/odela --version` 和 `./build/bin/odelad --version` 有输出。

## 2. daemon + CLI + 默认 Bot（无需真实 hc 的部分）

```sh
just dev-daemon     # 另开终端；或 ./build/bin/odelad serve
./build/bin/odela bots ls
./build/bin/odela config
```

预期：

- 首启自动存在默认 Bot：`id` 与 `name` 均为 `odela`，`workspace` 为 `$ODELA_WORKSPACE_ROOT/odela`（默认 `~/odela-workspace/odela`），`agent` 为 `pi`；没有 `default` 遗留。
- `odela config` 返回展开后的 `data_dir` / `workspace_root` / `default_agent`；数据目录有 `config.json` 与 `bots/<id>/meta.json`。
- `./build/bin/odela bots suggest` 返回随机名字/配色/目录预览；`odela bots new [--name NAME]` 新建随机名 Bot（目录 `$ODELA_WORKSPACE_ROOT/<name>`）；`odela bots rm <bot>` 后终端停止、记录目录与 workspace 目录被删。
- `odela send odela "hi"` 写入时间线；`odela messages odela` 能读到。

## 3. T6 自动验收（已通过：`just e2e-m1`）

```sh
just e2e-m1   # 脚本隔离临时 ODELA_HOME/ODELA_SOCKET/ODELA_WORKSPACE_ROOT，不碰用户 ~/.odela 与无关 hc 终端
```

- 已自动验收（真实 `odelad` + 真实 `hc` + 本机 `pi` + `odela` CLI/MCP，实跑两次 PASS），覆盖需求 8 条中的：启动、默认 `odela` Bot（id=name=odela）、CLI、MCP 的 `send_to_user` / `ask_user`、QuestionCard `answer`、新建/删除 Bot、重启持久、事件（`events.subscribe` 快照/状态类）、不解析终端输出。
- 仅通过官方 `hc connect` JSON-RPC 查询终端事实；不伪造真实模型自主回复。
- **待用户配置 / 手测项**（不在自动脚本内）：
  - 真实模型自主调用 `odela mcp` / skill（用户把 `odela mcp` 配到 agent 并带 skill，验证 leader/sender 自主回话与提问）。
  - 真实 desktop ↔ 真实 daemon 隐藏 smoke（`just smoke-desktop` 当前用临时 mock daemon；真实 daemon 联调需手测）。
- 全程 odela 不解析终端输出/屏幕；`terminal.send` 失败（如 blocked 拒收）在时间线留下可见 `role=system` 消息。

## 4. 桌面隐藏 smoke 与 UI 走查

```sh
just smoke-desktop   # 隐藏窗口（--hidden / ODELA_SMOKE_HIDDEN=1、show:false、windowsHide:true）
just dev-desktop     # 人工走查
```

预期：

- `just smoke-desktop` 不弹出可见窗口，截图输出到 `apps/desktop/out/smoke/`，无控制台错误。
- 人工走查：左栏搜索/新建/Bot 列表摘要/删除/设置入口；右栏对话流（日期分隔、气泡、QuestionCard）+ Composer（`+` 首版占位提示）；新建 Bot 弹窗（随机名/配色、目录预览）；删除确认（提示停终端+删消息+删目录）；设置（默认 agent、工作空间路径、关于）。
- `working` 显示 Drafting，`blocked`/`error` 有状态 badge，其余不显示伪造状态；空/加载/错误有可读文案与恢复路径。
- 焦点单层（无 focus ring 双层壳）、键盘可达、prefers-reduced-motion 生效。

## 5. CLI / MCP 无界面

```sh
./build/bin/odela bots ls
./build/bin/odela send odela "hello"
./build/bin/odela messages odela --limit 20
./build/bin/odela mcp   # 用 MCP 客户端走 initialize/tools/list/tools/call
```

预期：

- `odela mcp` 暴露 8 个工具：`list_bots`、`get_bot`、`create_bot`、`delete_bot`、`get_messages`、`send_to_bot`、`send_to_user`、`ask_user`；`ODELA_BOT_ID` 注入时 `send_to_user`/`ask_user`/`get_messages` 可省略 `bot`。
- skill 文档 `apps/cli/skill/odela/SKILL.md` 已提供给 agent 配置；odela 不注入配置。

## 6. 打包验收（另行）

- 版本从 **v0.1.75** 起（`v0.1.74` tag 冻结未发布、不含 updater）；三平台安装包、随包二进制（`resources/bin/odelad(.exe)`、`odela(.exe)`）、旧 odela 图标资源与 updater 资产（`latest*.yml`/blockmap/zip/`app-update.yml`）按 [`../release.md`](../release.md) 验收；应用内自动更新按 ADR-0026（github feed `suj1e/odela-releases`；Win/Linux `disableDifferentialDownload=true`；macOS ad-hoc `manual-required` 前往下载页）；0.1.74/0.1.73 用户需手动安装首个含 updater 版本一次。本页不重复打包步骤。

## 7. 发布门

- `just check` 通过；`just e2e-m1` 通过（已实跑 PASS）；本节 2/4/5 项通过。
- 待补手测：真实模型自主调用 MCP/skill、真实 desktop↔daemon 隐藏 smoke（带证据后勾选）；打包/`just release-check` 按 release 流程通过。
- 发布动作需本人确认。
