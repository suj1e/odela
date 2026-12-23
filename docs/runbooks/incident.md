# 事故处置

新 odela（`apps/core` daemon `odelad` + `apps/cli` `odela` + Electron desktop）。事故处理后同步 `LESSONS.md` 与相关 runbook。

## 1. 止损

- 停止 desktop；必要时停止 daemon/CLI（结束 `odelad` 进程）。
- 不要删除 `~/.odela/` 与 `~/odela-workspace/`；先保留现场。需要禁用某 Bot 时优先停止其终端而不是删目录。
- 若 Releases 资产/updater feed（`latest*.yml`/blockmap）有问题，按 [`rollback.md`](rollback.md) 处理（不移动/删已发布 tag，不重用版本号）；必要时先暂停发布并保留现场资产。

## 2. 取证

- 记录：版本（`odela --version` / `odelad --version` / `app.getVersion()`）、分支与 head sha、平台、复现步骤、用户可见错误。
- 保留：daemon/desktop 日志与相关 `~/.odela/bots/<id>/` 数据副本（仅在本地/受控位置）。
- **不收集**：API key、令牌、`config.json` 中敏感项、完整 agent 会话或终端屏幕内容；日志与工单不写密钥/用户数据。

## 3. 恢复

- 重启 `odelad serve`，确认 `odela bots ls`、`odela config` 可用，Bot 状态以 `hc` 官方事件快照对账。
- 数据损坏：用事故前备份恢复 `~/.odela/` 与 `~/odela-workspace/`；不手改 `messages.jsonl`/`meta.json` 绕过校验。
- 发布/自动更新事故：记录 update feed 版本与客户端状态（检查/下载/安装失败、macOS ad-hoc 回退、Windows/Linux 手动安装），按 [`rollback.md`](rollback.md) 与 [`../release.md`](../release.md) 恢复。

## 4. 复盘

- 写清触发条件、影响范围、时间线、根因、修复与防复发项；补测试/门禁或 `LESSONS.md`。
