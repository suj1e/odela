# 本地验收（R2 体验补齐 + R2-U 自动更新 + R3 验收固化）

发布前由本人按本页操作；没有本页证据不发布。打包/发布验收另行按 [`../release.md`](../release.md)；本页覆盖源码构建的 daemon、CLI/MCP、R2 真实端到端、真实 desktop↔daemon 隐藏 smoke、R2-U 更新元数据/状态机与手测项。未验证项如实写「进行中/未跑」。

## 0. 环境

- Go 1.27.4（无 cgo）、Node 22.12+、pnpm 11、just；desktop 安装依赖：`pnpm --dir apps/desktop install --frozen-lockfile`（隐藏 smoke 需要 Electron）。
- 真实冒烟项需要本机可用 `hc`（herdr-core，`hc --version`）与默认 agent `pi` 在 PATH；真实模型手测还需按 skill 配好 `odela mcp`（见 `apps/cli/skill/odela/SKILL.md`）。
- 自动脚本（`e2e-m1` / `e2e-r2`）自行创建隔离临时 `ODELA_HOME`、`ODELA_WORKSPACE_ROOT`、socket 与 desktop `user-data/APPDATA`，结束后清理进程、hc 终端与临时目录；**不要**把真实 `~/.odela`、`~/odela-workspace` 或真实 hc 终端交给脚本操作。手工排查 daemon/CLI 时才建议显式隔离：

```sh
export ODELA_HOME="$HOME/.odela-accept"
export ODELA_SOCKET="$HOME/.odela-accept/odela.sock"
export ODELA_WORKSPACE_ROOT="$HOME/odela-workspace-accept"
```

## 1. 构建与门禁

```sh
just build          # build/bin/odelad、build/bin/odela 与 apps/desktop/out
just check          # check-docs/layout/contracts/components/go/desktop(typecheck+vitest)
```

预期：

- `just check` 全绿，含 `check-contracts`（OpenRPC 1.3 meta-schema + JSON Schema 2020-12 + examples，覆盖 R2 新方法/事件/错误码与 read/attachment schema）、`check-components`（受保护组件 lock）、Go 测试、desktop typecheck + vitest。
- `just build` 产出 `build/bin/odelad`、`build/bin/odela`（`./build/bin/odela --version`、`./build/bin/odelad --version` 有输出）与 `apps/desktop/out`。

## 2. 自动真实端到端（R3 固化）

```sh
just e2e-m1   # M1 回归：真实 odelad + hc + pi + CLI/MCP（隔离临时目录，不碰真实数据/hc 终端）
just e2e-r2   # R3：先 R2 core/CLI（真实 hc+pi），再真实 desktop↔真实 daemon 隐藏 smoke
```

- `just e2e-m1`：M1 回归（`scripts/e2e-m1.mjs`），覆盖启动、默认 `odela` Bot、CLI/MCP `send_to_user`/`ask_user`/QuestionCard answer、新建/删除 Bot、重启持久、事件；不伪造真实模型自主回复。
- `just e2e-r2`（`scripts/e2e-r2.mjs` + `scripts/e2e-r2-desktop.mjs`）：
  - **R2 真实 odelad + 真实 hc + pi 链路**：`scripts/e2e-r2.mjs` 覆盖未读/已读（只计 `role=bot`，`message.created` 先于 `bot.unread`、CLI `odela read`/`messages.markRead`、幂等、旧/损坏 `read.json` 迁移与重启）；附件（CLI `--attach` 与 MCP `send_to_user`/`ask_user` 路径导入、元数据、分块 `attachments.read` 校验 sha256、wire/MCP 无主机路径、纯附件空 text、`[附件] name → blob` 投递文本经透明 hc 协议 tap 验证、`-32010..-32015`/discard/引用保护、删除 Bot 清理附件）；头像/编辑（`bots.suggest` avatar 无副作用、`bots.update` 改名/色/avatar、`bot.updated`、重名 `-32602`/非法名 `-32003`/非法色 `-32004`、id/workspace/terminal_ref 不变）；搜索/上下文（`search.query` 大小写不敏感字面子串/snippet/不解释正则、Bot 名命中、`messages.context` 连续窗口）；删除 Bot 后终端/记录/目录清理。
  - **真实 desktop ↔ 真实 daemon 隐藏 smoke**：`scripts/e2e-r2-desktop.mjs` 启动隔离真实 odelad（真实 hc+pi），以 `--hidden` / `ODELA_SMOKE_HIDDEN=1` / `show:false` + 独立 `--user-data-dir` 与临时 `APPDATA/LOCALAPPDATA` 启动 Electron，经 CDP 校验：真实 Bot 列表与未读徽标、真实用户/Bot 消息、`odela-attachment://` 图片加载与文件卡/预览 Dialog、QuestionCard 点击回答写回真实 daemon、搜索命中片段高亮与 `messages.context` 定位高亮、点击 Bot 触发真实 `messages.markRead`（`read.json` 更新、徽标消失）、Settings 真实 config/版本/偏好开关/更新 disabled 分区、`preferences.json`（4 字段、无 `launchAtLogin`）原子更新、无 renderer console error；Windows 校验 `MainWindowHandle=0`（无可见窗口）。测完清理 Electron/daemon/hc 终端/临时目录。
  - 两条脚本全程 `windowsHide:true`，不显示可见窗口/控制台；失败非零退出并输出 daemon/renderer 日志尾部。

## 3. R2 手工/UI 走查项

```sh
just smoke-desktop   # mock M2 daemon 隐藏窗口冒烟/截图（搜索/头像/编辑/附件协议/偏好/未读/更新 UI、焦点走查、无 console error）
just dev-desktop     # 人工走查（需 odelad；用临时 ODELA_HOME 等避免污染真实数据）
```

自动覆盖之外仍需人工确认的项（平台交互，不能靠离线脚本伪造）：

- 通知：窗口失焦/隐藏收到 `role=bot` 消息弹系统通知（标题 Bot 名、question 前缀、纯附件文案）；同 Bot 2s 合并/最长 5s；点击通知显示/聚焦并选中+标读；关闭「桌面通知」后不再弹但未读仍计；系统权限被拒/不支持时设置显示真实状态与「打开系统通知设置」，不崩溃。
- 托盘/窗口/快捷键/单实例：默认关闭窗口最小化到托盘且 Bot 继续跑；Settings「关闭窗口时退出 odela」关闭默认项，开启后关窗退出；托盘菜单打开/未读/设置/检查更新/退出；`CommandOrControl+Shift+O` 显示/隐藏；第二实例聚焦已有窗口；Linux 无托盘/快捷键 Wayland 失败时降级与提示（在对应平台走查）。
- 附件人工：Composer `+` 打开系统文件选择（多选/取消/超限/失败重试/移除）；图片预览与「用系统应用打开」/「在文件夹显示」（临时副本，不暴露主机路径）；历史消息重开仍可查看；附件缺失显示「附件不可用」。
- 头像/编辑人工：新建弹窗 8 色 + 5 blob 图案与「换一个」；编辑弹窗提示「工作目录与 hc 终端名保持不变：{workspace}」、重名/非法字段级错误保留原值、保存后列表/头部/消息流实时一致。
- 搜索/错误恢复：上下键/Enter/Esc/清除、无结果空态、加载/错误重试；断线期间禁用写操作并可重连；失败保留输入可重试。
- 视觉/交互门禁：无 focus ring 双层壳、Tab 键盘可达、860×600 窄窗、`prefers-reduced-motion` 生效、无 renderer console error。

## 4. R2-U 自动更新验收（按 ADR-0026 / release.md）

```sh
just package -- --platform windows/amd64
just release-check -- --platform windows/amd64
```

- 打包后检查 `build/desktop/` 含安装包与 updater 元数据：Windows `latest.yml` + `.exe.blockmap`；mac `dmg+zip`+`latest-mac.yml`；Linux AppImage+`latest-linux.yml`（+blockmap）；安装目录 `resources/app-update.yml` 指向 `github suj1e/odela-releases`；asar 含 `electron-updater` 生产闭包且仍排除源码/测试/prototype；运行期 `disableDifferentialDownload=true`；`release-check` 新规则全绿。`--publish never` 不触发上传/发布。
- Settings 更新分区（`e2e-r2-desktop` 已自动验证 dev/未打包态 `disabled` 文案与 `autoCheckUpdates` 偏好持久化）：人工/注入演练覆盖 `checking`/`not-available`/`available`/`downloading`（进度）/`downloaded`（重启安装确认）/`error`（重试）/`manual-required`（mac ad-hoc 或 Linux 不可写时「前往下载页」）；关闭自动检查后启动不自动检查、手动检查仍可用；失败/断网不定假成功、不影响聊天/daemon；退出安装前确认不丢数据。
- **v0.1.79 已于 2026-12-24 发布**（<https://github.com/suj1e/odela-releases/releases/tag/v0.1.79>，11 资产含 updater feed、随包 `resources/skill/odela/SKILL.md`、`herdr-app` 专用 `odela bots` space（#269；#266 可选集成默认开启）、聊天头部居中/大头像/实时 Bot 状态（#277）、窗口关闭行为对齐与停用 herdr tabs 清理（#273）、移除 Drafting 输入指示（#278）与 skill persistent leader/sender/explorer 角色（#276）；v0.1.75/0.1.76/0.1.77/0.1.78 release 保留；v0.1.74 tag 冻结无 release）。真实安装/升级链路仍为待手测：真实 electron-updater 下载安装升级/旧版升级（0.1.74/0.1.73 需先手动安装首个含 updater 版本一次）、macOS ad-hoc `manual-required`/前往下载页、Windows 未签名 SmartScreen、Linux AppImage 自更新（AppImage 运行 + `APPIMAGE` 环境）、macOS/Linux 随包二进制未在本机实跑；按 [`../release.md`](../release.md) 验证；本页不重复发布步骤，**不要**在本页流程中触发 release/tag 推送。

## 5. 真实模型自主调用 odela MCP/skill 手测（R3 剩余手测）

自动脚本用真实 `odela mcp`/CLI **模拟 sender** 验证消息/提问/回答链路，不伪造模型自主调用；以下需用户预先配置真实 agent（`pi`），odela 不注入 MCP/skill 配置。**只配 MCP 不够**：agent 收到消息后可能只在终端里回答，不调用 odela MCP，桌面时间线看不到 Bot 回复；两步都要做：

1. **配置 MCP**：把 `odela mcp` 配到真实 `pi` 的 MCP 配置（stdio：命令 `odela`、参数 `mcp`）；确认 `odela mcp` 能被 pi 调用（`ODELA_BOT_ID`/`ODELA_SOCKET` 由 odelad 经 `terminal.run` 注入 Bot 终端）。
2. **配置行为指令 / skill**：把 `apps/cli/skill/odela/SKILL.md`（或其行为指令）作为 agent 的 instructions / skill 配置，要求它在 odela 拉起的 Bot 终端里通过 odela MCP `send_to_user` / `ask_user` 回报用户与提问。magpie 示例（可选，任选其一）：a) 把含 odela 行为指令的说明文件注册为 instructions（`magpie library instructions set <file>` + `magpie library sync`）；b) 把 `SKILL.md` 作为 library skill 添加（如放到 `~/.agents/skills/odela/` 后 `magpie library skill hand-over odela`、`magpie library skill agents odela claude,codex,omp,pi`、`magpie library sync`）；说明/技能可限定仅在设置 `ODELA_BOT_ID` 时生效。
3. 启动隔离 odelad（或用户真实环境）与桌面/CLI。
4. 在桌面或 `odela send odela "..."` 发一条需要 leader 派 worker/sender 的任务；leader 自主用 `hc` 派子终端，子终端经 odela MCP `send_to_user` / `ask_user` 回报或提问。
5. 预期：桌面/`odela messages`/事件流出现 bot 消息或 QuestionCard（未读计数增加）；回答后 `messages.answer` 标记 `answered` 并作为用户消息经 `hc send` 回到 leader；全程 odela 不读终端输出，只通过 odela 通道记录与展示。
6. 失败排查：确认 skill/MCP 配置与 PATH、`ODELA_BOT_ID`/`ODELA_SOCKET`、daemon socket 与日志（`daemon.log`/slog）、`hc get <terminal>` 官方状态；不要用解析终端屏幕作为证据；把复现步骤、消息 id、事件、hc 官方状态写入验收记录。

## 6. CLI / MCP 无界面

```sh
./build/bin/odela bots ls
./build/bin/odela bots suggest
./build/bin/odela bots new --name work --color '#9b5cf6' --avatar blob-2
./build/bin/odela send odela "hello" --attach ./some.png
./build/bin/odela messages odela --limit 20
./build/bin/odela read odela
./build/bin/odela search "关键词" --bot odela --limit 10
./build/bin/odela bots edit work --name work-2 --avatar blob-4
./build/bin/odela mcp   # initialize/tools/list/tools/call（8 工具；send_to_user/ask_user 可带 attachments 本机路径）
```

预期：

- `odela mcp` 暴露 8 个工具：`list_bots`、`get_bot`、`create_bot`、`delete_bot`、`get_messages`、`send_to_bot`、`send_to_user`、`ask_user`；`ODELA_BOT_ID` 注入时 `send_to_user`/`ask_user`/`get_messages` 可省略 `bot`；消息只返回附件元数据，不返回主机路径。
- 无桌面进程时 CLI/MCP 完整可用；`read`/`search`/`bots edit`/`--attach` 与契约一致；`just e2e-m1` / `just e2e-r2` 已自动覆盖。

## 7. 发布门

- `just check` 通过；`just build` 产出正确；`just e2e-m1`、`just e2e-r2`、`just smoke-desktop` 通过且无残留进程/hc 终端/临时目录；`just package` / `just release-check` 按平台通过。
- R3 剩余手测记录齐全：Windows 实机 0.1.76→0.1.77 应用内自动更新已实测成功（`updater.log` 记录下载/`quitAndInstall`，重启后版本 0.1.77）；0.1.77→0.1.78 与 0.1.78→0.1.79 应用内自动更新、`herdr-app` 专用 `odela bots` space 待/进行中用户手测；真实模型自主调用 MCP/skill（Windows 实机 + magpie MCP + SKILL/instructions：默认 Bot `send_to_user` 已实测、临时 Bot `ask_user` 生成 question 已验证；桌面 QuestionCard 点击回填仍待手测）；真实平台通知/托盘/快捷键；macOS ad-hoc `manual-required`/前往下载页；Windows 未签名 SmartScreen；Linux AppImage 自更新；macOS/Linux 随包二进制未在本机实跑（第 3/4/5 节）。
- v0.1.79 已发布（v0.1.75/0.1.76/0.1.77/0.1.78 release 保留）；旧 `v0.1.74` tag 冻结保留、无 release（v0.1.74/75/76/77/78 tag 未动）；后续发布动作需本人确认。

## 8. herdr-app 可选集成（专用 space `odela bots`）手测

- 前提：herdr-app 窗口正在运行（只在用户本人桌面操作；不要用裸 `herdr-app` 抬升窗口；先 `herdr-app ls` / `herdr-app status` 只读查看当前 space/tab 与 active 状态）。
- 默认开启：启动 odelad + desktop，Settings → 桌面偏好中「在 herdr-app 中显示 Bot 终端」应为开，并显示含 `odela bots` 的真实状态（已同步/未运行/失败）。
- 专用 space：`herdr-app ls` 中存在名称 `odela bots`、folder 为 workspaceRoot（默认 `~/odela-workspace`）的 space；每个 Bot 的 `terminal_ref` 以标签页出现在该 space；新建 space 的初始 shell tab 应被清理，不应留下多余终端。
- 旧位置迁移：若 Bot terminal 此前在用户 space（如 `buddy-bot`）有 tab，只对该 terminal `terminal.park` 后迁入 `odela bots`；用户其它 tabs/terminals 不动。
- 显示恢复：同步过程中临时选择 `odela bots`，完成后原 active space/tab 恢复（对照 `herdr-app status` / `ls` 的 active）；恢复失败时 Settings 显示 error。
- 新建/删除/terminal_ref 变化：`herdr-app ls` 对齐（新 keep，失效 owned park）；空间保留。
- 关闭开关：只 park odela 管理/迁移放入的 Bot 终端，不删 space、不影响 Bot 终端/daemon；重新打开恢复同步。
- 降级：关闭或临时 `HERDR_APP_HOME` 隔离 herdr-app 后，Settings 显示「herdr-app 未运行或不可用」，桌面功能不受影响、无可见窗口弹出。
- 限制说明：官方 `terminal.keep` 无 space/focus 参数，需临时 `space.select --id <odela bots>`，完成后 `space.select`/`tab.select` 恢复；若用户恰好同时手动切 space/tab，以同步开始时的 active 记录恢复。odela 不调用 `space.close`/`pane.close`/`terminal.kill`，不 park 非 odela 管理的 pane；仅清理自己新建 space 的初始 shell tab。
