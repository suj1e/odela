# 编码规范

三条原则：框架与工具已有的基础能力不造轮子；一个文件一个职责；能机检的交给 `just check`。

## 1. 不手搓

「不手搓」只约束**框架和工具已经提供的基础能力**，不是不写业务代码。MyGo 本身覆盖了窗口、原生 UI 控件、对话框、通知、密钥、文件监视、终端、浏览器视图、绑定与代码生成；先确认它有没有，再决定写不写。

顺序：MyGo API / 插件 → 官方客户端 / 生成器 → 标准库 → 最小本地实现 → 新依赖（写理由）。

评审看到下表任一情况直接打回。

| 要做的事 | 先用 | 不要 |
| --- | --- | --- |
| 窗口、菜单、托盘、主题、电源、网络 | `mygo` 包 | 直接调系统 API 或自造抽象 |
| 系统对话框、通知、剪贴板、密钥、文件监视、全局快捷键 | `mygo.Dialog`、`Notification`、`Clipboard`、`Secrets`、`WatchFiles`、`GlobalShortcut` | 手写平台 API 或再包一层第三方库 |
| 终端 | `plugins/terminal` | 自己接 PTY 和终端模拟器 |
| 长列表、表格、树 | `ui.List`、`ui.Table`、`ui.Tree` | `Scroll` 里堆全部行 |
| Markdown、代码编辑器、diff | `ui` 的 Markdown 与 `ui/editor` | 自写解析器、编辑器、diff |
| 浏览器 pane | `ui.WebView` | 自己嵌一个浏览器内核 |
| OMP / Pi 协议 | 官方 RPC 客户端或生成的 wire 类型 | 手写 JSONL 解析、帧关联、分片重组 |
| HTTP、JSON、日志 | `net/http`、`encoding/json`、`log/slog` | 自写框架 |
| 重试、退避、并发限制 | 标准库 + 仓库内已有工具 | 复制一套新实现 |
| 配置与令牌 | 配置文件 + `mygo.Secrets` | 明文令牌、自己加密 |

补充规则：

- 业务逻辑（session 编排、路由、权限策略、UI 状态）必须自己写；不要为了「不手搓」把业务塞进框架或引一个大依赖。
- 框架没有的能力，写最小实现；只覆盖产品需要，不做通用框架。
- 新增依赖必须在 PR 写清：标准库或现有依赖为什么不够。能标准库不引三方，能一个包不引框架。
- 不 fork MyGo。缺能力先写最小 adapter 或原生模块，并在 PR 说明上游为什么不能满足。
- 生成代码不改。接口变了改 schema / 生成器，再重新生成；手改生成文件视为错误。
- 同一基础能力只保留一套实现；确实要替换，先删旧的。

## 2. 文件与职责

- 一个文件一个主类型或一个明确关注点。文件名说明它是什么：`session_manager.go`、`omp_adapter.go`，不要 `core.go`、`misc.go`。
- 一个包一个职责。禁止 `utils/`、`common/`、`helpers/`、`misc/` 垃圾场；`shared` 只放跨模块类型，不放逻辑。
- 多 module：每个 app 自己 `go.mod`；`contracts/` 只有 OpenAPI + JSON Schema + examples；生成代码放各 app 的 `internal/protocol/`，不共享 Go 包。
- 禁止 god file。同一文件不能同时做 transport、协议编解码、领域逻辑、持久化、UI。例如：
  - `core.go` 里同时放 session 管理、OMP 协议、HTTP 路由 → 拆成 `session_manager.go`、`harness/omp/adapter.go`、`transport/http.go`。
  - `desktop.go` 里同时放视图、状态、IPC → 拆成 `state/`、`view/`、`client/`。
  - OMP / Pi 各一个 adapter 包；`harness/adapter.go` 只放接口、能力与注册表，不 import `omp` / `pi`；公共帧处理放 `harness/ndjson`，禁止在 adapter 里写 `switch harness == "omp"`。
- 依赖方向固定：`apps` → `internal`；adapter 不 import UI；transport 不 import UI；UI 不解析协议；`contracts` 不 import 实现。
- 预算：文件超过 300 行要在 PR 说明为什么不能拆；超过 500 行 `just check` 直接失败。函数超过 60 行评审触发，超过 100 行必须拆。嵌套超过 3 层拆；参数超过 5 个改用 struct。
- 导出 API 写 Go doc。注释写「为什么」，不写代码已经说清的「是什么」。
- 测试与代码同包或同目录；fake 放 `internal/.../fake`；生产代码里不放 test-only 分支。
- 不留注释掉的代码、死代码、无 issue 的 TODO。

## 3. Go

- `gofmt` 无 diff；`go vet ./...` 通过。
- 桌面端不引入 cgo；需要系统能力走 MyGo API 或原生模块。手机端的 cgo 只用于平台链接。
- `context.Context` 作为第一个参数；取消与超时向上传递；不把 context 存进 struct。
- 错误用 `%w` 包装；对外错误码只来自 `contracts/`；不靠错误字符串做判断。
- goroutine 必须有退出路径；禁止启动后不管生命周期的裸 `go func()`。
- 不吞错误；忽略时写明原因。库代码不 panic。
- 不引入可变全局状态；依赖显式传入。接口定义在消费方，保持小。
- 一个实现先写具体类型，不为「以后可能」提前抽接口。
- 日志用 `log/slog`；库代码不 `fmt.Println`。

## 4. UI（原生）

- 主界面只用 MyGo 原生 UI（Go + `ui`）；不引入 HTML/CSS/JS 前端、Bun、Vite 或生成的 TS 客户端。
- shell、chat、sidebar、dock、settings、onboarding 全部原生。
- desktop 按 shell + 内置 panes 组织：shell 管布局/命令/状态/生命周期；chat、browser、files、terminal 是内置 pane，shell 不写具体 pane 业务。
- pane 之间不互相 import，不直接改别的 pane 状态；通过 shell 的命令总线和 capability 交互。
- 主题、布局、快捷键、pane 顺序/可见性是普通应用设置。
- browser pane 是唯一 `ui.WebView`，默认 `PageOptions.Untrusted`：不绑定应用服务、不继承权限、不读应用秘密。
- 长集合用 `List` / `Table`；流式文本用 Markdown 控件，不每帧重建整棵树。
- 所有滚动必须 smooth：用 MyGo `Scroll` / `List` / `Table` 的 glide，不手写滚动物理；禁止每帧把 offset 钉到底部，自动跟随只由明确的新内容/发送/首次 seed 触发。滚动条统一细 overlay（track ≤8 DIP、thumb ≤4 DIP、最短 ≥30 DIP），细节见 `design/ui-ux-standard.md` 的「滚动」。
- 视图只做展示与交互；状态、IPC、协议放在 client/state 层。
- 颜色、间距、字体走主题 token；交互元素要有可访问名称与键盘路径。
- 原型 HTML 只作视觉参考，不进入产品。

### 4.1 框架优先，不是口号

改 UI 前必须先确认 MyGo 已有能力，并在 PR 写明用了哪个 API。禁止用 view loop 覆盖框架已经负责的行为。

| 要做的事 | 先用 | 不要 |
| --- | --- | --- |
| 滚动、列表、表格 | `ui.Scroll` / `ui.List` / `ui.Table`，滚动条用 `ScrollbarStyle` / 主题 | 自写滚动物理、每帧改 `scroll.Y` 钉底、自己画滚动条 |
| tabs | `ui.TabsBase` | 自写 `RoleTab` 的 roving focus / 键盘选择 |
| 菜单、popover | `ui.Menu` / `ui.PopoverBase` | 自写 overlay、焦点回收、点击外部关闭 |
| 长列表 | `List` / `Table` | 在 `Scroll` 里构建全部行 |
| 主题与控件状态 | 主题 token、`SetTheme` | 每个控件一套临时颜色/尺寸 |

只有 MyGo 没有对应 API 才写最小实现，并在 PR 记录缺口和替代方案。**特别注意：使用框架控件后在视图里每帧覆盖它的状态，也算违反本条。**

UI 滚动必须有 wheel/trackpad 回归测试：离开底部不反弹，流式内容只在底部时跟随。

## 5. 契约与生成

- 线上类型只来自 `contracts/` 或生成器；不手写第二份同构类型。
- 优先做加法；破坏性变更升版本并写迁移说明。
- 改接口、事件、错误码，必须同 PR 改消费方与 `docs/subsystems/`。
- schema、生成代码、文档三者不一致时，先修 schema，再重新生成。

## 6. 评审触发

出现任一条，评审必须停下来处理，不能「先合后补」：

| 触发 | 处理 |
| --- | --- |
| 重复实现 MyGo / 官方客户端 / 生成器 / 标准库已有的基础能力 | 删掉，改用现成的 |
| 新增依赖没有理由 | 补理由，或去掉 |
| 文件混合 transport / 协议 / 领域 / 持久化 / UI | 拆 |
| 文件 >300 行、函数 >60 行、嵌套 >3 层 | 拆，或写清为什么不能拆 |
| 出现 `utils` / `common` / `helpers` / `misc` | 按职责重新归位 |
| 生成文件被手改 | 改 schema / 生成器，重新生成 |
| 手写协议、帧解析、重试框架 | 用官方客户端或仓库内已有实现 |
| 注释掉的代码、无 issue 的 TODO | 删除或补 issue |

## 7. 执行

- `just check` 跑 `check-docs`、`check-layout`，有 Go 代码时再跑 `go vet` / `go test`。
- `check-layout` 机检文件行数上限、垃圾场目录、`package main` 位置；其余靠评审。
- 规范不是建议：评审按第 6 节打回。例外必须在 PR 写理由和后续拆分 issue，不能长期豁免。
