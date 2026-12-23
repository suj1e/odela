# 编码规范

三条原则：框架与工具已有的基础能力不造轮子；一个文件一个职责；能机检的交给 `just check`。

## 1. 不手搓

「不手搓」只约束**框架和工具已经提供的基础能力**，不是不写业务代码。desktop 先看 Electron / React 生态的官方能力；Go 服务先看标准库。

顺序：shadcn/ui + Radix + AI Elements → Electron / React 官方 API → 标准库 → 最小本地实现 → 新依赖（写理由）。

评审看到下表任一情况直接打回。

| 要做的事 | 先用 | 不要 |
| --- | --- | --- |
| 窗口、菜单、托盘、通知、全局快捷键、剪贴板、系统对话框 | Electron 主进程 API（`BrowserWindow`、`Menu`、`Tray`、`Notification`、`globalShortcut`、`clipboard`、`dialog`） | 直接调系统 API 或自造抽象 |
| 按钮、输入、菜单、popover、对话框、列表 | shadcn/ui + Radix（`Dialog`、`Popover`、`Tabs`、`Select`、`Command` 等） | 自写 primitive、focus trap、点击外部关闭 |
| 聊天、消息、提问卡片等 AI 界面 | AI Elements patterns + shadcn/ui 组合 | 每个功能自造一套消息/输入组件 |
| 过渡与动效 | CSS / WAAPI | 手写 rAF 动画、堆叠的 CSS keyframes |
| HTTP、JSON、日志（Go） | `net/http`、`encoding/json`、`log/slog` | 自写框架 |
| 重试、退避、并发限制 | 标准库 + 仓库内已有工具 | 复制一套新实现 |

补充规则：

- 业务逻辑（Bot 生命周期、消息时间线、路由、UI 状态）必须自己写；不要为了「不手搓」把业务塞进框架或引一个大依赖。
- 框架没有的能力，写最小实现；只覆盖产品需要，不做通用框架。
- 新增依赖必须在 PR 写清：标准库或现有依赖为什么不够。能标准库不引三方，能一个包不引框架。
- 生成代码不改；确需变更改来源再生成。
- 同一基础能力只保留一套实现；确实要替换，先删旧的。

## 2. 文件与职责

- 一个文件一个主类型或一个明确关注点。文件名说明它是什么：`bot-store.go`、`question-card.tsx`，不要 `index.ts` 里堆全部逻辑，也不要 `misc.ts`。
- 一个包一个职责。禁止 `utils/`、`common/`、`helpers/`、`misc/` 垃圾场；`shared` 只放跨进程类型与常量，不放逻辑。
- desktop 分层：`src/main` 只做窗口、IPC、daemon socket 客户端；`src/preload` 只做窄 `contextBridge`；`src/renderer` 只做 React UI；`src/shared` 只放类型与常量。
- renderer 不 import Node 内置模块、Electron 模块或 main 的源码；main 不写 React 组件；preload 不写业务逻辑。
- Go 多 module：`apps/core`、`apps/cli` 各自 `go.mod`，不跨 app 引用 Go 源码；交互只走本地 socket JSON-RPC。
- 禁止 god file。同一文件不能同时做 transport、协议编解码、领域逻辑、持久化、UI。例如：
  - daemon 的 `cmd/odelad` 只做启动与装配，socket server、Bot 注册表、JSONL 存储、`hc` 封装分开。
  - `App.tsx` 里不堆状态、IPC 调用和全部展示，拆成 `state/`、`ipc/`、`components/`。
- 依赖方向固定：renderer → shared；preload → shared；main → shared；shared 不 import 任何进程代码。Go 侧 `cmd` → `internal`；transport 不 import UI；UI 不解析协议；`contracts/` 不 import 实现。
- 预算：文件超过 300 行要在 PR 说明为什么不能拆；超过 500 行 `just check` 直接失败。函数超过 60 行评审触发，超过 100 行必须拆。嵌套超过 3 层拆；参数超过 5 个改用 struct / options 对象。
- 导出 API 写注释说明「为什么」，不写代码已经说清的「是什么」。
- 测试与代码同包或同目录；test harness 只在测试专用包；生产代码里不放 test-only 分支。
- 不留注释掉的代码、死代码、无 issue 的 TODO。

## 3. TypeScript 与 React

- `strict` 全开；导出的 API 不出现 `any`；协议类型按 `contracts/` 手工对齐并加对齐测试。
- renderer 是纯 UI：没有 `fs`、`path`、`child_process`、`ipcRenderer` 直接引用；需要主进程能力走 preload 暴露的窄接口。
- IPC 面保持最小：一个方法一个意图，传可序列化对象；不在 preload 暴露任意 `invoke(channel, ...)`。
- 组件优先用 shadcn/ui 源码 + Radix 行为；需要新 primitive 时先加 shadcn 组件，不手写。
- 样式用 Tailwind token 与主题变量；颜色、间距、圆角不写一次性魔法值；不写一次性手写 CSS（`apps/desktop` 是唯一界面事实源）。
- 动效用 CSS / WAAPI；尊重 `prefers-reduced-motion`；动画不能阻塞输入或改变滚动位置。
- 状态分层：daemon 数据与本地 UI 状态分开；不为方便引入可变全局单例。
- Electron 安全：`contextIsolation` 开启、`nodeIntegration` 关闭；renderer 不拿 Node/Electron 能力。
- 错误要可展示：IPC 失败、daemon 断线、请求失败都转成用户可读文案，不吞异常。

## 4. Go（core / cli）

- `gofmt` 无 diff；`go vet ./...` 通过；`GOWORK=off`，不跨 module 引源码。
- `context.Context` 作为第一个参数；取消与超时向上传递；不把 context 存进 struct。
- 错误用 `%w` 包装；对外错误码只来自 `contracts/`；不靠错误字符串做判断。
- goroutine 必须有退出路径；禁止启动后不管生命周期的裸 `go func()`。
- 不吞错误；忽略时写明原因。库代码不 panic。
- 不引入可变全局状态；依赖显式传入。接口定义在消费方，保持小。
- 一个实现先写具体类型，不为「以后可能」提前抽接口。
- 日志用 `log/slog`；库代码不 `fmt.Println`。
- daemon 是存储的单写者；`meta.json` 原子写（临时文件 + rename），`messages.jsonl` 追加写。
- CLI 只做参数解析、本地 socket 请求与人类/JSON 输出；业务判断留在 daemon。
- 与 herdr-core 只通过官方 `hc` API 集成（`hc connect` JSON-RPC：`terminal.run/send/get/list/kill/rm` + `events.subscribe`）；不解析 CLI 文本输出/终端屏幕、不存 agent 会话。

## 5. UI（桌面）

- 组件来源与不可修改边界以 [`design/component-policy.md`](design/component-policy.md) 为准；通用 UI/UX 门禁以 [`design/ui-ux-standard.md`](design/ui-ux-standard.md) 为准。
- AI Elements patterns 以 composition 落在 features 层；`components/ui/**`、`lib/utils.ts`、`hooks/use-mobile.ts` 等受保护，由 `components.lock.json` 与 `just check-components` 校验，禁止手改。
- 界面按正式 `apps/desktop` 既有布局与交互演进，用 shadcn/AI Elements 组合与 Tailwind token 实现，不新增手写 CSS 替代。
- 只展示真实状态：消息、Bot、`bot.status` 均来自 daemon；不写伪造 badge、假数据或客户端演示逻辑。
- 字段与交互状态（空、加载、错误、禁用）必须有具体文案与恢复路径；交互元素要有可访问名称与键盘路径。
- 焦点只改控件自身的 1px 边框、下划线或淡背景，不得在控件外再套 focus ring、3px ring、双层轮廓或「壳子」。
- 滚动用浏览器原生滚动与滚动锚点；不手写滚动物理，不每帧把 `scrollTop` 钉到底部。
- 交互元素与图标按钮要有 `aria-label`；菜单/弹层用 Radix：Esc 关闭、焦点返回触发控件。

## 6. 契约与存储

- 线上类型、方法、事件与存储格式只来自 `contracts/`；不手写第二套同构定义。
- M1 不做代码生成：Go 与 desktop `shared` 类型手工维护，并用对齐测试保证与 `contracts/` 一致。
- 优先做加法；破坏性变更升版本并写迁移说明。
- 改接口、事件、错误码或存储格式，必须同 PR 改 `contracts/`、消费方与相关文档。

## 7. 评审触发

出现任一条，评审必须停下来处理，不能「先合后补」：

| 触发 | 处理 |
| --- | --- |
| 重复实现 Electron / React / shadcn / 标准库已有的基础能力 | 删掉，改用现成的 |
| 自写 UI primitive、focus trap、点击外部关闭 | 删掉，改用 shadcn/Radix |
| 新增依赖没有理由 | 补理由，或去掉 |
| renderer 直接碰 Node / Electron / main 源码 | 移到 main 或 preload 的窄接口 |
| 文件混合 transport / 协议 / 领域 / 持久化 / UI | 拆 |
| 文件 >300 行、函数 >60 行、嵌套 >3 层 | 拆，或写清为什么不能拆 |
| 出现 `utils` / `common` / `helpers` / `misc` | 按职责重新归位 |
| 注释掉的代码、无 issue 的 TODO | 删除或补 issue |
| 解析终端输出或复制 harness 状态机 | 删掉，走 `hc` CLI 与 odela MCP 通道 |
| 伪造状态、假数据或演示逻辑进产品 | 改为真实 daemon 数据或删除 |

## 8. 执行

- `just check` 跑 `check-docs`、`check-layout`、`check-contracts`、`check-components`、`check-go`、`check-desktop`（typecheck + vitest）；真实 `hc`+pi 验收用 `just e2e-m1`，桌面隐藏窗口 smoke 用 `just smoke-desktop`。
- `check-layout` 机检文件行数上限、垃圾场目录、`package main` 位置；其余靠评审。
- 规范不是建议：评审按第 7 节打回。例外必须在 PR 写理由和后续拆分 issue，不能长期豁免。
