# 架构

## 约束

- 桌面端是纯原生 MyGo 应用：Go 1.27+，不使用 cgo；主界面不用网页窗口、HTML/CSS/JS 前端或 Bun。
- 唯一 WebView 是 browser pane：`ui.WebView`，默认 untrusted，不绑定应用服务。
- 手机端走 MyGo mobile：Go 加 Swift / Kotlin 插件。
- `relay`、`core` 是 Go 服务。
- 跨端协议只存在于 `contracts/`。
- `contracts/` 只有 OpenAPI + JSON Schema + examples；`apps/core`、`apps/desktop` 各自 `go.mod`；生成代码放各 app 的 `internal/protocol/`，不共享 Go 包。

## 组成

| 层 | 位置 | 说明 |
| --- | --- | --- |
| desktop | `apps/desktop` | MyGo 原生 UI；shell + 内置 panes；browser pane 用 `ui.WebView` |
| control | desktop 本地 socket | `odela` CLI 的语义命令，见 ADR-0005 |
| mobile | `apps/mobile` | MyGo mobile；配对与远程访问 |
| relay | `apps/relay` | 手机端跨网络中继；只转发 workspace 流量 |
| core | `apps/core` | 网关、会话宿主、harness 适配；headless daemon，见 ADR-0006 |
| harness | core 子进程 | OMP / Pi，由 adapter 接入 |
| contracts | `contracts/` | 协议、事件、错误码的单一事实源 |

## 数据流

```txt
odela CLI ── local socket ──> desktop
desktop ── local IPC + token ──────┐
                                   ├─> core ── stdio RPC ──> harness 进程
mobile  ── relay 隧道 ─────────────┘
```

- core 是唯一持有 session 和 harness 进程的进程；桌面窗口关闭不影响运行。
- desktop 走本机 IPC + 0600 token，不经过 relay；relay 只服务 mobile。socket 与 token 见 ADR-0006。
- relay 只做隧道与连接管理，不解析 OMP / Pi 帧，也不持有 session 状态。
- harness 协议差异由 core 的 adapter 消化；上层只认 workspace 模型，见 `docs/subsystems/core.md`。
- 跨端消息格式由 `contracts/` 定义，应用代码不得私自定义线上字段。

## 取舍

- **单仓库**：四端共享契约与版本，避免协议漂移；代价是 CI 要按路径裁剪。
- **Go 为中心**：桌面与手机共用业务逻辑；UI 层各自原生。
- **不使用 cgo**：桌面端交叉编译简单，符合 MyGo 的构建方式；手机端是例外。
- **纯原生 UI**：shell 全部用 Go + `ui`，启动快、内存低、不依赖 webview；browser pane 是唯一例外。
- **shell + 内置 panes**：shell 管布局/命令/状态；chat、browser、files、terminal 是内置 pane。
- **CLI 控制面**：agent 通过 `odela --skills` 发现能力，再用语义命令控制 pane；不靠坐标点击，也不给 CLI 开 shell。
- **多 harness adapter**：OMP / Pi 各一个驱动，向上归一成 workspace 模型；代价是每个 harness 一套协议测试，收益是新增 harness 不动客户端。
- **native session 为事实源**：直接复用 harness 的 resume / fork；core 的 transcript 只是可重建缓存。
- **core 独立 daemon**：desktop 拉起或 attach，窗口关闭不影响 session；代价是进程与 token 生命周期由 core/desktop 自己管，见 ADR-0006。

## 未定

- browser pane 的下载、证书与外部页面权限策略。
- remote machines 的传输方式（直连、隧道或复用 relay）。
- 移动端与 core 的配对协议、鉴权与端到端加密。
- host tools 的资源所有权：哪些工具由 core 执行，哪些必须回到 desktop。
- core 的托盘控制面、开机自启与崩溃自动重启；M1 不做，后续另写 ADR。

未定项先写 ADR，定了再更新这里。
