# 需求与范围

范围边界、M1 不做什么、里程碑切片见 `docs/scope.md`。本页只写产品需求与决议。

## 产品

odela 是围绕 MyGo 构建的跨端产品。桌面端直接使用 MyGo；同一套产品能力延伸到手机、中继与核心服务。

MyGo 文档：https://mygo.run/zh/docs

## 核心需求

1. **本地优先**：desktop 走 core 的本地 IPC，不经过 relay；只有 mobile 走 relay。
2. **多 harness**：OMP 与 Pi 首批接入；新增 harness 只加 adapter，不改 desktop / mobile。
3. **窗口关闭后继续**：core 持有 session 与 harness 进程，重开桌面能接上。
4. **协议单一事实源**：跨端类型只来自 `contracts/`；harness 原始帧不出 core。
5. **安全默认**：审批没有可用 UI 时 fail closed；密钥进系统凭据存储；第三方页面按 untrusted 处理。
6. **可验证**：`just check` + adapter conformance + 本地 smoke，不靠口头「跑过了」。
7. **Agent 可控**：`odela` CLI 暴露语义命令；OMP / Pi 通过 shell 发现并控制 pane，不依赖坐标点击。
8. **发布口径**：界面默认中文；License MIT；遥测默认关，崩溃报告 opt-in。

## 明确不做

见 `docs/scope.md`，本页不重复。

## 决议记录

| 日期 | 决议 | 记录 |
| --- | --- | --- |
| 2026-11-20 | 单仓库、`apps/` 分层 | `docs/decisions/0001-single-repo.md` |
| 2026-11-20 | 桌面端采用 MyGo | `docs/decisions/0002-mygo-desktop.md` |
| 2026-11-20 | 多 harness 适配器架构 | `docs/decisions/0003-multi-harness-adapters.md` |

产品范围变化写这里；方案取舍写 `docs/decisions/`，一条一文件。
