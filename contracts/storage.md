# 存储格式

机器可读 JSON Schema 2020-12 见 [`schemas/`](schemas/)：`config.schema.json`、`meta.schema.json`、`message.schema.json`、`messages.schema.json`；[`openrpc.json`](openrpc.json) 的 `x-odela-storage` 与 `components.schemas` 引用同一份 schema。[`examples/`](examples/) 中的 `config.json`、`bot-meta.json`、`messages.jsonl` 由这些 schema 校验。

daemon 是唯一写者；客户端不直接读写这些文件。路径变量 `ODELA_HOME` 默认 `~/.odela`，`ODELA_WORKSPACE_ROOT` 默认 `~/odela-workspace`。

```txt
<ODELA_HOME>/
  config.json                 # 全局配置
  odela.sock                  # Unix socket（macOS/Linux）；Windows 默认用 named pipe，不落文件
  odela.lock                  # daemon 单实例锁（pid + socket 路径）
  bots/
    <bot-id>/
      meta.json               # Bot 元数据（原子写）
      messages.jsonl          # 消息时间线（一行一条 JSON）
<ODELA_WORKSPACE_ROOT>/
  <bot-name>/                 # Bot 工作空间目录（内容 odela 不管理、不存储）
```

不存储：终端屏幕、agent 会话/状态机、workspace 文件内容、审批状态表、密钥/令牌。

## `config.json`

```json
{
  "default_agent": "pi"
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `default_agent` | string | 新建 Bot 的默认 agent 可执行名，默认 `pi` |

- 首次启动缺失时由 daemon 原子创建为默认值；已存在则读取，损坏时报错（不静默覆盖）。
- 写入方式：同目录临时文件 + `rename` 原子替换。

## `bots/<bot-id>/meta.json`

```json
{
  "id": "odela",
  "name": "odela",
  "color": "#3ecf9a",
  "workspace": "/home/me/odela-workspace/odela",
  "agent": "pi",
  "terminal_ref": "t7",
  "created_at": "2026-12-23T08:00:00.000Z"
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | `[a-z0-9][a-z0-9_-]{0,31}`；首启默认 Bot 固定为 `odela`（`name` 同为 `odela`）；其他为 `b_` + 随机十六进制 |
| `name` | string | `[a-z0-9][a-z0-9_-]{0,31}`，首字符为字母或数字；重名由 daemon 追加 `-2`、`-3`… 后缀（超长时截断主体） |
| `color` | string | `#rrggbb` 小写；未指定时从默认调色板选未使用颜色，否则随机；默认 Bot 为 `#3ecf9a` |
| `workspace` | string | 绝对路径，位于 `<ODELA_WORKSPACE_ROOT>` 下，默认 `<root>/<name>`；删除时只删根内目录 |
| `agent` | string | 拉起终端的 agent，默认 `pi` |
| `terminal_ref` | string | 官方 `hc terminal.run` 返回的 `address`（如 `t7`）；拉起失败时为空字符串 |
| `created_at` | string | RFC3339 UTC 毫秒时间戳 |

写入方式：同目录临时文件 + `rename` 原子替换（文件权限 `0644`）；目录 `bots/<id>/` 不存在时创建。`terminal_ref` 在启动对账重拉后更新。

## `bots/<bot-id>/messages.jsonl`

一行一个 JSON 对象，按时间顺序（旧→新）追加。字段：

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | string | 是 | 消息唯一 id，`m_` + 随机十六进制 |
| `ts` | string | 是 | RFC3339 UTC 毫秒时间戳 |
| `role` | string | 是 | `user`：用户/外部 agent 发给 Bot；`bot`：Bot 反馈或提问；`system`：daemon 生成的可见系统提示（如 `hc terminal.send` 失败） |
| `kind` | string | 是 | `text` 或 `question` |
| `text` | string | 是 | 消息正文（可含换行/Unicode，以 JSON 转义保存在单行内） |
| `options` | string[] | 否 | 仅 `kind=question`：问题选项（非空字符串，最多 20 项）；无选项时字段缺省 |
| `answered` | boolean | 否 | 仅 `kind=question`：创建时为 `false`，`messages.answer` 成功后变为 `true` |

示例（`examples/messages.jsonl` 同款）：

```jsonl
{"id":"m_0a1b2c3d4e5f","ts":"2026-12-23T08:01:02.123Z","role":"user","kind":"text","text":"你好"}
{"id":"m_1b2c3d4e5f60","ts":"2026-12-23T08:01:05.000Z","role":"bot","kind":"text","text":"收到，开始处理。"}
{"id":"m_2c3d4e5f6071","ts":"2026-12-23T08:02:10.500Z","role":"bot","kind":"question","text":"采用方案 A 吗？","options":["采用","暂不"],"answered":false}
{"id":"m_3d4e5f607182","ts":"2026-12-23T08:02:30.000Z","role":"system","kind":"text","text":"发送失败：..."}
```

写入与容错：

- 普通消息：`O_APPEND` 追加一行 JSON + `\n`。
- `messages.answer` 标记 `answered=true`：读出全部行，仅替换目标问题行为新的单行 JSON，再同目录临时文件 + `rename` 原子重写；损坏行按原始字节保留。
- 读取：逐行解析；空行跳过；JSON 解析失败或缺少必填字段/枚举非法的行跳过并记日志，不使整个时间线失败。`kind=question` 缺少 `answered` 字段按未回答容忍（`false`）；`answered` 只对 `question` 有效。
- 不存分页元数据：`messages.list` 的 `after`/`limit` 在内存中按上述文件顺序计算。
- 消息 id/时间戳由 daemon 生成；同一文件内 id 唯一。
