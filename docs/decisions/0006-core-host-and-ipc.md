# 0006 core 独立 daemon 与本地 IPC

- 日期：2026-11-21
- 状态：已采纳

## 背景

core 持有 session 与 harness 子进程，desktop 关窗后仍要运行；M1 还要覆盖关窗重开、core 重启、断线恢复。`tech-design.md` 把 core 宿主形态列为未定，desktop ↔ core 的本地 IPC 鉴权也没有事实源。ADR-0005 的 CLI 控制面是 desktop 自己的用户级 socket，不能和 core IPC 混用。

## 选项

1. 独立 headless daemon：不依赖 GUI，desktop 首次启动拉起，已运行则 attach；代价是进程生命周期与 token 要自己管。
2. GUI 托盘应用：可与 desktop 打包在同一 GUI 进程，启动和发布更重；托盘只是可选控制面。
3. 嵌入 desktop 进程：实现最简单，但 desktop 退出会带走 session，违背核心需求「窗口关闭后继续」。

## 结论

选 1。M1 只交付 headless daemon；托盘、开机自启、崩溃自动重启都不在 M1。

- **进程**：desktop 启动时先探测用户级 socket；连不上就拉起安装包内的 `odela-core`，等 ready 后 attach。desktop 退出不结束 core；core 退出后由下一次 desktop 启动重新拉起，不做守护重启。
- **升级**：打包版 desktop 在 auth ack 中校验 core 版本；与自身版本不一致时停止旧 `odela-core`（按随包二进制路径定位，避免误杀其他进程），再拉起新 core。没有版本字段的旧 core 视为 legacy，同样替换。开发模式不强制版本，便于 attach 本地构建的 core。
- **路径**：socket 与 token 放用户数据目录下的 `run/`，目录权限 0700。core 用 `--socket <path>` 指定 socket；desktop 用同一规则解析。macOS `~/Library/Application Support/odela/run/`，Linux `$XDG_RUNTIME_DIR/odela/`（无该变量时 `~/.local/state/odela/run/`），Windows `%LOCALAPPDATA%\odela\run\`。
- **鉴权**：core 每次启动生成 32 字节随机 token，原子写 `run/core.token`，权限 0600（Windows 用当前用户 ACL）；desktop 重连时重新读取。token 不进配置文件、日志或 `contracts/`；Unix socket 同时限制 0600。
- **边界**：CLI 连 desktop 的 control socket（ADR-0005）；core IPC 只给 desktop 和本机 workspace 客户端。两套 socket、token、生命周期独立。
- **协议**：沿用 `contracts/workspace` 的 JSONL；握手带 `protocolVersion`，不兼容直接拒绝，不降级猜测。
- **重启语义**：core 重启后 desktop 重连先拿 `session.snapshot`；未完成 turn 标记 aborted，不自动重放；有 native session 文件的 session 走 resume。

## 复审条件

- 需要跨用户或跨机器连接 core。
- 需要开机自启或崩溃自动重启。
- token 文件方案被平台权限模型证明不安全，改用系统凭据存储。

## 后果

- desktop 要实现 core 探测/拉起/attach、token 读取和重连；core 要实现 ready 握手、token 生成、路径解析。
- 安装器要携带 `odela-core`；升级/卸载保留用户数据目录下的 session，除非用户显式清理。
- `tech-design.md` 不再把 core 宿主形态列为未定；`subsystems/core.md` 的宿主与传输段落以本 ADR 为准。
- 托盘、systemd/launchd、自动重启需要新 ADR。
