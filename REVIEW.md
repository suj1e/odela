# 评审

按顺序看，前一项不过就不往后走。

1. **正确性**：改的行为是否真的修好了问题；边界、失败路径、并发。
2. **范围**：diff 是否只含本任务文件；无关改动退回。
3. **职责与边界**：文件/包是否只做一件事；有没有 `utils` / `common` / `helpers` 垃圾场；transport、协议、领域、持久化、UI 是否混层；renderer 是否误用 Node / Electron API；有没有重复实现 Electron、React、shadcn/Radix、标准库或生成器已有的基础能力。
4. **UI 框架优先**：改 UI 必须先指出使用的 shadcn/ui、Radix 或 AI Elements 组件；自写 primitive、自写 focus trap、点击外部关闭、滚动物理、每帧覆盖 `scrollTop`，直接 request changes。`components/ui/**` 是受保护目录，手改或未登记文件直接 request changes；规则见 `docs/design/component-policy.md`，门禁 `just check-components`。Motion 只用于过渡；不要对 `WebContentsView` 的 bounds 做动画。滚动改动必须有 wheel/trackpad 测试：离开底部不反弹、流式内容只在底部跟随。
5. **browser pane 安全**：是否仍是唯一远程内容面；`WebContentsView` 是否独立分区、无 preload 能力、`contextIsolation` 开启；全局弹层是否隐藏或挂起原生视图，而不是假设 DOM 能覆盖它。
6. **契约**：接口、事件、错误码变化是否同 PR 更新 `contracts/` 和 `docs/subsystems/`。
7. **测试**：新测试在撤回修复后必须变红；没跑写明「未跑」。
8. **兼容**：本项目处于旧桌面栈到 Electron 的切换期，不保留旧运行时、旧配置或迁移 shim；发现遗留兼容层直接指出。
9. **安全**：密钥、权限、注入、越界读取、日志泄露；令牌只留在 Electron main 与 core，不进 renderer、不上日志。
10. **性能**：热路径分配、阻塞调用、N+1、包体。
11. **可维护**：命名、边界、重复；不为风格吵架，能机检的交给工具。
12. **提交信息**：说清改了什么、为什么。

## 结论

- `approve`：可以合。
- `request changes`：必须改，逐条指到文件与行为。
- `comment`：不阻塞，但要说清是否需要在合并前处理。

## 证据

- 记录审过的 head sha。
- 记录跑了什么、结果、没跑什么。
- 合并锁定该 sha；变了就重审。
