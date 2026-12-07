# OMP 命令覆盖核对

状态：核对中；第 1–11 批已实测并定稿；模式插件范围已定：只做 `plan` + `loop`。

本页是逐批核对记录与执行清单，不替代运行时能力清单。OMP 协议与现有覆盖见 [`../subsystems/omp-rpc.md`](../subsystems/omp-rpc.md)；运行时只消费 `available_commands_update` / `commands.updated`，不维护静态命令表。

## 口径

实测：本机 OMP `19.4.8`，当前 profile。

| 项 | 数量 |
| --- | ---: |
| RPC 目录 | 102 |
| RPC builtin | 50 |
| RPC skill | 45 |
| RPC custom | 3 |
| RPC mcp_prompt | 2 |
| RPC extension | 1 |
| RPC file | 1 |
| TUI-only | 43 |
| 可接 | 129 |
| 精确补 | 25 |
| RPC 插件 | 2 |
| 不接 | 16 |

之前的 85 / 16 是旧 101 截图口径；Notion 2 条实测已在 RPC 目录，旧 16 里应删掉。

## 规则

- 命令列表不写死：builtin、skill、custom、MCP prompt、extension、file 全部来自 catalog。
- 不维护 allowlist / denylist；TUI-only 不在 catalog 里就不显示。
- 不按命令名写特殊 UI；默认走通用 `CommandOutput`。
- 原生 UI 是产功能入口，不是 OMP 命令白名单。
- 不生成假 slash；不写 TUI fallback。
- 命令执行统一 `name + args`，错误原地展示。

## 模式插件

只做一个 OMP plugin 包，注册两个 RPC 模式命令：

```txt
/odela-plan
/odela-loop
```

原则：

- 插件在 `rpc-ui` 进程内加载，走 extension catalog，不 fork、不内嵌 SDK、不写 TUI fallback。
- 命令名不能覆盖内置 `/plan`、`/loop`；使用 `odela-` 前缀。
- `plan` 是近似模式：`setActiveTools` 限制工具 + 注入只读提示；不提供原生 plan file、plan review、模型角色切换。
- `loop` 由插件自己持有状态：`input` 捕获 prompt，`agent_end` 推进，`exec` 判断 `--until/--while`，`appendEntry` 持久化。
- `vibe` 和 `guided-goal` 不做；不伪装成原生模式。
- odela 只显示 catalog 里的 `source: extension`，不写死命令；面板入口可直接调用这两个命令。
- 插件安装走 `omp plugin install <path>` / 开发期 `omp --extension <path>`；用户级安装后 core 自动加载。

## 批次

| 批次 | 范围 | 数量 | 状态 |
| --- | --- | ---: | --- |
| 1 | RPC builtin 1–10 | 10 | 完成 |
| 2 | RPC builtin 11–20 | 10 | 完成 |
| 3 | RPC builtin 21–30 | 10 | 完成 |
| 4 | RPC builtin 31–40 | 10 | 完成 |
| 5 | RPC builtin 41–50 | 10 | 完成 |
| 6 | RPC skill 1–15 | 15 | 完成 |
| 7 | RPC skill 16–30 | 15 | 完成 |
| 8 | RPC skill 31–45 | 15 | 完成 |
| 9 | custom / MCP / extension / file | 7 | 完成 |
| 10 | TUI 精确补 1–13 | 13 | 完成 |
| 11 | TUI 精确补 14–25 | 12 | 完成 |
| 12 | RPC 插件：plan / loop | 2 | 待核对 |
| 13 | 不接：旧 14 + vibe + guided-goal | 16 | 待核对 |

## 第 1 批：RPC builtin 1–10

| # | 命令 | 作用 | 来源 | UI/UX 定稿 |
| ---: | --- | --- | --- | --- |
| 1 | `security` | OMP 原生安全扫描：plan / scan / status / cancel / scans / show / import / export / validate / compare / disposition | RPC builtin | 正常 chat 输出（`CommandOutput`）；不做安全专用 UI；长结果折叠 |
| 2 | `model` | 显示当前模型；带 selector 时设置模型 | RPC builtin | 模型弹窗；当前模型高亮；与 `switch` 共用 `ModelPicker` |
| 3 | `switch` | 仅当前 session 切换模型 | RPC builtin | 同一个模型弹窗；选中后执行切换；失败原地报错 |
| 4 | `fast` | 开/关 fast service，走 priority tier | RPC builtin | 真 switch；状态取 `fastModeEnabled` / `fastModeActive`；不支持时禁用并解释 |
| 5 | `ultrafast` | 在支持的 OpenAI 模型上开/关 Ultrafast | RPC builtin | **命令按钮 / Run**；不显示 on/off；`get_state` 没有 ultrafast 状态 |
| 6 | `slow` | 开/关慢速模式：OpenAI/Google 用 flex tier；Anthropic 限流后低优先级继续 | RPC builtin | 真 switch；状态取 `slowModeSupported` / `slowModeEnabled` |
| 7 | `skillful` | 开/关 skill listing，即是否把技能列表暴露给模型 | RPC builtin | **slash only**；没有状态字段，不做 switch、不做原生按钮 |
| 8 | `extended-context` | 开/关扩展上下文 | RPC builtin | **slash only**；同上 |
| 9 | `computer` | 开/关当前 session 的 computer use（屏幕/UI 操作） | RPC builtin | **slash only**；`supportsComputerUse` 只是模型能力，不是启用状态 |
| 10 | `ratchet` | 为某个 LLM flow 构建/复用 eval，然后无人值守地反复优化 | RPC builtin | 正常 chat 输出；后台任务状态走事件；不做专用页面 |

### 实测记录

环境：OMP `19.4.8`，`omp --mode rpc-ui --no-session`。

| 命令 | 实测结果 |
| --- | --- |
| `/security` | `Security is disabled. Enable security.enabled before using /security.` |
| `/model` | `Current model: magpie/auto/deepseek-v4.1-flash` |
| `/model <id>` | `Model set to magpie/auto/deepseek-v4.1-flash.` |
| `/switch` | `Current model: magpie/auto/deepseek-v4.1-flash` |
| `/switch <id>` | `Session-only model: magpie/auto/deepseek-v4.1-flash.` |
| `/fast` | 当前模型 `Fast mode is unavailable`；`get_state` 有 `fastModeEnabled` / `fastModeActive` |
| `/ultrafast` | 当前模型不可用；`/ultrafast off` 返回 `Ultrafast mode disabled.`；`get_state` 无 ultrafast 字段 |
| `/slow` | 当前模型 `slowModeSupported=false`；`get_state` 字段为 `slowModeSupported` / `slowModeEnabled` |
| `/skillful` | `Skill listing disabled for this session.`；`get_state` 无状态字段 |
| `/extended-context` | `Extended context enabled.`；`get_state` 无状态字段 |
| `/computer` | `Computer use enabled for this session.`；`get_state` 无 enabled 字段 |
| `ratchet` | 未执行长任务；按 catalog 为后台长任务 |

本批 10/10 在 RPC catalog 中；无 TUI fallback；命令列表不硬编码。仅 `model` / `switch` 接受一个小的展示映射，状态开关只使用 OMP 真实字段。

## 第 2 批：RPC builtin 11–20

| # | 命令 | 大白话 | UI / 接入 | 实测 |
| ---: | --- | --- | --- | --- |
| 11 | `prewalk` | 先规划，第一次改/写文件时自动换执行模型，只交接一次 | slash / 普通命令；无状态，不做 switch | `Prewalk: target ... already matches ...; nothing to switch.` |
| 12 | `modelpreset` | 把一套模型组合和推理等级存成预设，之后一键切换 | slash；以后可进模型菜单；不做 switch | `No model presets saved.` |
| 13 | `sampling` | 调 temperature / top_p / top_k 等采样参数，只影响当前会话 | slash 高级命令；无状态 | `temperature: provider default, top_p: ..., top_k: ...` |
| 14 | `effort` | 调思考强度：off / auto / low / high / max | 原生 reasoning selector；走 `set_thinking_level` | `Thinking: high; Available: off, auto, low, high, max` |
| 15 | `advisor` | 再挂一个模型当旁白/审查员，每轮插话提醒 | slash / 命令按钮；无状态，不做 switch | `/advisor status`：`Advisor is disabled.` |
| 16 | `export` | 把当前会话导出成 HTML 文件 | 原生导出菜单；保存对话框后发 `/export <path>` | 无 session 时：`Cannot export in-memory session to HTML` |
| 17 | `trace` | 打开当前会话在 stats dashboard 的 trace 页面 | 原生查看 Trace；发 `/trace` 后拿 URL 打开 | 无 session 时：`No session file yet — send a message first.` |
| 18 | `dump` | 导出完整会话文本、LLM 请求 JSON，排障用 | 原生导出排障信息；折叠输出 + 复制 + 敏感提示 | 输出完整 system prompt，内容很长 |
| 19 | `share` | 生成加密分享链接或 secret gist | 原生分享菜单；必须确认后执行 | 未执行：会生成外部链接 |
| 20 | `browser` | 切 OMP 浏览器 eval 的 headless / visible，不是 odela Browser pane | 菜单两个明确动作；不做无状态 switch | `Browser mode: visible`；会改设置，需确认 |

本批结论：

- 原生入口：`effort`、`export`、`trace`、`dump`、`share`。
- slash / 普通命令：`prewalk`、`modelpreset`、`sampling`、`advisor`、`browser`。
- `dump` 必须折叠、可复制，并提示可能包含完整 system prompt 和对话内容。
- `share` 不得自动执行；先确认会创建外部链接。
- `browser` 不做假开关；用两个明确动作。
- `prewalk` / `modelpreset` / `sampling` / `advisor` 没有状态字段，不画 switch。

## 第 3 批：RPC builtin 21–30

| # | 命令 | 大白话 | UI / 接入 | 实测 |
| ---: | --- | --- | --- | --- |
| 21 | `todo` | agent 的待办清单 | 现有 Todo 面板；命令输出兜底 | `No todos. Use /todo append <task> to start one.` |
| 22 | `session` | 当前会话信息：标题、目录、模式、computer 状态 | 会话级小弹窗；数据来自 `/session` + `get_state` | 返回 Session ID、Title、CWD、Fast/Slow、Computer 状态 |
| 23 | `jobs` | 后台异步任务列表：长 bash、debug、子代理 | 右侧 Jobs 面板；窄窗用 Sheet；第一版只读，打开/刷新发 `/jobs full` | `No background jobs running.` |
| 24 | `usage` | token、额度、模型用量 | 弹窗；会话用量用 `get_state.contextUsage`，Provider 用量用 `/usage`；可刷新 | 输出很长的 provider/model 列表 |
| 25 | `stats` | 启动本地统计 dashboard | Browser pane 页面；发 `/stats` 后打开返回 URL | `Dashboard available at: http://127.0.0.1:3847` |
| 26 | `changelog` | OMP 版本更新日志 | Settings → About / OMP Changelog；Markdown 渲染 | 返回 `19.4.8` 完整更新日志 |
| 27 | `tools` | 当前 session 的工具及启用状态 | **会话级 Tools 弹窗**，从 Composer/会话菜单打开；不放 Settings | 输出 `*` 启用、`-` 未启用的工具列表 |
| 28 | `context` | 上下文窗口构成和剩余空间 | 现有 Context 面板；命令输出兜底 | System prompt/tools/skills/free 等分类 |
| 29 | `mcp` | MCP server 管理：列表、启停、资源、prompts | Settings → MCP 页面；当前会话 MCP 工具在 Tools 弹窗里看 | 返回 MCP 管理帮助 |
| 30 | `commit` | 提交 agent/子代理改的 git 文件 | Changes 面板 + 提交动作；必须确认 | 临时 repo 无 session 改动时 response success 但无输出，不能当提交成功 |

本批结论：

- 会话级：`todo`、`session`、`jobs`、`usage`、`tools`、`context`、`commit`。
- 全局/配置级：`stats`、`changelog`、`mcp`。
- `jobs` 第一版只读；OMP RPC 目前没有结构化 job snapshot，不解析文本伪造行级状态。
- `usage` 是弹窗，不做假图表。
- `tools` 不进 Settings；Settings 只放持久配置。
- `stats` 用 Browser pane 打开本地 dashboard，不嵌 iframe。
- `commit` 只能从 Changes 面板触发，必须有确认和真实结果。

## 第 4 批：RPC builtin 31–40

| # | 命令 | 大白话 | UI / 接入 | 实测 |
| ---: | --- | --- | --- | --- |
| 31 | `ssh` | 管理 SSH 主机：添加、列出、删除 | Settings → SSH hosts；配置级 | 返回 SSH 管理帮助 |
| 32 | `fresh` | 重置 provider stream 状态，不动本地 transcript | 会话菜单高级动作 | `Fresh provider session started (0 provider states pruned).` |
| 33 | `compact` | 手动压缩上下文 | 现有会话菜单 / Context 入口 | response success，但输出 `Compaction failed: Nothing to compact (session too small)` |
| 34 | `shake` | 丢掉上下文里的重内容：tool result、图片、thinking | Context 的清理子菜单 | `Nothing to shake.` |
| 35 | `handoff` | 后台压缩并生成交接摘要 | 会话菜单；长任务状态 | `Compaction failed: Nothing to compact...` |
| 36 | `pin` | 把会话置顶到 resume 列表 | 会话列表右键 / 置顶图标 | `Session pinned to the top of the resume list.` |
| 37 | `unpin` | 取消置顶 | 同上 | `Session unpinned.` |
| 38 | `retry` | 重试上一个失败的 turn | 错误卡片上的 Retry | `Nothing to retry.` |
| 39 | `memory` | 查看/维护 memory | Settings → Memory / 高级 | `Memory payload is empty.` |
| 40 | `rename` | 改会话标题 | Header 标题直接编辑；等 `session_info_update` | 2.4s 内无输出；6s 后 `session_info_update` + `Session renamed to probe-title.` |

本批结论：

- Settings：`ssh`、`memory`。
- 会话菜单 / Context：`fresh`、`compact`、`shake`、`handoff`。
- 会话列表：`pin`、`unpin`；没有置顶状态前不画假 pin。
- Header：`rename`；不能点完就本地改标题，必须等 `session_info_update`。
- 错误卡片：`retry`；没有失败 turn 时隐藏或禁用。
- `compact` / `handoff` 的 response 可能是 success，而 `command_output` 是 failed；UI 必须以后者为准。
- `rename` 不是同步返回。

## 第 5 批：RPC builtin 41–50

| # | 命令 | 大白话 | UI / 接入 | 实测 |
| ---: | --- | --- | --- | --- |
| 41 | `move` | 把当前会话换到另一个目录 | 会话菜单 → Move；目录选择器 | `/move <other>` 成功：`Moved to ...` + `session_info_update` |
| 42 | `wt` | 把会话搬进新 worktree，改动一起带过去 | 会话菜单的高级 worktree 动作；失败日志折叠 | ovnfs `start failed`；成功路径未验证 |
| 43 | `add-dir` | 给当前会话加一个工作目录 | 会话级 Workspace Directories 弹窗；目录选择器 | 成功：`Added ...` + 目录列表 |
| 44 | `remove-dir` | 移除工作目录 | 同上；移除确认 | 成功：`Removed ...` + 目录列表 |
| 45 | `dirs` | 列出当前工作目录 | 同上；刷新列表 | 成功：列出 working directory |
| 46 | `marketplace` | 管理插件市场 | Settings → Plugins / Marketplace | `No marketplaces configured.` |
| 47 | `plugins` | 管理已安装插件 | Settings → Plugins | `No plugins installed` |
| 48 | `reload-plugins` | 重载插件 skills 和 slash 命令 | Settings → Plugins 的 Reload 按钮 | `Reloaded plugin skills... Extension hooks and tools are unchanged...` |
| 49 | `force` | 强制下一轮使用某个工具 | 会话级命令；工具选择 + prompt | `Usage: /force:<tool-name> [prompt]` |
| 50 | `forget-approvals` | 清空记住的文件/目录批准 | Settings → Approvals；必须确认 | 临时 profile：`Remembered approvals forgotten...` |

本批结论：

- 会话级：`move`、`wt`、`add-dir`、`remove-dir`、`dirs`、`force`。
- Settings：`marketplace`、`plugins`、`reload-plugins`、`forget-approvals`。
- `add-dir` / `dirs` 是当前会话工作区，不是全局配置。
- `wt` 当前环境 ovnfs 启动失败；UI 要折叠日志，且不能把失败当成功。
- `reload-plugins` 只重载 skills/slash，extension hooks/tools 需要重启；UI 原文说明。
- `force` 不是开关；解析 `force:<tool>`，UI 需要工具选择。
- `forget-approvals` 必须确认，测试使用临时 profile。

## 第 6 批：RPC skill 1–15

这 15 个都是普通 skill slash，`source: skill`；不触发专用 UI，不逐个调用模型。

| # | skill | 作用 |
| ---: | --- | --- |
| 1 | `skill:aso` | App Store / Google Play listing 审计与优化 |
| 2 | `skill:brainstorm-experiments-new` | 新产品 lean experiments / XYZ hypotheses |
| 3 | `skill:create-prd` | 生成决策用 PRD |
| 4 | `skill:eas-app-stores` | 用 EAS 构建并提交 iOS/Android |
| 5 | `skill:eas-hosting` | 部署 Expo 网站和 API routes |
| 6 | `skill:eas-observe` | EAS Observe 接入与排障 |
| 7 | `skill:eas-simulator` | 远程 iOS/Android 模拟器 |
| 8 | `skill:eas-update` | OTA updates |
| 9 | `skill:eas-update-insights` | 已发布 update 的健康度 |
| 10 | `skill:eas-workflows` | EAS workflow YAML / CI |
| 11 | `skill:emil-design-eng` | UI polish、组件与动效判断 |
| 12 | `skill:expo-animation` | React Native / Expo 动画 |
| 13 | `skill:expo-app-clip` | iOS App Clip target |
| 14 | `skill:expo-brownfield` | 在原生 App 中嵌入 Expo |
| 15 | `skill:expo-data-fetching` | fetch / React Query / 离线与重试 |

实测：

- 当前 RPC catalog 102 条。
- 15/15 全部存在，全部 `source: skill`。
- 未逐个执行 skill；执行会触发模型 turn。
- UI 只做运行时 `Skills` 分组：搜索、描述、参数提示，选中后输出走聊天。
- 不铺 15 个顶层命令，不做专用面板，不写死列表。

## 第 7 批：RPC skill 16–30

这 15 个同样是普通 skill slash，`source: skill`；不逐个调用模型。

| # | skill | 作用 |
| ---: | --- | --- |
| 16 | `skill:expo-design-system` | Expo 主题、设计 token、组件约定 |
| 17 | `skill:expo-dev-client` | dev client 构建与分发 |
| 18 | `skill:expo-dom` | Expo DOM components / webview |
| 19 | `skill:expo-examples` | Expo 官方示例项目 |
| 20 | `skill:expo-mascot` | 2D mascot 概念、Rive rig、动效 |
| 21 | `skill:expo-migrate-module` | 迁移 Swift Expo native module API |
| 22 | `skill:expo-module` | 创建 native module / view |
| 23 | `skill:expo-native-ui` | 原生感 Expo 屏幕与 HIG |
| 24 | `skill:expo-overview` | Expo / EAS 任务入口 |
| 25 | `skill:expo-project-structure` | 新 Expo 项目目录结构 |
| 26 | `skill:expo-router` | Expo Router 导航与路由 |
| 27 | `skill:expo-ui` | @expo/ui SwiftUI / Compose |
| 28 | `skill:expo-upgrade` | Expo SDK 升级 |
| 29 | `skill:expo-web-to-native` | Web React 迁移到 native |
| 30 | `skill:find-skills` | 发现并安装其他 skill |

实测：

- 当前 RPC catalog 102 条。
- 15/15 全部存在，全部 `source: skill`。
- 未逐个执行；执行会触发模型 turn。
- UI 继续使用运行时 `Skills` 分组；不做专用面板，不写死列表。

## 第 8 批：RPC skill 31–45

这 15 个同样是普通 skill slash，`source: skill`；不逐个调用模型。

| # | skill | 作用 |
| ---: | --- | --- |
| 31 | `skill:frontend-design` | 有辨识度的视觉设计 |
| 32 | `skill:gtm-strategy` | 渠道、信息、指标、发布时间 |
| 33 | `skill:hyperframes` | HTML 渲染视频 / 动画 |
| 34 | `skill:identify-assumptions-new` | 新产品风险假设 |
| 35 | `skill:impeccable` | UI 设计审查、收紧、打磨 |
| 36 | `skill:ip-as-logo` | 生成角色/logo 图片 |
| 37 | `skill:kill-ai-handroll` | 审计重复造轮子的实现 |
| 38 | `skill:kill-ai-slop` | 清理 AI 模板感 UI/文案 |
| 39 | `skill:metrics-dashboard` | 产品指标 dashboard |
| 40 | `skill:pixijs` | PixiJS v8 参考 |
| 41 | `skill:pixijs-3d` | PixiJS 3D 参考 |
| 42 | `skill:prioritize-features` | 功能 backlog 排序 |
| 43 | `skill:prototype` | 多个不同 UI 原型 |
| 44 | `skill:shadcn` | shadcn 组件与 registry |
| 45 | `skill:web-design-guidelines` | Web UI 规范审查 |

实测：

- 当前 RPC catalog 102 条。
- 15/15 全部存在，全部 `source: skill`。
- 未逐个执行；执行会触发模型 turn。
- UI 继续使用运行时 `Skills` 分组；不做专用面板，不写死列表。

## 第 9 批：custom / MCP / extension / file

| # | 命令 | 来源 | 实际是什么 | UI / 接入 |
| ---: | --- | --- | --- | --- |
| 1 | `notion:make-this-a-notion-page` | mcp_prompt | Notion MCP prompt，把当前工作整理成 Notion 页面 | MCP 分组；普通 prompt command，无专用 UI |
| 2 | `notion:make-this-a-notion-database` | mcp_prompt | 同上，转成 Notion database | MCP 分组；普通 prompt command |
| 3 | `green` | custom | 生成“修 CI 到分支变绿”的 prompt | 普通 prompt command；输出走聊天 |
| 4 | `review` | custom | 交互式代码审查：本地 diff / PR / MR、选择目标、批注 | 不能只当普通聊天命令；需要交互审查流程 |
| 5 | `annotate` | custom | 给 diff / 文件 / 最新回复 / 会话文本加批注 | 文本批注依赖交互 UI；纯 RPC 会拒绝 |
| 6 | `autoresearch` | extension | 切换自动实验模式，注册实验工具、分支和 dashboard | 不是 skill；有状态、工具和 widget，需单独处理 |
| 7 | `init` | file | 生成 `AGENTS.md` 的 prompt 命令 | 普通 file prompt command；输出走聊天 |

实测：

- 当前 RPC catalog 102 条。
- 7/7 全部存在。
- 未执行 `review` / `annotate` / `autoresearch` / `init`，避免触发模型、交互 UI 或仓库操作。
- Notion 两条是 `mcp_prompt`，不是 `skill`；执行方式仍像普通 slash prompt。
- `green` / `init` 可以按普通 prompt command 处理。
- `review` / `annotate` / `autoresearch` 需要单独设计，不能塞进普通 Skills 分组。

## 第 10 批：TUI 精确补 1–13

实测：当前 RPC catalog 102 条；这 13 个全部 **不在 catalog**。

| # | 命令 | 大白话 | 正确接法 |
| ---: | --- | --- | --- |
| 1 | `goal` | 给会话设持续目标，agent 自主推进 | GoalPane + `goal` RPC |
| 2 | `btw` | 旁问，不打断主线 | **BtwPane** + btw RPC；不是 RecapPane |
| 3 | `queue` | 查看/编辑排队消息 | QueueBar + queue RPC |
| 4 | `new` | 新建会话 | Sidebar `+` / new session RPC |
| 5 | `delete` | 删除当前会话 | 会话菜单，确认后由 core 删除 |
| 6 | `resume` | 恢复旧会话 | 会话选择器 / switch/open session |
| 7 | `branch` | 从某条消息开分支 | Session Tree |
| 8 | `fork` | 复制整个会话 | 会话菜单 / Session Tree |
| 9 | `tree` | 浏览会话树、切分支 | Session Tree |
| 10 | `login` | OAuth 登录 | Settings → Accounts |
| 11 | `logout` | 移除账号 | Settings → Accounts |
| 12 | `settings` | 打开设置 | 原生 Settings |
| 13 | `setup` | 配置 provider / 登录 | Settings → Accounts / Providers |

关键实测：

- 发送 `/setup`：`agent_start` → `turn_start` → 用户消息内容就是 `/setup` → 模型开始回答。
- 发送 `/queue`：同样变成普通用户消息，不是执行命令。
- 立即 `abort`，没有让它跑完。
- 结论：**TUI-only slash 不能直接塞进 Composer**；否则会污染对话并触发模型。

## Pane 清理

清理前右栏有 9 个 tab：

```txt
changes browser files plugin terminal subagents history goal recap
```

定稿方向：

| Pane | 处理 |
| --- | --- |
| `files` | 保留 |
| `changes` | 已合并进 Files，作为 Changes 视图；不单独占 tab |
| `browser` | 保留 |
| `terminal` | 保留 |
| `subagents` | 保留 |
| `goal` | 保留；后续可收敛到 Header |
| `history` | 已改为 Header 打开的 `HistoryDialog`；不再占右侧 tab |
| `recap` | **已删除**；它实际是 BTW，已迁成 `BtwPane` |
| `plugin` | 保持 hidden；只作为插件贡献 tab，不算内置 pane |

目标：

```txt
Files（含 Changes）
Browser
Terminal
Subagents
Goal
```

外加：

- BTW → BtwPane；Header 打开 `BtwDialog`，不占右侧 tab。
- History → Header 打开 `HistoryDialog`；不再占右侧 tab。
- Plugin → 只作为插件贡献 tab。

`recap` 删除范围已完成：`features/recap` 改为 `features/btw/BtwPane.tsx`；`RightTab`、`RIGHT_TABS`、`TAB_INSTANCE_POLICY`、`SidePanel` 改为 `btw`；i18n 改为 `panes.tabs.btw` / `session.btw.*`；docs 中的 btw→RecapPane 映射已修正；保留 btw RPC/events。

## 第 11 批：TUI 精确补 14–25

实测：当前 RPC catalog 102 条；12 个全部 **不在 catalog**。

| # | 命令 | 大白话 | 接法 | 实测 |
| ---: | --- | --- | --- | --- |
| 14 | `hub` | 看所有子代理，包括已结束的 | SubagentsPane / Agent Hub | 不在 catalog |
| 15 | `copy` | 从对话里选文字或代码复制 | 原生选择 + 右键复制 | 不在 catalog |
| 16 | `open` | 打开文件或链接 | Files / Browser / 系统打开 | 不在 catalog |
| 17 | `hotkeys` | 看所有快捷键 | Settings → Shortcuts | 不在 catalog；发送会变普通消息 |
| 18 | `exit` | 退出应用 | 原生应用菜单 | 不在 catalog |
| 19 | `restart` | 重启应用/运行时 | 原生应用菜单 | 不在 catalog |
| 20 | `quit` | 退出应用 | 原生应用菜单 | 不在 catalog |
| 21 | `git` | Git UI：diff、staging、commit | Changes 面板 + commit | 不在 catalog |
| 22 | `skills` | 管理 skill | Settings → Skills | 不在 catalog；发送会变普通消息 |
| 23 | `extensions` | 管理扩展 | Settings → Plugins / Extensions | 不在 catalog |
| 24 | `agents` | 管理 agent | Settings → Agents | 不在 catalog |
| 25 | `local` | 打开当前会话的 local:// 文件 | Files / 编辑器 | 不在 catalog |

补充实测：

- `/hotkeys`：`agent_start` → `turn_start`，用户消息内容为 `/hotkeys`，进入模型；立即 abort。
- `/skills`：同样变成普通用户消息，进入模型；立即 abort。

本批结论：

- 全部不做 slash 入口。
- 全部不发 TUI-only 文本。
- 不新增 pane；复用 SubagentsPane、Changes、Files、Settings。
- `skills` 管理器 ≠ skill 命令；skill 命令仍在运行时 `Skills` 分组。
- `agents` 管理 ≠ Subagents 实时面板。
- `extensions` 与 `plugins` 先合并概念，避免两个设置页。

下一批：`odela-plan`、`odela-loop`（RPC 插件）。
