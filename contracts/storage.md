# 存储格式

机器可读 JSON Schema 2020-12 见 [`schemas/`](schemas/)：`config.schema.json`、`meta.schema.json`、`message.schema.json`、`messages.schema.json`、`attachment.schema.json`、`read.schema.json`；[`openrpc.json`](openrpc.json) 的 `x-odela-storage` 与 `components.schemas` 引用同一份 schema；[`examples/`](examples/) 提供受校验样例。

daemon 是唯一写者；客户端不直接读写文件。`ODELA_HOME` 默认 `~/.odela`，`ODELA_WORKSPACE_ROOT` 默认 `~/odela-workspace`。

```txt
<ODELA_HOME>/
  config.json                 # 全局配置（当前仅 default_agent）
  odela.sock                  # Unix socket；Windows 默认 named pipe
  odela.lock                  # 单实例锁
  bots/
    <bot-id>/
      meta.json               # Bot 元数据（原子写）
      read.json               # 已读游标（原子写）
      messages.jsonl          # 消息时间线（一行一条 JSON）
      attachments/
        <attachment-id>/
          meta.json           # Attachment 元数据（wire 同形，无路径）
          blob                # 原始字节（0644，无可执行位）
<ODELA_WORKSPACE_ROOT>/
  <bot-name>/                 # Bot 工作空间（内容 odela 不管理、不存储）
```

不存储：终端屏幕、agent 会话/状态机、workspace 文件内容、审批状态表、密钥/令牌、附件来源路径。

## `config.json`

```json
{"default_agent":"pi"}
```

`default_agent` 为新建 Bot 的默认 agent 可执行名，默认 `pi`。首次缺失原子创建；已存在则读取，损坏报错。写入：同目录临时文件 + `rename`，权限 0644。

## `bots/<bot-id>/meta.json`

```json
{
  "id": "odela",
  "name": "odela",
  "color": "#3ecf9a",
  "avatar": "blob-4",
  "workspace": "/home/me/odela-workspace/odela",
  "agent": "pi",
  "terminal_ref": "t7",
  "created_at": "2026-12-23T08:00:00.000Z"
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | `[a-z0-9][a-z0-9_-]{0,31}`；首启默认 Bot 为 `odela`；其他为 `b_` + 12 位随机十六进制 |
| `name` | string | 同 id 规则；create 重名追加 `-2`、`-3`… 后缀（截断保持合法）；`bots.update` 改名需唯一（冲突 `-32602`），只改显示名，不搬 workspace/不重启终端 |
| `color` | string | `#rrggbb` 小写；默认 Bot `#3ecf9a`；未指定按调色板选未用色 |
| `avatar` | string? | 可选；`blob-0`..`blob-4`。旧数据/缺省时有效值（wire/事件）按 Bot id 派生：UTF-8 字节 FNV-1a 32-bit（`hash=2166136261; hash^=b; hash*=16777619` uint32）取 `abs(int32(hash)) % 5` → `blob-<n>`（`odela` → `blob-4`）。meta 中可省略不强制回写 |
| `workspace` | string | 绝对路径，位于 `<ODELA_WORKSPACE_ROOT>` 下，默认 `<root>/<name>`；删除只删根内目录 |
| `agent` | string | 拉起终端的 agent，默认 `pi` |
| `terminal_ref` | string | 官方 `hc terminal.run` 返回的 `address`；拉起失败为空字符串 |
| `created_at` | string | RFC3339 UTC 毫秒时间戳 |

写入：同目录临时文件 + `rename`，权限 0644；`terminal_ref` 在启动对账重拉后更新。

## `bots/<bot-id>/read.json`

```json
{"last_read_message_id":"m_2c3d4e5f6071","updated_at":"2026-12-23T08:03:00.000Z"}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `last_read_message_id` | string \| null | 已读游标指向任意角色消息 id；无消息为 `null` |
| `updated_at` | string | RFC3339 UTC 毫秒时间戳 |

- **迁移**：旧 Bot 无 `read.json` 时，daemon 在 Init/首次读取把游标初始化为当前最后一条消息 id（无消息则 `null`）并写入——旧历史全部已读，不制造未读爆炸。
- **损坏**：JSON 损坏/字段非法记告警并按缺失处理（同样初始化写回），不阻塞启动。
- **未读定义**：`unread_count` = 游标之后 `role=bot` 的消息数（`text` 与 `question` 都计入，含已回答 question；**不含** `user`/`system`）。游标 `null` 表示从开头计；游标 id 找不到按全部已读（0）处理并告警。
- 写入：同目录临时文件 + `rename` 原子替换；不在 `messages.jsonl` 增已读字段。
- 更新路径：`messages.markRead` 只前进/幂等；省略目标=最新消息（无消息无操作）。`messages.answer` 不改变未读（问题此前已计入）。

## 附件 `bots/<bot-id>/attachments/<attachment-id>/`

- 目录名 `attachment-id = a_ + 12 位小写十六进制`；随机生成后固定，绝不用原文件名作磁盘路径。
- `meta.json`：与 [`schemas/attachment.schema.json`](schemas/attachment.schema.json) 同形（`id,name,mime,size,sha256,kind`），不含任何主机/来源路径。`blob`：原始字节（权限 0644，不保留可执行位）。
- `name`：取来源 basename，去控制字符/换行/NUL/路径分隔符并 trim，保留 Unicode，1..255 字符（超长截断；全空回退 `attachment`），仅作展示。
- 大小：单文件 1..20 MiB（20×1024×1024）；空文件/不可读/非普通文件/符号链接拒绝。
- MIME 白名单（按内容嗅探，声明扩展名不信任）：`image/png`、`image/jpeg`、`image/gif`、`image/webp`（`kind=image`）；`application/pdf`、`text/plain`、`text/markdown`、`application/json`、`text/csv`（`kind=file`）。SVG/HTML/XML/JS/脚本/可执行/压缩包/非法 UTF-8 等拒绝。
- 写入：`attachments/.staging-*` 临时目录写 `blob` + `meta.json` 后 `rename` 为 `<attachment-id>`；失败清理临时目录。
- 引用：消息行保存完整 `Attachment[]`（≤10，唯一 id）元数据，不内嵌二进制；`attachments.discard` 仅允许删除未被任何消息引用的目录（已引用 `-32014`）；删除 Bot 时随记录目录整体删除。
- 启动 GC：`Init` 清理 `.staging-*` 临时目录，并删除超过 24h 未被任何消息引用的孤儿附件目录；已引用附件不删。
- 投递路径：`messages.sendToBot`/`messages.answer` 调用 `hc terminal.send` 时在文本末尾附加每个附件一行 `[附件] <name> → <ODELA_HOME>/bots/<id>/attachments/<attachmentId>/blob`（绝对路径，有正文时前置空行 `\n\n`）；该路径不出现在 `Message`/`get_messages`/事件/CLI JSON 中。

## `bots/<bot-id>/messages.jsonl`

一行一个 JSON 对象，按时间顺序（旧→新）追加。字段：

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | string | 是 | `m_` + 12 位小写十六进制（随机生成） |
| `ts` | string | 是 | RFC3339 UTC 毫秒时间戳 |
| `role` | string | 是 | `user` / `bot` / `system`（daemon 可见系统提示） |
| `kind` | string | 是 | `text` / `question` |
| `text` | string | 是 | 消息正文；**仅当 `attachments` 非空时允许空字符串**（纯附件消息），否则必须非空 |
| `options` | string[] | 否 | 仅 `kind=question`：非空选项 1..20 |
| `answered` | boolean | 否 | 仅 `kind=question`：创建 `false`，`messages.answer` 后 `true`；缺省读作 `false` |
| `attachments` | Attachment[] | 否 | 仅 `user`/`bot` 消息可带（1..10，唯一 id）；无附件时字段缺省 |

示例：

```jsonl
{"id":"m_0a1b2c3d4e5f","ts":"2026-12-23T08:01:02.123Z","role":"user","kind":"text","text":"你好"}
{"id":"m_1b2c3d4e5f60","ts":"2026-12-23T08:01:05.000Z","role":"bot","kind":"text","text":"收到，开始处理。"}
{"id":"m_2c3d4e5f6071","ts":"2026-12-23T08:02:10.500Z","role":"bot","kind":"question","text":"采用方案 A 吗？","options":["采用","暂不"],"answered":false}
{"id":"m_3d4e5f607182","ts":"2026-12-23T08:02:30.000Z","role":"system","kind":"text","text":"发送失败：..."}
{"id":"m_4e5f60718293","ts":"2026-12-23T08:02:40.000Z","role":"bot","kind":"text","text":"","attachments":[{"id":"a_0123456789ab","name":"screenshot.png","mime":"image/png","size":12345,"sha256":"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855","kind":"image"}]}
```

写入与容错：

- 普通消息 `O_APPEND` 追加一行 JSON + `\n`。
- `messages.answer` 标记 `answered=true`：读全部行，仅替换目标问题行为新单行，同目录临时文件 + `rename` 原子重写（保留损坏原始行）。
- 读取逐行解析；空行跳过；JSON 解析失败/缺必填/枚举非法/附件非法的行跳过并公告警；`question` 缺 `answered` 补 `false`；`text` 空且无附件视为非法行跳过。
- 不存分页元数据；`messages.list`/`context`/`search.query` 在内存中按文件顺序计算；消息 id/时间戳由 daemon 生成，同一文件内 id 唯一。
