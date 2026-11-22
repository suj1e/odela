# Harness 工具适配

本页只列 OMP / Pi 暴露的工具与 odela 当前的展示范围。协议映射在 `core.md`，UI 形态在 `desktop.md`。

## 状态口径

- **通用卡片**：`tool.started/updated/completed` 三态、参数、结果、展开详情；不依赖工具名。
- **分类富卡片**：在通用卡片上按工具类别显示终端、文件/diff、搜索结果、todo、任务或 memory 布局。
- **交互**：除卡片外还有原生 UI，能把用户输入回传给 harness。
- **未启用**：OMP 默认关闭，开启后仍走卡片；不承诺专用 UI。
- **不泄漏**：工具原始帧不离开 core；桌面只看到 `Tool`。

## OMP 19.0.1 内置工具

| 工具 | OMP 默认 | odela 当前 |
| --- | --- | --- |
| `read` | 开 | 文件富卡片 |
| `write` | 开 | 文件富卡片 |
| `edit` | 开 | 文件富卡片：修改前/后 + 完整 diff + hunk 保存 |
| `bash` | 开 | 终端富卡片 + 审批 |
| `grep` | 开 | 搜索富卡片 |
| `glob` | 开 | 搜索富卡片 |
| `find` | 检测到 judge 时 | 搜索富卡片 |
| `eval` | 开 | 终端富卡片 |
| `task` | 开 | 任务富卡片：agents/结果行；无子会话树 |
| `wait` | 开 | 任务富卡片 |
| `todo` | 开 | 富卡片 + 全局待办 popover |
| `ask` | 开 | **交互：表单** + 状态卡片 |
| `web_search` | 开 | 搜索富卡片 |
| `lsp` | 开 | 搜索富卡片 |
| `ast_edit` | 开 | 文件富卡片 + 完整 diff + hunk 保存 |
| `debug` | 开 | 终端富卡片 |
| `ast_grep` | 关 | 搜索富卡片（开启后） |
| `github` | 关 | 搜索/结果富卡片（开启后） |
| `checkpoint` | 关 | 任务富卡片（开启后） |
| `rewind` | 关 | 任务富卡片（开启后） |
| `context_notes` | 关 | 任务富卡片（开启后） |
| `new_context` | 关 | 任务富卡片（开启后） |
| `security_scan` | 关 | 任务富卡片（开启后） |
| `memory_edit` | 关 | memory 富卡片（开启后） |
| `retain` | 关 | memory 富卡片（开启后） |
| `recall` | 关 | memory 富卡片（开启后） |
| `reflect` | 关 | memory 富卡片（开启后） |
| `learn` | 关 | memory 富卡片（开启后） |
| `manage_skill` | 关 | 任务富卡片（开启后） |

隐藏工具 `think`、`yield`、`goal` 由 OMP 内部调度；若产生普通工具事件，仍按卡片显示。

OMP 的扩展/插件工具（例如 `browser`、`computer`、`tts`、`generate_image`）没有固定内置清单；只要通过标准 `tool_execution_*` 发出，就按同一套卡片适配，工具结果里的图片会解码显示。odela 的 browser pane 由 `odela` CLI 控制，也接收工具卡里的 http(s) 地址；它不是 OMP 工具的前端。

表单里的 `file`、`submit`、`reset`、`button` 输入与 OMP 终端渲染器一致地忽略；其余标准控件可提交。

## Pi 1.6.0 内置工具

| 工具 | Pi 默认 | odela 当前 |
| --- | --- | --- |
| `read` | 开 | 文件富卡片 |
| `bash` | 开 | 终端富卡片 |
| `powershell` | Windows | 终端富卡片 |
| `edit` | 开 | 文件富卡片 |
| `write` | 开 | 文件富卡片 |
| `grep` | 关 | 搜索富卡片（开启后） |
| `find` | 关 | 搜索富卡片（开启后） |
| `ls` | 关 | 搜索富卡片（开启后） |

Pi 的扩展/MCP 工具（例如 `ask_question`）如果是标准工具事件，同样按卡片显示。

- 工具调用统一走 `tool.*`，按同一套分类富卡片显示，不在 core 按工具名写特例。
- Pane 交互：`select`、`confirm`、`input`、`editor`、`ask`（Pi 自身的 UI 请求）。
- Pi 不发 OMP 的 HTML `form` 请求，因此没有 form 渲染路径。
- `Subagents=false`；`HostTools=false`；M1 不开放 host tools。

## Activity panes

- `subagents`：OMP `subagent_lifecycle/progress` 实时流，状态、当前工具、context 和 task 快照；重连由 `session.snapshot.subagents` 恢复，结果行可回退到 task 工具数据。
- `jobs`：running 工具和 OMP `details.async` 的后台任务列表；按需显示。
- `workbench`：Memory / Skills / Checkpoints / Security / Web / GitHub / Code 分页查看对应工具记录；按需显示。

## 审批

审批不是按工具名写死的。OMP 发 `confirm` / `select` 时，core 归一成 workspace `ui.requested`；桌面按当前会话的 approval mode 显示允许/拒绝或选项。没有可用 UI 时 fail closed。

## 验证

- 卡片：`just check`、OMP fixture 回放、真实 OMP smoke。
- 表单：`TestParseFormFields`、`TestFormRequestIsNormalized`、`TestFormAnswerShape`、真实 `ask` 表单提交。
- 新工具：先确认走标准 `tool_execution_*`；需要专用交互时再改契约，不在桌面按工具名分支。
