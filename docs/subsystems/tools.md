# Pi 工具适配

本页只列 Pi 暴露的工具与 odela 当前的展示范围。协议映射在 `core.md`，UI 形态在 `desktop.md`。

## 状态口径

- **通用卡片**：`tool.started/updated/completed` 三态、参数、结果、展开详情；不依赖工具名。
- **分类富卡片**：在通用卡片上按工具类别显示终端、文件/diff、搜索结果、todo、任务或 memory 布局。
- **交互**：除卡片外还有 extension UI 控件，能把用户输入回传给 Pi。
- **不泄漏**：工具原始帧不离开 core；桌面只看到 `Tool`。

## Pi 1.8 内置工具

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
- extension UI：`select`、`confirm`、`input`、`editor`。
- Pi 没有 `ask` / `form` / `open_url`，因此没有对应卡片。
- `Subagents=false`；`HostTools=false`；不开放 host tools。

## Activity panes

- `subagents`：观察 Pi tool result 和 async widget，显示 agent 状态、当前工具、context 和 task 快照；完整子会话 transcript 暂不承诺。

## Extension 交互

交互不是按工具名写死的。Pi extension 发 `confirm` / `select` / `input` / `editor` 时，core 归一成 workspace `ui.requested`；桌面按真实请求渲染。没有可用 UI 时 fail closed。

## 验证

- 卡片：`just check`、Pi fixture 回放、真实 Pi smoke。
- extension UI：Pi `select` / `confirm` / `input` / `editor` 回放。
- 新工具：先确认走标准 `tool_execution_*`；需要专用交互时再改契约，不在桌面按工具名分支。
