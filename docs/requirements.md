# 需求与范围

## 产品

odela 是围绕 MyGo 构建的跨端产品。桌面端直接使用 MyGo；同一套产品能力延伸到手机、中继与核心服务。

MyGo 文档：https://mygo.run/zh/docs

## 应用范围

| 应用 | 职责 | 状态 |
| --- | --- | --- |
| `apps/desktop` | 用户日常使用的桌面客户端，MyGo 应用 | 初始化 |
| `apps/mobile` | 手机端，经 relay 配对与远程访问 | 未开始 |
| `apps/relay` | 手机端跨网络中继；不解析 harness 协议 | 未开始 |
| `apps/core` | 网关、会话宿主与 harness 适配 | 未开始 |

`relay` 只承载手机流量：desktop 走 core 的本地 IPC。`core` 如何接入 OMP / Pi 见 `docs/subsystems/core.md`。

## 明确不做

- 不在本仓库放产品官网与营销内容。
- 不 fork MyGo；把它当依赖使用。
- 未定项进 `docs/decisions/`，不在代码里猜。

## 决议记录

| 日期 | 决议 | 记录 |
| --- | --- | --- |
| 2026-11-20 | 单仓库、`apps/` 分层 | `docs/decisions/0001-single-repo.md` |
| 2026-11-20 | 桌面端采用 MyGo | `docs/decisions/0002-mygo-desktop.md` |

产品范围变化写这里；方案取舍写 `docs/decisions/`，一条一文件。
