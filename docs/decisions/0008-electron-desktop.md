# 决定

状态：历史决定；部分技术选型已被后续实现调整，见文末「实现备注」。

## 背景

桌面端需要覆盖 macOS / Windows / Linux，界面迭代快，同时要承载聊天、文件、终端与真实浏览器。旧的桌面实现已经退役，本项目不做双运行时，也不保留迁移 shim。

## 选项

1. 纯 Go 原生窗口库：包体小，但 UI 生态与组件供给有限，复杂交互要自己补。
2. Tauri：包体小，但 UI 仍由 web 前端承担，并额外引入 Rust 工具链与系统 WebView 差异。
3. Electron：Chromium 与 Node 随运行时提供，React 生态与组件库成熟；代价是包体与内存更大。

## 结论

选 3。

- Electron 45 + electron-vite 6 + React 19.3 + TypeScript。
- Tailwind CSS 4 + shadcn/ui（new-york，Radix）；Motion 14 负责过渡。
- 包管理用 pnpm 11；本机工具链 Node 22.12+。Electron 45 自带 Node 24，只作运行时，不用于工具链。
- 主进程持有窗口、core 客户端、本地控制 socket、browser 宿主与更新；preload 只暴露窄 `contextBridge`；renderer 只用 React，不碰 Node / Electron。
- browser pane 用 `WebContentsView`，是唯一远程内容面，按 untrusted 处理，独立会话分区，不加载 preload。
- 终端用 utility process + `node-pty`。
- 跨端协议仍只来自 `contracts/`；TS 类型生成到 `apps/desktop/src/shared/protocol`。

## 复审条件

- Electron 的目标平台或安全支持不再满足发布要求。
- 包体或内存超出可接受预算，且没有可落地的裁剪方案。
- 原生视图的层叠限制阻塞核心交互，且 Electron 官方没有替代 API。

## 后果

- 仓库同时有 TS（desktop）与 Go（core / cli）；类型对齐依赖 `contracts/` 生成。
- browser 是原生视图，位于 DOM 之上：全局弹层必须先隐藏或挂起它。
- 安装包更大，启动与内存基线高于原生 UI；性能预算按 Electron 重新记录。
- 不保留旧桌面运行时、旧配置或兼容层。


## 实现备注（2026-12）

当前实现已不再使用 Motion 14：过渡与状态反馈走 CSS / WAAPI，装饰效果按 ADR-0011/0012 使用 PixiJS 效果层。shadcn preset 为 `radix-vega`。终端 PTY 当前在 main 的 `TerminalHost`；utility process 隔离仍是后续项，接口目标不变。
