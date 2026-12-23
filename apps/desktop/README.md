# desktop

odela 桌面客户端：左栏 Bot 列表 + 右栏对话流/QuestionCard/Composer，按 `prototype/odela-desktop/` 的布局与交互为基准重建。

- 状态：占位；T5 重建 Electron 工程。
- 选型（ADR-0025）：Electron 45 + electron-vite + React + TypeScript + Tailwind CSS 4 + shadcn/ui（Radix，preset `radix-vega`）+ AI Elements patterns + Lucide。
- 目标结构：`src/main`（窗口、daemon socket 客户端、IPC）/ `src/preload`（窄 `contextBridge`）/ `src/renderer`（React UI，不碰 Node/Electron）/ `src/shared`（类型与常量）。
- main 持有到 daemon 的本地 socket 连接与事件流；renderer 经 preload 通信。
- 原型只作视觉/交互参考，不直接拷贝手写 CSS。

决策见 [`docs/decisions/0025-desktop-ui-stack.md`](../../docs/decisions/0025-desktop-ui-stack.md)，UI 规范见 [`docs/design/component-policy.md`](../../docs/design/component-policy.md) 与 [`docs/design/ui-ux-standard.md`](../../docs/design/ui-ux-standard.md)。
