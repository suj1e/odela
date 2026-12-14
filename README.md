# odela

**把 agent 放回你的桌面。**

odela 是一个本地 agent 工作台：把 agent 会话、代码、浏览器和终端放进同一个窗口。你的项目留在自己的机器上；模型请求只发送给你选择的 provider。

[下载 odela](https://odela.beer/download) · [公开版本与更新](https://github.com/suj1e/odela-releases)

支持 macOS、Windows 和 Linux。macOS 包为 ad-hoc 签名、未公证；Windows / Linux 包未签名，首次打开可能触发系统安全提示。

## 不只是聊天窗口

大多数 agent 工具把你困在一个输入框里。odela 把 agent 放回工作现场：

- **会话有归处**：继续、分支、恢复，按项目整理，不会淹没在临时窗口里
- **文件就在旁边**：浏览、编辑、查看 diff，不用在编辑器和终端之间来回切换
- **浏览器是真实浏览器**：登录、导航、表单、截图，和 agent 共用同一个工作上下文
- **终端不是截图**：真正的 PTY、多标签、可交互，agent 和你看到的是同一个 shell
- **交互属于 agent**：odela 不替你决定 Pi 的扩展策略，只把 Pi extension 的请求清晰地交到你手上
- **完成与审批会找到你**：窗口在后台时发系统通知，点击直接回到对应会话

## 本地优先，不是云端工作区

odela 没有把你的项目搬到服务器：

- 会话与文件留在本机
- 密钥和登录状态由 harness 管理，不进入 renderer
- 浏览器页面按 untrusted 处理，使用独立会话分区
- odela 不需要账号；模型账号由你选择的 provider 管理

你仍然可以使用云端模型——请求只会发送给你选择的 provider。差别在于，工作区始终是你的。

## 从 Pi 开始

odela 不实现 agent。core 通过 harness adapter 接入，Pi 是第一个接入的 harness，也是当前随版本发布的唯一一个：

- 启动时检测本机 Pi 安装
- 在设置里查看真实路径与版本
- 一键运行官方安装方式
- 新会话直接使用 Pi；暂不提供 harness 切换

odela 是薄壳：harness 拥有自己的模型、工具和策略；odela 负责把它们放进一个真正可用的桌面。新增 harness 只加 adapter，客户端不重写。

## 一个窗口，完成整个任务

```text
会话  ──  文件  ──  浏览器  ──  终端
        \         |         /
            同一个项目
```

- 三栏工作区，聊天与工具共享同一个项目目录
- 全屏首次引导：检测 Pi，打开 odela
- 浅色 / 深色主题、可配置字体、代码连字
- 研究步骤默认内联；需要时再收进 Researched 分组
- 系统通知与更新入口都在设置里，随时可控

## 开始

1. 从 [odela.beer/download](https://odela.beer/download) 下载对应平台安装包
2. 首次启动检测 Pi；没有安装时可以直接走官方安装
3. 打开项目，开始你的第一个会话

## 给开发者

odela 是开源项目，采用 Apache-2.0 许可。

- 架构与边界：[`docs/tech-design.md`](docs/tech-design.md)
- 本地开发：[`DEVELOPMENT.md`](DEVELOPMENT.md)
- 贡献与评审：[`CONTRIBUTING.md`](CONTRIBUTING.md)、[`REVIEW.md`](REVIEW.md)
- 文档地图：[`docs/README.md`](docs/README.md)
- 各应用说明：[`apps/README.md`](apps/README.md)

```bash
just install
just dev
just check
```

## 许可

Apache-2.0，见 [`LICENSE`](LICENSE)。
