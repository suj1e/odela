# 编码规范

三条原则：框架与工具已有的基础能力不造轮子；一个文件一个职责；能机检的交给 `just check`。

## 1. 不手搓

「不手搓」只约束**框架和工具已经提供的基础能力**，不是不写业务代码。桌面端先看 Electron / React 生态的官方能力；mobile 端先看 gluestack-ui v5 + UniWind 与 ChatAI；Go 服务先看标准库。

顺序：shadcn/ui + Radix + AI Elements → Electron / React 官方 API → 标准库 → 最小本地实现 → 新依赖（写理由）。

评审看到下表任一情况直接打回。

| 要做的事 | 先用 | 不要 |
| --- | --- | --- |
| 窗口、菜单、托盘、通知、全局快捷键、剪贴板、系统对话框 | Electron 主进程 API（`BrowserWindow`、`Menu`、`Tray`、`Notification`、`globalShortcut`、`clipboard`、`dialog`） | 直接调系统 API 或自造抽象 |
| 按钮、输入、tabs、菜单、popover、对话框、表格 | shadcn/ui + Radix（`Dialog`、`Popover`、`Tabs`、`Select`、`Command` 等） | 自写 primitive、focus trap、点击外部关闭 |
| 聊天、消息、工具卡等 AI 界面 | AI Elements 模式 + shadcn/ui 组合 | 每个功能自造一套消息/输入组件 |
| mobile 按钮、表单、弹层、列表、聊天 | gluestack-ui v5 + UniWind 生成组件；聊天用 ChatAI | 自写 primitive、HeroUI、NativeWind、`@expo/ui`、Unistyles、第二套样式系统 |
| 过渡与动效 | CSS / WAAPI；PixiJS 只做效果层 | 手写 rAF 动画、堆叠的 CSS keyframes |
| 浏览器 pane | Electron `WebContentsView` | iframe 或自嵌浏览器内核 |
| 终端 | main 的 `TerminalHost` + `node-pty`；utility 隔离待做 | renderer 直接开 PTY、手写终端模拟器 |
| 系统凭据 | Electron `safeStorage` 或系统凭据存储 | 明文令牌、自己加密 |
| 文件监视 | `fs.watch` / `chokidar`（若已有） | 轮询整个工作区 |
| OMP / Pi 协议 | 官方 RPC 客户端或生成的 wire 类型 | 手写 JSONL 解析、帧关联、分片重组 |
| HTTP、JSON、日志（Go） | `net/http`、`encoding/json`、`log/slog` | 自写框架 |
| 重试、退避、并发限制 | 标准库 + 仓库内已有工具 | 复制一套新实现 |

补充规则：

- 业务逻辑（session 编排、路由、权限策略、UI 状态）必须自己写；不要为了「不手搓」把业务塞进框架或引一个大依赖。
- 框架没有的能力，写最小实现；只覆盖产品需要，不做通用框架。
- 新增依赖必须在 PR 写清：标准库或现有依赖为什么不够。能标准库不引三方，能一个包不引框架。
- 生成代码不改。接口变了改 schema / 生成器，再重新生成；手改生成文件视为错误。
- 同一基础能力只保留一套实现；确实要替换，先删旧的。

## 2. 文件与职责

- 一个文件一个主类型或一个明确关注点。文件名说明它是什么：`session-manager.ts`、`omp-adapter.go`，不要 `index.ts` 里堆全部逻辑，也不要 `misc.ts`。
- 一个包一个职责。禁止 `utils/`、`common/`、`helpers/`、`misc/` 垃圾场；`shared` 只放跨进程类型与生成的协议类型，不放逻辑。
- desktop 分层：`src/main` 只做窗口、IPC、core 客户端、控制 socket、browser 宿主；`src/preload` 只做窄 `contextBridge`；`src/renderer` 只做 React UI；`src/shared` 只放类型与常量。
- renderer 不 import Node 内置模块、Electron 模块或 main 的源码；main 不写 React 组件；preload 不写业务逻辑。
- Go 多 module：`apps/core`、`apps/cli` 各自 `go.mod`；`contracts/` 只有 OpenAPI + JSON Schema + examples；生成代码放各 module 的 `internal/protocol/`，不共享 Go 包。
- 禁止 god file。同一文件不能同时做 transport、协议编解码、领域逻辑、持久化、UI。例如：
  - `src/main/index.ts` 里同时放窗口、core 客户端、控制 server、browser 宿主 → 拆成 `window.ts`、`core-client.ts`、`control-server.ts`、`browser-host.ts`。
  - `App.tsx` 里同时放 workspace 状态、IPC 调用和展示 → 拆成 `state/`、`ipc/`、`components/`。
  - OMP / Pi 各一个 adapter 包；`harness/adapter.go` 只放接口、能力与注册表，不 import `omp` / `pi`；公共帧处理放 `harness/ndjson`，禁止在 adapter 里写 `switch harness == "omp"`。
- 依赖方向固定：renderer → shared；preload → shared；main → shared；shared 不 import 任何进程代码。Go 侧 `apps` → `internal`；adapter 不 import UI；transport 不 import UI；UI 不解析协议；`contracts` 不 import 实现。
- 预算：文件超过 300 行要在 PR 说明为什么不能拆；超过 500 行 `just check` 直接失败。函数超过 60 行评审触发，超过 100 行必须拆。嵌套超过 3 层拆；参数超过 5 个改用 struct / options 对象。
- 导出 API 写注释说明「为什么」，不写代码已经说清的「是什么」。
- 测试与代码同包或同目录；fake 放各自目录下的 `fake`；生产代码里不放 test-only 分支。
- 不留注释掉的代码、死代码、无 issue 的 TODO。

## 3. TypeScript 与 React

- `strict` 全开；导出的 API 不出现 `any`；协议类型只用生成的 `src/shared/protocol`。
- renderer 是纯 UI：没有 `fs`、`path`、`child_process`、`ipcRenderer` 直接引用；需要主进程能力走 preload 暴露的窄接口。
- IPC 面保持最小：一个方法一个意图，传可序列化对象；不在 preload 暴露任意 `invoke(channel, ...)`。
- 组件优先用 shadcn/ui 生成到仓库里的源码 + Radix 行为；需要新 primitive 时先加 shadcn 组件，不手写。
- 样式用 Tailwind token 与主题变量；颜色、间距、圆角不写一次性魔法值。
- 动效用 CSS / WAAPI，PixiJS 只出现在 effect layer；不对 `WebContentsView` 的 bounds 做动画，不给原生视图做 DOM 遮罩。
- 尊重 `prefers-reduced-motion`；动画不能阻塞输入或改变滚动位置。
- 状态分层：workspace / server 状态与本地 UI 状态分开；不为方便引入可变全局单例。
- browser pane：`contextIsolation` 开启、`nodeIntegration` 关闭、独立 session 分区；不加载应用 preload，不把令牌或文件系统能力暴露给页面。
- 错误要可展示：IPC 失败、core 断线、权限拒绝都转成用户可读文案，不吞异常。

## 4. Go（core / cli）

- `gofmt` 无 diff；`go vet ./...` 通过。
- `context.Context` 作为第一个参数；取消与超时向上传递；不把 context 存进 struct。
- 错误用 `%w` 包装；对外错误码只来自 `contracts/`；不靠错误字符串做判断。
- goroutine 必须有退出路径；禁止启动后不管生命周期的裸 `go func()`。
- 不吞错误；忽略时写明原因。库代码不 panic。
- 不引入可变全局状态；依赖显式传入。接口定义在消费方，保持小。
- 一个实现先写具体类型，不为「以后可能」提前抽接口。
- 日志用 `log/slog`；库代码不 `fmt.Println`。
- CLI 只做参数解析、控制 socket 请求与人类/JSON 输出；业务判断留在 core 或 Electron main。

## 5. UI（桌面）

- 组件来源与不可修改边界以 [`design/component-policy.md`](design/component-policy.md) 为准：AI Elements patterns 以 composition 落在 `features/`，`components/ui/**` 受保护，`just check-components` 校验 hash；禁止手改受保护组件。
- desktop 按 shell + 内置 panes 组织：shell 管布局/命令/状态/生命周期；chat、browser、files、terminal 是内置 pane，shell 不写具体 pane 业务。
- pane 之间不互相 import，不直接改别的 pane 状态；通过 shell 的命令总线和 capability 交互。
- 主题、布局、快捷键、pane 顺序/可见性是普通应用设置。
- browser pane 是唯一远程内容面，按 untrusted 处理；页面不能拿到应用服务、权限或秘密。
- 原生视图在 DOM 之上：任何全局弹层、菜单或模态必须先隐藏或挂起 `WebContentsView`；不要写「用 z-index 盖住它」的代码。
- 滚动用浏览器原生滚动与滚动锚点；不手写滚动物理，不每帧把 `scrollTop` 钉到底部。自动跟随只由明确的新内容/发送/首次 seed 触发。
- 滚动条统一细 overlay 样式；不显示系统默认粗条。
- 视图只做展示与交互；workspace 状态、IPC、协议放在 state / ipc 层。
- 交互元素要有可访问名称与键盘路径；焦点顺序可预测，Esc 关闭并回到触发控件。
- 原型 HTML 只作视觉参考，不进入产品。

### 5.1 框架优先，不是口号

改 UI 前必须先确认现有组件能力，并在 PR 写明用了哪个 shadcn/Radix 组件。禁止用每帧脚本覆盖框架已经负责的行为。

| 要做的事 | 先用 | 不要 |
| --- | --- | --- |
| tabs | shadcn `Tabs` / Radix Tabs | 自写 roving focus / 键盘选择 |
| 菜单、popover | shadcn `DropdownMenu` / `Popover` / Radix | 自写 overlay、焦点回收、点击外部关闭 |
| 对话框 | shadcn `Dialog` / `AlertDialog` | 自写遮罩与焦点管理 |
| 列表、表格 | shadcn `Table` + 虚拟滚动（按需） | 手写滚动容器与行复用 |
| 主题与控件状态 | Tailwind token、shadcn CSS 变量 | 每个控件一套临时颜色/尺寸 |

只有现有组件没有对应能力才写最小实现，并在 PR 记录缺口和替代方案。**特别注意：使用组件后在 effect 里每帧覆盖它的状态，也算违反本条。**

UI 滚动必须有 wheel/trackpad 回归测试：离开底部不反弹，流式内容只在底部时跟随。

### 5.2 UI（mobile）

- 组件只从 `src/components/ui/` 的 gluestack v5 生成代码组合；聊天用 `src/components/chat/` 的 ChatAI 生成代码，Markdown 用其内置实现。
- 样式只走 UniWind / Tailwind 4 token；不引入 NativeWind、Unistyles、HeroUI、`@expo/ui` 或第二套组件/样式系统。换栈先写 ADR。
- `app/` 只放 Expo Router 路由；业务组件、状态、数据、存储放 `src/`。
- 列表用 FlashList；`@expo/ui`/gluestack `List` 这类非虚拟化列表不用于会话或消息长列表。
- 远端状态用 TanStack Query，本地 UI 状态用 Zustand；SQLite 只做缓存/outbox，令牌只放 SecureStore。
- 不保留旧 mobile UI 兼容层；删除旧组件与样式，不写双实现。

## 6. 契约与生成

- 线上类型只来自 `contracts/` 或生成器；不手写第二份同构类型。
- `just contracts` 生成 TS 到 `apps/desktop/src/shared/protocol`，生成 Go 到 `apps/core/internal/protocol`、`apps/cli/internal/protocol`。
- 优先做加法；破坏性变更升版本并写迁移说明。
- 改接口、事件、错误码，必须同 PR 改消费方与 `docs/subsystems/`。
- schema、生成代码、文档三者不一致时，先修 schema，再重新生成。

## 7. 评审触发

出现任一条，评审必须停下来处理，不能「先合后补」：

| 触发 | 处理 |
| --- | --- |
| 重复实现 Electron / React / shadcn / 生成器 / 标准库已有的基础能力 | 删掉，改用现成的 |
| 自写 UI primitive、focus trap、点击外部关闭 | 删掉，改用 shadcn/Radix |
| 新增依赖没有理由 | 补理由，或去掉 |
| renderer 直接碰 Node / Electron / main 源码 | 移到 main 或 preload 的窄接口 |
| 文件混合 transport / 协议 / 领域 / 持久化 / UI | 拆 |
| 文件 >300 行、函数 >60 行、嵌套 >3 层 | 拆，或写清为什么不能拆 |
| 出现 `utils` / `common` / `helpers` / `misc` | 按职责重新归位 |
| 生成文件被手改 | 改 schema / 生成器，重新生成 |
| 手写协议、帧解析、重试框架 | 用官方客户端或仓库内已有实现 |
| 假设 DOM 能覆盖 `WebContentsView` | 改为隐藏或挂起原生视图 |
| 注释掉的代码、无 issue 的 TODO | 删除或补 issue |

## 8. 执行

- `just check` 跑 `check-docs`、`check-layout`、`check-components`、`check-doc-state`、契约 drift、Go vet/test、desktop typecheck/test 与退役名称扫描。
- `check-layout` 机检文件行数上限、垃圾场目录、`package main` 位置；其余靠评审。
- 规范不是建议：评审按第 7 节打回。例外必须在 PR 写理由和后续拆分 issue，不能长期豁免。
