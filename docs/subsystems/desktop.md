# desktop

## 职责边界

- MyGo 桌面应用，运行在 macOS 12+、Windows 10/11、Linux（x64/arm64）。
- 主界面是**纯原生 UI**：Go + `ui` 包，不使用网页窗口、HTML/CSS/JS 前端或 Bun 构建。
- 唯一 WebView 是 browser pane：`ui.WebView`，默认 untrusted，不绑定 Go 服务。
- 负责桌面交互与本地能力：窗口、菜单、托盘、文件、通知。
- core 持有 session 与 harness 进程；desktop 走本地 IPC，不直接连 harness。
- 启动时探测并拉起 core，窗口关闭不结束 core；core IPC 见 [ADR-0006](../decisions/0006-core-host-and-ipc.md)。
- relay 只服务 mobile（M2）。

## UI 形态

- shell、chat、sidebar、右栏、settings、onboarding 全部用原生 UI。
- 右栏是四向 docking 的单面板 tabs：`Files`、`Browser`、`Terminal`、`Subagents` 以实例标题显示；`+` 添加，关闭只隐藏 pane，支持最大化、左右上下移动、宽度拖拽和 Files/Terminal/Subagents 弹窗。标准见 [design/ui-ux-standard.md](../design/ui-ux-standard.md)。
- 布局与视觉以当前原生实现和该标准为准。
- sidebar 管理 spaces：每个 space 绑定 folder、harness 与 session；Add space 用原生目录选择；切换 space 同步 chat session 与 files/terminal root；inline rename 持久化。
- browser pane 用 `Window.NewWebView` 创建，`ui.WebView` 显示；每个标签页一个 WebView，只显示当前页；历史、下载记录存本地 SQLite。按标准浏览器做：多标签、地址栏、前进/后退/刷新、历史、下载、查找、缩放、真实页面交互。页面加载外部 URL 时按 `PageOptions.Untrusted` 处理，不给绑定方法、不继承应用权限。
- files pane 可编辑保存，使用 `ui/editor` 与 diff 控件；不只是预览。
- 不做整窗网页、不做原生 + 网页混合 shell；原型 HTML 只作视觉参考。
- 原生 UI 的现成控件覆盖 desktop 原型：侧边栏、分栏、列表/树、代码编辑器、diff、Markdown（含流式回复）、视频、图表、对话框；终端用 `plugins/terminal`（Ghostty 的 libghostty-vt）。
- browser pane 是唯一需要 WebView2（Windows）或 WebKitGTK（Linux）的地方；缺失时隐藏或禁用该 pane，不退回网页 shell。

性能边界（官方基准，Apple M5）：1,000 个静态标签约 397 µs/帧；3,000 行 `List` 中一行变化约 0.2 ms；50 KB Markdown 约 1.3 ms/帧；流式 Markdown 每帧 16 字节约 0.8 ms。长列表必须用 `List`/`Table`，不要用会构建每一行的 `Scroll`。

- chat 提供 minimap、消息 hover 操作、composer 高度拖拽、审批/停止。
- composer 上方的 running line 只在 turn 内存在：剑标 + 本轮计时 + 当前动作。思考/回复阶段显示 `Working`；OMP 发来 `Tool.intent` 时整行就是那句 intent（“Reading release check main flow”），没有 intent 时回退为工具动词（读取/编辑/运行/搜索/等待确认/停止）。不再拼接用户这一轮的主题。剑标和动作上有一道同相位的流光掠过；系统「减少动态效果」时静止，等待确认/正在停止也不流动。点击跳到正在运行的工具卡。它不进 transcript、不跨轮保留，排队消息仍留在 queue strip。
- composer 是单一圆角 surface：输入区与 toolbar 共享同一背景和边框，没有独立 footer；toolbar 左侧是权限、附件、项目文件夹、Git 分支，右侧是 model、reasoning、send/stop。输入框和聊天头部都不挂 Tree / Goal / Compact / Recap / BTW / Todo 常驻菜单。
- composer 外层边框按 `Appearance.WorkingEffect` 显示 Neon Border / Paper Plane Orbit / None；默认 Paper Plane，Settings → 外观 → Agent Working Effects 切换后立即保存并应用，系统 Reduce Motion 或设置里的“减少动效”会冻结动画。
- composer 的 model 和 reasoning 分别提供入口，通过 `model.picker` 读取 harness 的模型目录，再用 `model.set` / `thinking.set` 发到 core；不支持模型目录的 harness 回退为手动输入 model id。
- composer 的权限控件在 toolbar 中无边框；点开是带说明的 popover，当前项有选中点，切换提示会重启会话。Pi 只显示其真正支持的逐次询问、读写自动、完全访问，不显示未实现的 cached 审批。
- OMP 的 `ask` HTML 表单在 chat 内用原生控件渲染：文本、文本域、下拉、单选、复选、隐藏字段；提交以 `ui.response` 的 `data` 回传 core。
- composer 的 `/` 菜单使用 harness 原生命令目录，支持过滤、↑↓ 选择和 Tab/Enter 补全；工具卡片按类别显示终端、文件/diff、搜索、todo、任务、memory 和媒体；edit 卡可打开完整 diff 并保存 hunk 结果，todo 卡可打开全局待办 popover。
- composer 支持拖拽、纸夹附件和粘贴（Ctrl/Cmd+V）：剪贴板图片与复制的图片文件显示为带 `#1`、`#2` 标号的缩略图，并在输入框插入对应的 `#1` 引用；发送时引用随 prompt、图片以 `images` 发给 harness。纯文本剪贴板仍由编辑器按原样粘贴，非图片附件插入本地路径。发送成功后附件和引用清空。
- 命令面板用 `Cmd/Ctrl+Shift+P` 打开，搜索动作和 spaces；动作表在 `apps/desktop/internal/actions/`，菜单、palette 和快捷键共用。
- sidebar footer 汇总 waiting/error/working/done；`Cmd/Ctrl+J` 跳到需要你的 session，`Cmd/Ctrl+Shift+]` / `[` 切换 session。
- Settings 跨页搜索；快捷键页支持录制和清除，绑定写入 settings。
- files pane 的树按扩展名显示文件类型图标，图标是装饰，行文本仍提供可访问名称。
- 文件卡可把路径送到 files pane；媒体卡把 http(s) 地址送进 browser pane，工具结果图片直接内联显示。

## CLI 控制面

- `odela --skills [--json]` 输出能力清单：参数、权限、app 是否在运行；不需要 app 运行。
- M1 命令：`status`、`pane`、`browser`、`files`；browser 支持 tabs/history、open/navigate/reload/back/forward/find/zoom/click/fill/type/press/snapshot/screenshot/eval/content；详见 ADR-0005。
- CLI 连 desktop 的用户级本地 socket；0600 token；不开 TCP。
- browser pane 内容按 untrusted 处理；`browser open` 只允许 http/https；不绑定 Go 服务。
- CLI 不提供 shell 执行、坐标点击或秘密读取。
- 安装器把 CLI 放进 PATH；core 启动 harness 时注入该 PATH，OMP / Pi 可直接 `odela ...`。
- 同一套 handler 以后可注册成 host tools，CLI 与 host tools 不写两遍。

## Shell 与内置 panes

- desktop UI = shell + 内置 panes。shell 负责窗口、sidebar + chat + 右栏 tabs/下方面板的布局、焦点、命令总线、状态存储、pane 生命周期、持久化和错误隔离。
- 内置 pane：chat、browser、files、terminal；另有 subagents 一个按需打开的 tab。右栏不自动抢占：subagents 有内容时只作为可打开的 tab，用户主动打开后保留；有 agent 列表与 transcript 时才展开。历史或恢复后的子会话按 native `sessionFile` 读取，缺少 transcript 时显示捕获的 task output，读取失败显示原因并可重试。
- pane 之间不互相 import，不直接改别的 pane 状态；通过 shell 的命令总线和 capability 交互。
- 主题、布局、快捷键、pane 顺序/可见性是普通应用设置；M1 设置页含常规、外观、提醒、本机、更新（MyGo native updater，支持检查与安装签名更新）。
- 代码落点：`apps/desktop/internal/shell/`、`apps/desktop/internal/panes/{chat,browser,files,terminal}/`。
- CLI `--skills` 只列内置命令。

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
- browser pane 不绑定应用服务；受信任页面只用于应用自己的内容，第三方页面一律 untrusted。
- 原生 UI 在 Linux 需要 GTK 3；browser pane 另需 WebKitGTK 4.1。
- 手机端需要 cgo 与 Xcode / NDK。

## 状态与数据

- 本地数据库用 MyGo SQLite 插件（不使用 cgo），schema 带版本号。
- 界面默认中文；i18n 目录随 UI 字符串一起落地。
- session 索引与 transcript 缓存可重建；native session 文件是事实源。
- 与服务端的协议只来自 `contracts/`。

## 会怎么坏

- 原生 UI 在 Linux 缺少 GTK 3 时无法启动；browser pane 缺少 WebKitGTK 时只影响该 pane。
- Windows 缺少 WebView2 时 browser pane 不可用；原生 UI 不受影响。
- macOS 安装包与签名必须在 Mac 上完成；M1 只发未签名包。
- 窗口关闭后 desktop 进程退出；session 由 core 继续持有。

## 怎么验证

- `mygo doctor` 检查开发环境。
- 原生 UI 用 `ui.Tester` 跑视图测试；启动冒烟覆盖开窗、交互、退出。
- core 冒烟：desktop 拉起 core、关窗重开 attach、core 重启后恢复 session。
- browser pane 冒烟：打开外部页面、导航、点击/填表、截图、关闭，不影响主 UI。
- files pane 冒烟：打开文件、编辑、保存、看 diff；保存失败有可读错误。
- 具体命令在第一个可运行版本落地时补进 `justfile`（`just dev` / `just test`）。
