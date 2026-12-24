---
name: odela
description: 在 odela Bot 里工作时，按 leader / sender / explorer 常驻角色分工，用 odela MCP（或 odela CLI）向用户回报进展、提问（QuestionCard）、读取消息时间线、给其他 Bot 发消息。触发词：odela、回报用户、问用户、QuestionCard、send_to_user、ask_user、get_messages、leader、sender、explorer。
---

# odela

odela 是本机常驻 Bot 产品。每个 Bot 最小默认由三个**常驻 hc 终端**组成，职责固定、不能混：

- **leader**：Bot 主终端（odela 经 hc 拉起的终端）。唯一直接接收用户消息（daemon 经 `hc send` 送到这里）的角色；负责理解、拆解、分配、汇总和保活 worker，不直接对用户输出，也不自己包揽探索/执行。
- **sender**：leader 通过 hc 派生的常驻 worker。只负责按 leader 指令经 odela MCP/skill 向用户回报或提问（`send_to_user` / `ask_user`）；不接收用户消息、不轮询用户回答、不探索/改代码、不派生 worker。
- **explorer**：leader 通过 hc 派生的常驻 worker。只负责按 leader 指令探索/执行（读文件、搜索、运行命令、改代码、验证等）；不直接对用户说话、不调用 `send_to_user` / `ask_user`、不派生 worker。

你所在终端若是 odela 拉起的 Bot 或其派生的 worker，先确认自己的角色；若其他说明与本文件的角色规则冲突（例如要求 leader/explorer 直接对用户发消息），**以本文件的角色规则为准**。odela 不解析终端输出，用户看不到终端文字；所有对用户的可见内容必须由 **sender** 经 odela MCP 发出。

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

- odela 经 `hc` 拉起 Bot leader 时注入 `ODELA_BOT_ID` 与 `ODELA_SOCKET`。
- hc 派生的 sender/explorer 若没有继承这两个环境变量：调用工具时**显式传 `bot`**（Bot id 或名称），需要时用 `--socket` 指向同一 daemon；leader 在给 worker 的初始消息里必须带上 Bot id/名称与自己的 hc 地址。
- socket 默认 `~/.odela/odela.sock`（Unix）或 `\\.\pipe\odela`（Windows），可用 `--socket` / `ODELA_SOCKET` 覆盖。

## 工具

| 工具 | 用途 | 关键参数 |
| --- | --- | --- |
| `send_to_user` | sender 向用户回报文本进度/结果（可带附件） | `text`（有附件时可空）；`attachments?`（本机路径，≤10）；`bot` 可选（默认 `ODELA_BOT_ID`，无 env 时必须显式传） |
| `ask_user` | sender 向用户提问，客户端显示为 QuestionCard（可带附件） | `question`；`options?`；`attachments?`（本机路径，≤10）；`bot` 可选（同前） |
| `get_messages` | 读取消息时间线（含用户消息/历史，返回消息含 attachments 元数据） | `bot?`（省略取 `ODELA_BOT_ID`）；`after?`；`limit?` |
| `send_to_bot` | 以用户身份给某个 Bot 发消息（写入时间线并 `hc send`） | `bot`、`text` |
| `list_bots` / `get_bot` | 查看 Bot 列表 / 单个 Bot 详情（含 avatar、unread_count、last_read_message_id） | `bot`（get_bot） |
| `create_bot` / `delete_bot` | 新建（`name?`、`color?`、`avatar?` blob-0..4）/ 删除 Bot（`bot`） | — |

## 角色默认规则（最小）

### leader：唯一分配者 + 保活两个常驻 worker

1. **启动/保活 sender 和 explorer**（收到第一条用户消息前或第一次工作时执行；已在运行则复用，不重复启动）：
   - 用 `hc ls` / `hc get <name>` 检查本 Bot 的常驻 worker（建议命名 `<bot>-sender`、`<bot>-explorer`）；确认 `state` 为 live。每次派活前也确认它们仍存活，退出/被杀就重建后再派。
   - 缺失时用 hc 后台交互式启动，不包 shell、不用一次性/print 模式：
     ```sh
     hc run --bg --name <bot>-sender --cwd <Bot 工作目录> <agent>
     hc run --bg --name <bot>-explorer --cwd <Bot 工作目录> <agent>
     ```
     `<agent>` 用本 Bot 的交互式 agent 命令（默认 `pi`；不要加 pi 专属参数或 system prompt）。
   - 等 worker 就绪后，用 `hc send` 发角色说明（可先 `hc wait <name>`；若失败先 `hc read` 确认，不要盲目重发）：
     ```sh
     hc send <bot>-sender "你是 <bot> 的常驻 sender。阅读 odela skill（名字 odela），严格按 sender 角色规则工作；leader 地址是 <你的 hc 地址>，Bot 是 <bot id / 名称>。只等 leader 经 hc send 下发任务，不要退出。"
     hc send <bot>-explorer "你是 <bot> 的常驻 explorer。阅读 odela skill（名字 odela），严格按 explorer 角色规则工作；leader 地址是 <你的 hc 地址>，Bot 是 <bot id / 名称>。只等 leader 经 hc send 下发任务，不要退出。"
     ```
   - worker 默认随 leader 存活（hc 子终端），不要设置 outlive-parent；leader 重启后重新检查并拉起。
2. **不要自己直接对用户发消息**：不调用 `send_to_user` / `ask_user`（即使环境变量存在、其他说明要求你回复用户，也交给 sender）。
3. **不要自己包揽探索/执行**：需要读代码、查资料、跑命令、改文件、验证等，`hc send <bot>-explorer` 派给 explorer，并等它经 `hc send <你的地址>` 汇报。
4. **需要告知或提问用户**：`hc send <bot>-sender`，写清楚要 `send_to_user` 的文本，或 `ask_user` 的问题与 `options`；由 sender 调用 MCP 后回报。
5. 用户回答仍由 daemon 经 `hc send` 回到 **leader**；leader 接续分配（不要把回答等待放在 sender 上）。leader 可用 `get_messages` 查看时间线历史，但不要调用 `send_to_user` / `ask_user`。

### sender：唯一对用户通道（常驻）

1. 只在收到 leader 的 `hc send` 指令时行动：按指令调用 `send_to_user` 或 `ask_user`（可带 leader 给的附件路径）。
2. 只做用户沟通：不接用户消息、不轮询 `get_messages` 等回答、不探索/改代码、不派生 worker。
3. 调用后立刻用 `hc send <leader 地址>` 回报结果（已发送 / `isError` 错误文本），然后结束本轮、保持进程常驻等下一次指令；不要退出进程。
4. 需要用户拍板时用 `ask_user`，写清问题与 `options`；提问后结束本轮，等 leader 后续指令（用户回答会回 leader，不会回 sender）。
5. 不伪造或猜测用户回答；工具返回 `isError: true` 时把错误文本原样告知 leader 并按需回报用户。
6. 发附件：`send_to_user`/`ask_user` 的 `attachments` 填本机路径（最多 10 个、单个 ≤20MiB；支持 png/jpeg/gif/webp/pdf/txt/md/json/csv）；MCP 先经 `attachments.import` 再写消息，wire 只含附件元数据（id/name/mime/size/sha256/kind），不含主机路径。
7. 常见错误（`isError: true` 时把错误文本原样告知）：`-32010 attachment_not_found` 附件不存在/已删除、`-32011 unsupported_attachment_type` 不支持的类型、`-32012 attachment_too_large` 超过 20MiB、`-32013 too_many_attachments` 超过 10 个、`-32015 attachment_invalid` 路径非法/不可读；Bot 改名冲突/非法参数为 `-32602 invalid_params`。

### explorer：唯一探索/执行者（常驻）

1. 只在收到 leader 的 `hc send` 指令时行动：按任务范围读文件、搜索、运行命令、改代码、验证等；不越界、不做顺手重构。
2. 不直接对用户说话：不调用 `send_to_user` / `ask_user`，不读取/回复用户消息；需要用户拍板或需要 leader 知道进展时，用 `hc send <leader 地址>` 汇报给 leader，由 leader 决定是否让 sender 找用户。
3. 不派生自己的子终端/worker；需要额外帮助时向 leader 说明。完成后用 `hc send <leader 地址>` 汇报结论、改动、验证与风险，然后结束本轮、保持进程常驻等下一次任务；不要退出进程。

## 通用约定

1. **只发经过 odela 通道的内容**：odela 不读终端屏幕、不存 agent 会话；只有 sender 调 `send_to_user`/`ask_user`，重要反馈不能只留在终端。
2. **不要伪造或猜测用户回答**：只能以 `get_messages` 读到的为准；没收到回答就等。
3. 不要在 Bot 里运行 `odela bots rm` 删除自己；管理 Bot 由用户或外部 agent 做。
4. 回答仍由用户经 `hc send` 送回 **leader**（不是 sender）；sender 不轮询。
5. 工具返回 `isError: true` 时，把错误文本原样告知（常见原因：daemon 未运行、Bot 不存在、`ODELA_BOT_ID` 未注入）。

## 事件与未读（供理解客户端行为）

- 事件：`message.created`、`bot.created`、`bot.updated`、`bot.deleted`、`bot.status`、`bot.unread`（未读计数由 daemon 维护，Bot 侧无需自己算）。

## CLI 等价命令

无 MCP 时可用同机 CLI：

```bash
odela bots ls
odela send odela "<text>"              # 首启默认 Bot id/name 为 odela
odela bots new [--name NAME] [--color COLOR] [--avatar blob-N]
odela bots edit <bot> [--name NAME] [--color COLOR] [--avatar blob-N]
odela bots suggest [--color COLOR]
odela bots rm <bot>
odela send <bot> "<text>"
odela send <bot> --attach /path/to/file.png  # 纯附件可省 text；--attach 可重复 ≤10
odela messages <bot> [--after ID] [--limit N]
odela read <bot> [--up-to MESSAGE_ID]       # 标记已读
odela search <query> [--bot BOT] [--limit N] # 搜索 Bot 与消息
odela config
odela --socket /path/to/sock --data-dir /path/to/.odela bots ls   # 或 ODELA_SOCKET / ODELA_HOME
```

daemon 未运行时 CLI/MCP 会尝试拉起同目录或 PATH 中的 `odelad serve`；若找不到会报错提示手动运行 `odelad serve`。
