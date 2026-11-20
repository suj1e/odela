# desktop

## 职责边界

- MyGo 桌面应用，运行在 macOS 12+、Windows 10/11、Linux（x64/arm64）。
- 窗口可用系统 webview 加载网页，也可用 MyGo 原生 UI；同一应用可混合。
- 负责桌面交互与本地能力：窗口、菜单、托盘、文件、通知。
- core 持有 session 与 harness 进程；desktop 走本地 IPC，不经过 relay。
- relay 只服务 mobile。

## UI 形态

MyGo 支持三种形态，同一应用可混用：

| 形态 | 写法 | 代价 |
| --- | --- | --- |
| 网页窗口 | HTML/CSS/JS，系统 webview | Windows 需 WebView2，Linux 需 WebKitGTK |
| 原生 UI | Go + `ui` 包，GPU 绘制 | 无 webview 依赖；组件与布局用 Go 写 |
| 混合 | 原生 UI 中嵌 `ui.WebView` | 两套能力都要维护 |

原生 UI 的现成控件覆盖了 desktop 原型的主要表面：侧边栏、分栏、列表/树、代码编辑器、diff、Markdown（含流式回复）、视频、图表、对话框；终端用 `plugins/terminal`（Ghostty 的 libghostty-vt），浏览器 pane 用 `ui.WebView`。

建议：chat / sidebar / dock 用原生 UI；browser pane 用 `ui.WebView`；终端用 terminal 插件；files/diff 用 editor/diff 控件；screen 用 image/video 或原生模块。原型 HTML 作为视觉参考，不直接进产品。首个切片验证后再定稿。

性能边界（官方基准，Apple M5）：1,000 个静态标签约 397 µs/帧；3,000 行 `List` 中一行变化约 0.2 ms；50 KB Markdown 约 1.3 ms/帧；流式 Markdown 每帧 16 字节约 0.8 ms。长列表必须用 `List`/`Table`，不要用会构建每一行的 `Scroll`。

## MyGo 能力与约束

| 能力 | API | 用途 |
| --- | --- | --- |
| 文件/消息对话框 | `mygo.Dialog` | Add space 选目录、确认破坏性操作 |
| 通知 | `mygo.Notification` | turn 完成、等待回答、后台失败 |
| 机密 | `mygo.Secrets` | 令牌放系统凭据存储，不落配置文件 |
| 网络状态 | `mygo.Network` | 判断在线与计费网络，决定是否同步/下载 |
| 电源 | `mygo.Power` | `KeepRunning` 阻止 macOS App Nap；托盘也算可见窗口 |
| 文件监视 | `mygo.WatchFiles` | 工作区变化、文件 pane |
| 全局快捷键 | `mygo.GlobalShortcut` | 唤出窗口或启动器 |
| 主题/辅助功能 | `mygo.Theme.Preferences` | 强调色、减少动效、对比度、文本缩放 |

原生模块（`//mygo:native`，Swift / Kotlin / Rust / Zig）是实验性 API，适合系统框架、Rust crate、屏幕采集这类 Go 不直接覆盖的能力；首个版本不依赖它，需要时再引入。

约束：

- 所有公开 API 可从任意 goroutine 调用；事件监听器在主线程同步运行，回调要尽快返回。
- 绑定方法每次调用在独立 goroutine 运行，可以阻塞；页面导航离开会取消 context。
- 受信任页面能调用全部绑定方法；第三方或用户 HTML 必须用 `Untrusted` 页面，否则等于交出应用权限。
- WebView2 的自定义协议不适合 SSE/长轮询，流式数据走绑定通道或事件。
- Linux 的 WebKitGTK 不能从自定义协议播放音视频，媒体改走环回 HTTP。
- 手机端需要 cgo 与 Xcode / NDK；Android 的自定义协议落在 `https://<scheme>.localhost`。

## 状态与数据

- 业务状态与持久化方案未定，定了写这里。
- 本地数据库候选：MyGo SQLite 插件（不使用 cgo）。
- 与服务端的协议只来自 `contracts/`。

## 会怎么坏

- 网页窗口缺少 WebView2（Windows）或 WebKitGTK（Linux）时打不开；启动前用 `mygo.WebViewAvailable()` 判断并回退原生 UI。
- 只用原生 UI 时不依赖 webview，但 Linux 仍需要 GTK 3。
- macOS 签名与安装包必须在 Mac 上完成。
- 窗口关闭后进程退出，长任务不能在桌面进程里假设自己一直活着。

## 怎么验证

- `mygo doctor` 检查开发环境。
- 启动冒烟：应用能开窗、响应事件、正常退出。
- 具体命令在第一个可运行版本落地时补进 `justfile`（`just dev` / `just test`）。
