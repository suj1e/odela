# 架构

## 约束

- 桌面端是 MyGo 应用：Go 1.27+，不使用 cgo；窗口可选 webview 网页或 MyGo 原生 UI，也可混合。
- 手机端走 MyGo mobile：Go 加 Swift / Kotlin 插件。
- `relay`、`core` 是 Go 服务。
- Web 前端用 Bun 安装与构建；只用原生 UI 的窗口不需要前端工具。
- 跨端协议只存在于 `contracts/`。

## 组成

| 层 | 位置 | 说明 |
| --- | --- | --- |
| desktop | `apps/desktop` | MyGo；窗口、菜单、托盘、本地能力 |
| mobile | `apps/mobile` | MyGo mobile；配对与远程访问 |
| relay | `apps/relay` | 手机端跨网络中继；只转发 workspace 流量 |
| core | `apps/core` | 网关、会话宿主、harness 适配 |
| harness | core 子进程 | OMP / Pi，由 adapter 接入 |
| contracts | `contracts/` | 协议、事件、错误码的单一事实源 |

## 数据流

```txt
desktop ── local IPC ──────────────┐
                                   ├─> core ── stdio RPC ──> harness 进程
mobile  ── relay 隧道 ─────────────┘
```

- core 是唯一持有 session 和 harness 进程的进程；桌面窗口关闭不影响运行。
- desktop 走本机 IPC，不经过 relay；relay 只服务 mobile。
- relay 只做隧道与连接管理，不解析 OMP / Pi 帧，也不持有 session 状态。
- harness 协议差异由 core 的 adapter 消化；上层只认 workspace 模型，见 `docs/subsystems/core.md`。
- 跨端消息格式由 `contracts/` 定义，应用代码不得私自定义线上字段。

## 取舍

- **单仓库**：四端共享契约与版本，避免协议漂移；代价是 CI 要按路径裁剪。
- **Go 为中心**：桌面与手机共用业务逻辑；UI 层各自原生。
- **不使用 cgo**：交叉编译简单，符合 MyGo 的构建方式。
- **多 harness adapter**：OMP / Pi 各一个驱动，向上归一成 workspace 模型；代价是每个 harness 一套协议测试，收益是新增 harness 不动客户端。
- **native session 为事实源**：直接复用 harness 的 resume / fork；core 的 transcript 只是可重建缓存。

## 未定

- 桌面端窗口形态（webview / 原生 UI / 混合）与首个切片。
- core 的宿主形态：独立 daemon，还是 MyGo 托盘应用；前者不依赖 GUI，后者需要 `Power.KeepRunning`。
- relay 是否也复用于远程 desktop；当前只按手机流量设计。
- 移动端与 core 的配对协议、鉴权与端到端加密。
- host tools 的资源所有权：哪些工具由 core 执行，哪些必须回到 desktop。

未定项先写 ADR，定了再更新这里。
