---
name: odela
description: 在 odela Bot 里工作时，用 odela MCP（或 odela CLI）向用户回报进展、提问（QuestionCard）、读取消息时间线、给其他 Bot 发消息。触发词：odela、回报用户、问用户、QuestionCard、send_to_user、ask_user、get_messages。
---

# odela

odela 是本机常驻 Bot 产品。你所在终端若是 odela 拉起的 Bot（或其派出的 sender），
通过 **odela MCP** 把反馈发给用户、向用户提问；不要把结果只留在终端里，odela 不解析终端输出。

## 配置（由用户完成，odela 不注入配置）

用户把 `odela mcp` 配成 stdio MCP server，例如：

```json
{
  "mcpServers": {
    "odela": {
      "command": "odela",
      "args": ["mcp"]
    }
  }
}
```

- odela 经 `hc` 拉起 Bot 时注入 `ODELA_BOT_ID` 与 `ODELA_SOCKET`。
- `send_to_user` / `ask_user` 的 `bot` 参数在 Bot 内可省略，自动按 `ODELA_BOT_ID` 归属；
  若环境变量缺失，显式传 `bot`（Bot id 或名称）。
- socket 默认 `~/.odela/odela.sock`（Unix）或 `\\.\pipe\odela`（Windows），可用 `--socket` / `ODELA_SOCKET` 覆盖。

## 工具

| 工具 | 用途 | 关键参数 |
| --- | --- | --- |
| `send_to_user` | 向用户回报文本进度/结果 | `text`；`bot` 可选（默认 `ODELA_BOT_ID`） |
| `ask_user` | 向用户提问，客户端显示为 QuestionCard | `question`；`options?`；`bot` 可选 |
| `get_messages` | 读取消息时间线（含用户消息/历史） | `bot?`（省略取 `ODELA_BOT_ID`）；`after?`；`limit?` |
| `send_to_bot` | 以用户身份给某个 Bot 发消息（写入时间线并 `hc send`） | `bot`、`text` |
| `list_bots` / `get_bot` | 查看 Bot 列表 / 单个 Bot 详情 | `bot`（get_bot） |
| `create_bot` / `delete_bot` | 新建（`name?`、`color?`）/ 删除 Bot（`bot`） | — |

## 行为约定

1. **干完活或需要用户知道进展**：调用 `send_to_user`，写清结论、做了什么、留下的风险；一条消息说清楚一件事实，不刷屏。
2. **需要用户拍板**：调用 `ask_user`，把问题写成一句可直接回答的话；有明确选项时放进 `options`（字符串数组）。
   用户在客户端回答后，回答会作为用户消息经 `hc send` 送到本 Bot 的 **leader**（不是派出的 sender）。
   sender 提完问就结束本次任务、不要轮询 `get_messages` 等回答；由 leader 接收回答并继续执行（leader 可用 `get_messages` 查看时间线）。
3. **不要伪造或猜测用户回答**：只能以 `get_messages` 读到的消息为准；没收到回答就等用户。
4. **只发经过 odela 通道的内容**：odela 不读终端屏幕、不存 agent 会话；重要反馈必须走 MCP 工具。
5. **不要在 Bot 里运行 `odela bots rm` 删除自己**；管理 Bot 由用户或外部 agent 做。
6. 工具返回 `isError: true` 时，把错误文本原样告知（常见原因：daemon 未运行、Bot 不存在、`ODELA_BOT_ID` 未注入）。

## CLI 等价命令

无 MCP 时可用同机 CLI：

```bash
odela bots ls
odela send odela "<text>"              # 首启默认 Bot id/name 为 odela
odela bots new [--name NAME]
odela bots suggest [--color COLOR]
odela bots rm <bot>
odela send <bot> "<text>"
odela messages <bot> [--after ID] [--limit N]
odela config
odela --socket /path/to/sock --data-dir /path/to/.odela bots ls   # 或 ODELA_SOCKET / ODELA_HOME
```

daemon 未运行时 CLI/MCP 会尝试拉起同目录或 PATH 中的 `odelad serve`；若找不到会报错提示手动运行 `odelad serve`。
