# desktop

## 职责边界

- MyGo 桌面应用，运行在 macOS 12+、Windows 10/11、Linux（x64/arm64）。
- 窗口可用系统 webview 加载网页，也可用 MyGo 原生 UI；同一应用可混合。
- 负责桌面交互与本地能力：窗口、菜单、托盘、文件、通知。
- core 持有 session 与 harness 进程；desktop 走本地 IPC，不经过 relay。
- relay 只服务 mobile。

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
