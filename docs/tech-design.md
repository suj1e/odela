# 架构

## 约束

- 桌面端是 Electron 应用：Electron 45 + electron-vite 6 + React 19.3 + TypeScript；Tailwind CSS 4；shadcn/ui（radix-vega，Radix）；CSS / WAAPI 过渡 + PixiJS 效果层；pnpm 11。
- 本机构建工具链用 Node 22.12+；Electron 45 自带 Node 24，只作运行时，不要求用 Node 24 跑工具。
- browser pane 是唯一远程内容面：Electron `WebContentsView`，独立会话分区，按 untrusted 处理，不加载 preload、不暴露 Node。
- 终端 pane 当前由 main 的 `TerminalHost` + `node-pty` 持有；utility process 隔离待做，不把 PTY 放进 renderer。
- `core` 与 `cli` 是 Go；core 是 headless daemon，cli 只连 desktop 的本地控制 socket。
- `mobile` 是 React Native + Expo + TypeScript；UI 用 gluestack-ui v5 + UniWind，聊天用 gluestack ChatAI；经 relay 访问 core 的 remote gateway，不直接连 harness。
- 跨端协议只存在于 `contracts/`；TS 类型生成到 `apps/desktop/src/shared/protocol`，Go 类型生成到 `apps/core/internal/protocol`、`apps/cli/internal/protocol`。
- 不保留旧桌面运行时，也不做双运行时或迁移 shim；mobile 旧 Unistyles UI 不保留。

## 组成

| 层 | 位置 | 说明 |
| --- | --- | --- |
| desktop main | `apps/desktop/src/main` | 窗口、core 客户端、控制 socket、browser 宿主、文件、更新 |
| desktop preload | `apps/desktop/src/preload` | 只通过 `contextBridge` 暴露窄 IPC 面 |
| desktop renderer | `apps/desktop/src/renderer` | React UI；不碰 Node 与 Electron API |
| control | Electron main 本地 socket | `odela` CLI 的语义命令，见 ADR-0005 |
| cli | `apps/cli` | Go；`--skills` 与 pane / browser / files 命令 |
| mobile | `apps/mobile` | M2；配对与远程访问；gluestack v5 + UniWind + ChatAI |
| relay | `apps/relay` | 手机端跨网络中继；只转发 workspace 流量 |
| core | `apps/core` | 网关、会话宿主、harness 适配；headless daemon，见 ADR-0006 |
| harness | core 子进程 | OMP / Pi，由 adapter 接入 |
| contracts | `contracts/` | 协议、事件、错误码的单一事实源 |

## 数据流

```txt
odela CLI ── local control socket ──> Electron main
renderer  ── IPC / contextBridge ────> Electron main
Electron main ── local IPC + token ─────┐
                                        ├─> core ── stdio RPC ──> harness 进程
mobile  ── relay 隧道 ──────────────────┘
```

- core 是唯一持有 session 和 harness 进程的进程；桌面窗口关闭不影响运行。
- Electron main 走本机 IPC + 0600 token，不经过 relay；relay 只服务 mobile。socket 与 token 见 ADR-0006。
- renderer 不直接连 core；所有 workspace 事件经 main 转发，令牌留在 main。
- browser pane 的页面内容不与应用共享会话或权限；DOM 无法覆盖原生视图，全局弹层必须先隐藏或挂起它。
- relay 只做隧道与连接管理，不解析 OMP / Pi 帧，也不持有 session 状态。
- harness 协议差异由 core 的 adapter 消化；上层只认 workspace 模型，见 `docs/subsystems/core.md`。
- 跨端消息格式由 `contracts/` 定义，应用代码不得私自定义线上字段。

## 取舍

- **单仓库**：五端共享契约与版本，避免协议漂移；代价是 CI 要按路径裁剪。
- **TS 桌面 + Go 服务**：UI 用成熟的 React 生态与 shadcn/Radix 组件，session 与 harness 留在 Go；两套语言，靠 `contracts/` 生成的类型对齐。
- **Electron**：一套代码覆盖 macOS / Windows / Linux，原生窗口与 Chromium 都由运行时提供；代价是包体和内存高于原生 UI。
- **browser 用原生视图**：`WebContentsView` 才能承载真实浏览器（隔离、导航、下载、截图）；代价是它位于 DOM 之上，不能被子树覆盖。
- **shadcn/ui + Radix + AI Elements**：组件源码进仓库，行为与可访问性由 Radix/shadcn 负责；AI 界面用 AI Elements patterns，不手搓 primitive，也不引一整套封闭组件库。组件冻结与 hash 规则见 `docs/design/component-policy.md`。
- **mobile gluestack + UniWind**：跨平台组件与 Tailwind 4 语义 token 统一，聊天用 ChatAI；代价是放弃 Unistyles 和平台原生控件，ChatAI 内置 Markdown 成为聊天渲染入口。
- **shell + 内置 panes**：shell 管布局/命令/状态；chat、browser、files、terminal 是内置 pane。
- **CLI 控制面**：agent 通过 `odela --skills` 发现能力，再用语义命令控制 pane；不靠坐标点击，也不给 CLI 开 shell。
- **多 harness adapter**：OMP / Pi 各一个驱动，向上归一成 workspace 模型；代价是每个 harness 一套协议测试，收益是新增 harness 不动客户端。
- **native session 为事实源**：直接复用 harness 的 resume / fork；core 的 transcript 只是可重建缓存。
- **core 独立 daemon**：desktop 拉起或 attach，窗口关闭不影响 session；代价是进程与 token 生命周期由 core/desktop 自己管，见 ADR-0006。

## 未定

- browser pane 的下载、证书、权限请求与外部页面权限策略。
- remote machines 的传输方式（直连、隧道或复用 relay）。
- 移动端常驻 core/relay、设备级 token、端到端加密、审批仲裁与推送；见 `milestones/m2.md`。
- host tools 的资源所有权：desktop 执行，core 转发；见 ADR-0009。
- 代码签名、公证与更严格的更新策略；托盘控制面、开机自启与崩溃自动重启。

未定项先写 ADR，定了再更新这里。
