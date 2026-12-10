# 0021 Pi 原生 JSONL 会话与显式对账

## 背景

Pi TUI 只按 `*.jsonl` 扫描会话目录，并按会话 `session.id` 识别。核心原先把 native 会话写成 `*.json`；后来改成 `.jsonl` 但仍放在自定义 `--session-dir` 下，于是普通 `pi -c` 只读 Pi 默认目录，终端看不到 odela 的会话。同时 core 维护第四份 transcript 缓存，容易与终端追加的内容分叉。

## 决策

- Pi native session 使用 `.jsonl`，文件名不是身份；会话 id 从文件首行（或紧随其后的 session 记录）读取。
- native 路径使用 Pi 自己的默认会话目录：`~/.pi/agent/sessions/<encoded-cwd>/`（或 `PI_CODING_AGENT_DIR`）。启动不再覆盖 `--session-dir`，这样在会话 cwd 直接运行 `pi -c` / `pi --session <id>` 能打开同一份文件。
- 新会话不预分配文件名；由 Pi 按 `timestamp_sessionid.jsonl` 命名。core 持久化 Pi 上报的 `nativeSessionFile`，它只是恢复用的元数据，不是会话身份。
- core 不保存 transcript 副本；展示从 Pi native JSONL 重建，`ReadTranscript` 缺文件返回错误。
- 每次 prompt 前（且不在 turn 中）先 `switch_session`，再用 `get_entries(since=lastEntryID)` 对账；窗口获焦通过 `session.refresh` 触发同一路径。
- `switch_session` 被扩展取消时返回错误；turn 中不切换。
- cwd 与 native header 不一致时拒绝启动，不自动 `--fork`；恢复优先 `--session <native id>`，拿不到才用路径。
- 不做 fs.watch、定时轮询或实时同步；用户约定不同时使用。

## 取舍

终端和 GUI 交替需要一次显式对账（一次 RPC 往返，实测几十毫秒），但避免了 watcher 与并发合并规则。旧 native 文件不做迁移；升级后未出现在 Pi 默认目录的会话需要重新创建。
