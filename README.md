# odela

围绕 [MyGo](https://mygo.run/zh/docs) 构建的跨端产品。桌面端是纯原生 MyGo 应用：Go 写界面，不使用网页窗口或前端构建；唯一 WebView 是 browser pane。

## 应用

| 目录 | 是什么 | 技术栈 | 状态 |
| --- | --- | --- | --- |
| `apps/desktop` | 桌面客户端 | MyGo（Go 1.27+，原生 UI；browser pane 用 `ui.WebView`） | M1 已实现 |
| `apps/mobile` | 手机端 | MyGo mobile（Go + Swift/Kotlin 插件） | 未开始 |
| `apps/relay` | 手机端跨网络中继 | Go | 未开始 |
| `apps/core` | 网关、会话宿主与 harness 适配 | Go | M1 已实现 |

## 文档

- 文档地图：`docs/README.md`
- 产品范围与核心需求：`docs/scope.md`
- 里程碑与发布：`docs/roadmap.md`
- M1 范围与执行：`docs/milestones/m1.md`
- 架构与边界：`docs/tech-design.md`
- 本地开发：`DEVELOPMENT.md`
- 参与贡献：`CONTRIBUTING.md`
- 网站：独立仓库 https://github.com/suj1e/odela-website
- 下载与发布产物：https://github.com/suj1e/odela-releases

## 状态

M1 本地桌面核心已实现，0.1.0 安装包与网站内容已准备；发布状态见 `docs/status.md`、`docs/roadmap.md`。

## 许可

Apache-2.0，见 `LICENSE`。
