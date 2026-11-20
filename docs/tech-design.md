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
| relay | `apps/relay` | 连接中继 |
| core | `apps/core` | 网关：会话、路由、鉴权 |
| contracts | `contracts/` | 协议、事件、错误码的单一事实源 |

## 数据流

连接拓扑未定，等首个连通性 ADR 确认。当前只确定两条：

- desktop 与 mobile 不直接互相依赖，跨端通信经 `core` / `relay`。
- 消息格式由 `contracts/` 定义，应用代码不得私自定义线上字段。

## 取舍

- **单仓库**：四端共享契约与版本，避免协议漂移；代价是 CI 要按路径裁剪。
- **Go 为中心**：桌面与手机共用业务逻辑；UI 层各自原生。
- **不使用 cgo**：交叉编译简单，符合 MyGo 的构建方式。
- **MyGo 当依赖**：不 fork，升级节奏跟随上游；受其插件生态约束。

## 未定

- relay 与 core 的职责切分、连接拓扑。
- 桌面端窗口形态（webview / 原生 UI / 混合）与首个切片。
- 移动端与桌面的配对协议、鉴权方式。

未定项先写 ADR，定了再更新这里。
