# 0002 MyGo 能力验证（M1 桌面端）

## 问题

M1 的 desktop 依赖 MyGo 的原生 UI、WebView、编辑器、终端、SQLite 与系统能力。
本 spike 只回答：这些能力在 **MyGo v0.10.0** 上是否存在、确切 API 是什么、能否构建并运行，
以及哪些边界会直接影响 M1 的 pane 实现。

实验代码全部在 `/tmp/odela-mygo-spike` 与 `/tmp/odela-mygo-native-proj`，不进本仓库。

## 版本

| 项 | 值 |
| --- | --- |
| Go | `go1.27.3 darwin/arm64`（`GOTOOLCHAIN=go1.27.3`） |
| MyGo module | `github.com/egoist/mygo v0.10.0` |
| MyGo CLI | `mygo 0.10.0`（`go run github.com/egoist/mygo/cmd/mygo@latest`） |
| 平台 | macOS 27.2，Xcode 27.2 |

**关键结论：MyGo v0.10.0 要求 Go >= 1.27.3，`GOTOOLCHAIN=go1.27.0` 不能构建。**

```text
$ GOTOOLCHAIN=go1.27.0 go run github.com/egoist/mygo/cmd/mygo@latest version
go: github.com/egoist/mygo/cmd/mygo@latest: github.com/egoist/mygo@v0.10.0
    requires go >= 1.27.3 (running go 1.27.0; GOTOOLCHAIN=go1.27.0)
```

`apps/desktop/go.mod` 必须写 `go 1.27.3`（或更高），CI 与本机都用 `GOTOOLCHAIN=go1.27.3`。
不要把工具链钉在 1.27.0。

## 证据总表

| 能力 | 确切 import / API | 证据 | 缺口 / 风险 |
| --- | --- | --- | --- |
| 原生窗口 | `mygo.App.WhenReady`、`mygo.NewWindow(mygo.WindowOptions{Content: ui.View(fn)})`、`mygo.App.Run`；`github.com/egoist/mygo`、`.../ui` | `go build ./counter` 成功（14.8 MB）；二进制启动后进程存活 4 s；`mygo init -template native` 脚手架 `go test ./...` 通过 | 只在 macOS 实跑；Linux 需 GTK 3，Windows 未在本机验证 |
| `ui.Tester` | `ui.NewTester(view func(c *ui.Context), width, height int) *Tester`；`Click`、`ClickAt`、`Key`、`Type`、`Find`、`Texts`、`HasText`、`Image`、`Frame`、`Advance`、`AccessByRole` | `go test ./counter` 中点击 `Increment` 后计数为 1、`HasText("1")` 为真、`Image()` 非空，测试通过 | 不驱动真实 WebView 页面；`Tester.WebViewAt` 只返回 `NativeWebView`，WebView 行为要靠运行时冒烟 |
| 生产构建 | `mygo.json` + `go tool mygo build -skip-dmg -platform darwin/arm64` | 输出 `build/darwin-arm64/*.app`（9.8 MB，6.4 s 编译，自动 ad hoc 签名）；`go tool mygo vet` 退出 0 | 默认还会生成 `.dmg` 并签名；M1 “未签名安装包”需确认 `-sign -` / 分发策略 |
| WebView 创建 | `(*mygo.Window).NewWebView(mygo.WebViewOptions) (*mygo.WebView, error)`；`ui.WebView(c, v)`（参数类型 `ui.NativeWebView`） | 运行时创建成功；`ui.WebView` 能显示并渲染 | 窗口必须是 `WindowOptions.Content`；否则返回 `mygo: web views go in windows showing native UI (WindowOptions.Content)`。每个标签页一个 WebView |
| Untrusted 页面 | `mygo.PageOptions{Untrusted: true}` | 运行时加载成功；页面内调用绑定方法被拒绝：`mygo: javascript error: this page is untrusted (PageOptions.Untrusted) and may not call Go methods` | `window.mygo` 对象仍存在；限制的是调用/事件/权限/跨源导航/下载。browser pane 必须自己装 `OnWillNavigate`、`OnWillDownload`、`SetWindowOpenHandler` |
| 导航 | `Page.LoadURL(string) error`、`LoadHTML(html, baseURL string)`、`Reload()`、`ReloadIgnoringCache()`、`GoBack()`、`GoForward()`、`CanGoBack()/CanGoForward() bool`；事件 `OnDidNavigate(func(string)) func()`、`OnWillNavigate(func(*mygo.NavigateEvent)) func()`、`OnDOMReady`、`OnDidFinishLoad` | 运行时 `LoadHTML` 提交 `about:blank`；`Reload` 再次触发 `OnDOMReady`；`CanGoBack=false` | `LoadHTML + Reload` 不产生历史项；真实 `http(s)` 导航、跨源策略、失败页未在本次验证 |
| 下载 | `Page.OnWillDownload(func(*mygo.DownloadEvent)) func()`（设置 `e.Path`）、`Page.OnDownloadDone(func(*mygo.Download)) func()` | 运行时点击 `download` 链接，文件落到指定 `/tmp/.../download.bin`（10 B），`Download.Err=nil` | 默认存 `PathDownloads`；Untrusted 页无 listener 时直接取消。文件名清洗、覆盖、进度未验证 |
| 页内查找 | `Page.FindInPage(text string, opts mygo.FindOptions) (mygo.FindResult, error)`、`Page.StopFindInPage()`；`FindOptions{MatchCase, Backward, FindNext}` | 运行时 `find matches=1 active=1 err=<nil>` | 由 JS 注入实现：跨标签文本（`my<b>go</b>`）找不到；只作用于当前 page |
| 缩放 | `Page.SetZoomFactor(float64)`、`Page.ZoomFactor() float64`；`PageOptions.ZoomFactor` | 运行时设为 1.25，读回 1.25 | 每个 tab 自己保存缩放；快捷键与持久化由 pane 做 |
| 截图 | `(*mygo.WebView).CapturePage() ([]byte, error)`、`(*mygo.Window).CapturePage() ([]byte, error)` | 运行时得到 30,324 B PNG（1000×736），文件头 `89 50 4E 47` | **`(*mygo.Page).CapturePage` 不存在**，编译错误 `p.CapturePage undefined`；浏览器 pane 截图用 `WebView.CapturePage` |
| Eval | `Page.Eval(code string) (any, error)`、`Page.EvalContext(ctx, code)` | 运行时 `document.body.innerText` 返回页面文本；Untrusted 页也允许宿主 Eval | 返回值为 JSON 解码；页面脚本不能反向调用 Go |
| 编辑器 | `github.com/egoist/mygo/ui/editor`：`editor.NewBuffer(string)`、`Buffer.SetLanguage`、`editor.LanguageFor(name)`、`editor.State{Buffer, WrapGuides}`、`editor.View(c, st)` | `ui.Tester` 中渲染编辑器并成功 `Buffer.Edit` | 无；大文件虚拟化由控件负责 |
| Diff 控件 | `editor.DiffState{Old, New, Editable, Layout}`、`editor.DiffView(c, d)`、`editor.DiffSplit` / `editor.DiffUnified`、`DiffState.Hunks()`、`Stats()` | 同一次 Tester 测试中渲染 diff，编辑后 `len(d.Hunks()) > 0` | >10,000 行或 >1 MB 的 diff 异步计算；本次未压测 |
| 终端 | `github.com/egoist/mygo/plugins/terminal`：`terminal.New(terminal.Options) (*Terminal, error)`、`terminal.View(c, t)`、`Terminal.Send/Feed`、`Text()`、`Snapshot()`、`Size()`、`Resize`、`Close()`、`ExitCode()` | 运行时 `/bin/sh -c ...` 输出被读到：`text="hello-from-terminal"`，`Snapshot()=104 B` | `libghostty-vt` 是运行时加载的原生库：`mygo build/dev` 会打包，`go run/go test` 首次会下载；Linux/Windows 未验证 |
| SQLite | `github.com/egoist/mygo/plugins/sqlite`：`sqlite.Open(ctx, path, sqlite.OpenOptions) (*sqlite.DB, error)`、`DB.Execute/Query/Transaction/Close`；页面插件 `sqlite.Plugin` / `sqlite.New` | 运行时 `:memory:` 建表/插入/查询成功：`columns=[id v] values=[[1 hello]]`；`mygo.Use(sqlite.Plugin)` 编译通过 | Go/原生 UI 直接用 `Open`，不需要 `mygo.Use`；父目录必须存在；原生 SQLite 模块；Linux/Windows 未验证 |
| `mygo.Secrets` | `mygo.Secrets`（`mygo.SecretsModule`）：`Set(key string, value []byte) error`、`Get(key) ([]byte, error)`、`Delete(key) error`、`Service(string) SecretsModule`；`mygo.ErrSecretNotFound`；`mygo.MaxSecretSize = 2560` | Run 之前完成 dummy 值 roundtrip：`secrets: OK roundtrip len=5` | 单个 secret ≤ 2560 B；Linux 需要 Secret Service；macOS 可能弹 Keychain；开发/安装版服务名依赖 identifier，需在 `mygo.json` 固定 |
| `mygo.WatchFiles` | `mygo.WatchFiles(ctx context.Context, path string, opts mygo.FileWatchOptions) (*mygo.FileWatcher, error)`；`FileWatcher.Next(ctx)`、`Close`、`Done`、`Err`；`FileEvent{Op, Path, OldPath, IsDir}` | 运行时创建文件得到 `{create a.txt ...}` | **必须在 `App.WhenReady` 之后调用**；Run 前调用 panic。默认上限 macOS 65536 / 其他 8192，超出 `ErrWatchLimit` |
| `mygo.Network` | `mygo.Network.Status() mygo.NetworkStatus{Online, Metered}`、`mygo.Network.OnChanged(func(mygo.NetworkStatus)) func()` | 运行时 `online=true metered=false`，监听注册成功 | `Online` 只表示有默认路由，不代表服务器可达；需 App ready；回调在主线程同步执行 |
| `mygo.Power` | `mygo.Power.KeepRunning(reason) (release func())`、`KeepAwake(reason, display) (release func())`、`IsOnBattery()`、`IdleTime()`、`OnSuspend/OnResume/OnLockScreen/OnUnlockScreen` | 运行时 `onBattery=false`、`idle=3m37s`，`KeepRunning`/`KeepAwake` 均返回非 nil release | `KeepRunning` 只对 macOS App Nap 有效，其他平台是 no-op；部分 Linux `IdleTime` 恒为 0 |

## WebView 运行时细节

探针：`/tmp/odela-mygo-spike/webview/main.go`，窗口内容为 `ui.View`，其中 `ui.WebView(c, view).Grow(1)`，
WebView 以 `mygo.WebViewOptions{Page: mygo.PageOptions{Untrusted: true}}` 创建。

```text
webview: navigate committed url="about:blank"
webview: eval value=hello mygo
needle text here
webview: find matches=1 active=1 err=<nil>
webview: zoom=1.25
webview: screenshot bytes=30324 err=<nil>
webview: download url="data:text/plain,downloaded" path="/tmp/odela-mygo-spike/download.bin" err=<nil>
webview: reload event="domready"
webview: canGoBack=false canGoForward=false
webview: untrusted bound call=<nil> err=mygo: javascript error: this page is untrusted (PageOptions.Untrusted) and may not call Go methods
```

结论：

- 单个 WebView 的 `NewWebView` + `ui.WebView` 创建、显示、`Destroy` 验证成立；
  “每个标签页一个 WebView、只显示当前页”是官方文档给出的模式，本次未同时创建多个 WebView。
- Untrusted 页面确实不能调用 Go；但 bridge 对象存在，所以 browser pane 不能把安全边界寄托在“对象不存在”上。
- 标准浏览器所需的跨源导航必须由 pane 的 `OnWillNavigate` 明确放行 http/https；
  否则 Untrusted 的默认策略只允许同源。注意 `OnWillNavigate` **不覆盖 `LoadURL`**：
  地址栏输入必须先自行校验只允许 http/https，再调用 `Page.LoadURL`。
- `window.open` / `target="_blank"` 需要 `Page.SetWindowOpenHandler`，默认会把 http(s) 交给系统浏览器；
  browser pane 应返回新 WebView 的 `WindowOptions` 或自己开标签页。
- 下载必须由 pane 装 `OnWillDownload` 并决定路径，否则 Untrusted 页不会下载。
- `FindInPage` 是 JS 注入，不是原生 find session；对虚拟滚动/多 frame 的支持需在 browser pane 验收时补测。

## 系统能力运行时细节

探针：`/tmp/odela-mygo-spike/runtime/main.go`。

```text
sqlite: OK columns=[id v] values=[[1 hello]] changes=1 lastID=1
secrets: OK roundtrip len=5
watch: OK events=[{create a.txt  false}]
terminal: OK text="hello-from-terminal" snapshot=104 bytes
network: OK online=true metered=false
power: OK onBattery=false idle=3m37.447646791s
power: KeepRunning acquired=true
power: KeepAwake acquired=true
```

注意：

- `Secrets` 在 `App.Run` 之前可用；`WatchFiles`、`Network`、`Power` 必须等 App ready。
- `Network.Status` 在主 goroutine、`App.Run` 之前调用会 panic；其他 goroutine 会等 Run。
- 终端探针证明 `terminal.New` + 读取输出可用；`go run`/`go test` 场景下原生库已能加载。
  发布时仍要确认 `mygo build` 把对应平台的 `libghostty-vt` 打进安装包。

## 对 M1 实现的直接结论

1. `apps/desktop` 用 MyGo v0.10.0，`go 1.27.3`；不要用 1.27.0。
2. shell/chat/files/settings 全部用原生 UI；`ui.Tester` 作为默认视图测试手段，测试里不要开真窗口。
3. browser pane 每个 tab 一个 `*mygo.WebView`，默认 `PageOptions{Untrusted: true}`；
   pane 必须实现 `OnWillNavigate`（仅 http/https）、`SetWindowOpenHandler`（新标签）、
   `OnWillDownload`（下载记录 + 路径）、`FindInPage`、`SetZoomFactor`、`WebView.CapturePage`。
4. 浏览器截图不要找 `Page.CapturePage`，直接用 `WebView.CapturePage`。
5. files pane 用 `ui/editor` 的 `Buffer` + `State` + `DiffState`；保存失败要显示可读错误。
6. terminal pane 用 `plugins/terminal`，关 pane 时 `Close`；不要自己接 PTY。
7. 本地数据用 `plugins/sqlite` 的 Go `Open`（页面不需要 TS 客户端时不要 `mygo.Use`）；
   DB 文件放 `mygo.PathUserData`，启动时做 schema 版本迁移。
8. `mygo.Secrets` 只存小令牌（≤ 2560 B），并在 `mygo.json` 固定 `identifier`，
   避免 `go run` 与安装版落到不同 service。
9. 工作区文件监视用 `mygo.WatchFiles`，在 ready 后启动，`Ignore` 掉 `node_modules`/`.git`，
   处理 `ErrWatchLimit`；文件 pane 自己的编辑器状态不要靠 watch 驱动。
10. `mygo.Network` 只做“是否在线/是否计费”的降级提示，不当作服务器可达性；
    `mygo.Power.KeepRunning` 只在 macOS 防 App Nap，其他平台无副作用。

## 未验证 / 后续 spike

- Windows、Linux 的原生窗口构建与启动；Linux 的 GTK 3、WebKitGTK 4.1 缺失行为。
- Windows WebView2 缺失时隐藏/禁用 browser pane 的行为。
- 真实 `http(s)` 页面上的导航、下载、`FindInPage`、截图、CSP/证书错误。
- browser pane 的 `SetWindowOpenHandler` 新标签流程、权限请求、`window.open`。
- 大 diff、大 SQLite 结果集、超大文件 watch 的性能与上限。
- 三平台安装包与终端原生库打包（`mygo build` 全平台）。

实验命令（全部在 /tmp，未写入仓库）：

```sh
GOTOOLCHAIN=go1.27.3 go build ./counter
GOTOOLCHAIN=go1.27.3 go test ./counter -run TestCounterTester -v
GOTOOLCHAIN=go1.27.3 go test ./editortest -run TestEditorAndDiffRender -v
GOTOOLCHAIN=go1.27.3 go build ./api
GOTOOLCHAIN=go1.27.3 ./runtime-bin
GOTOOLCHAIN=go1.27.3 ./webview-bin
cd /tmp/odela-mygo-native-proj && go tool mygo vet
cd /tmp/odela-mygo-native-proj && go tool mygo build -skip-dmg -platform darwin/arm64
```
