# 桌面平台标准

本文定义 odela desktop 的桌面行为契约：哪些交互必须由操作系统 / Electron 原生能力承担，哪些可以放在 renderer。它回答“像不像一个桌面应用”，不重复视觉布局、组件来源和进程架构。

- 布局、字体、颜色和 pane 位置：[`ui-ux-standard.md`](./ui-ux-standard.md)
- 组件来源与冻结规则：[`component-policy.md`](./component-policy.md)
- 进程、IPC 和 pane 架构：[`../subsystems/desktop.md`](../subsystems/desktop.md)
- 跨端协议：[`../../contracts/README.md`](../../contracts/README.md)

## 1. 判定原则

- **原生优先**：窗口、菜单、右键菜单、文件对话框、通知、Dock/Taskbar 用 Electron / 系统能力，不在 DOM 里模拟一套“看起来像”的菜单。
- **chrome 与 content 分离**：标题、导航、按钮、菜单、设置项外壳属于 chrome；聊天正文、代码、日志、错误详情、文件路径属于 content。chrome 不可选中，content 必须可复制。
- **平台差异显式处理**：macOS、Windows、Linux 的窗口控制、菜单、快捷键和外链行为分别定义，不用一套 CSS 猜所有平台。
- **可键盘完成**：所有桌面操作有键盘路径；菜单和右键菜单必须能用键盘导航。
- **不牺牲安全**：外链、`window.open`、深链和更新安装都经过 main 校验；不为了“像桌面”绕过系统信任机制。

## 2. 窗口与标题栏

- 主窗口使用 frameless + 原生窗口控制：
  - macOS：`hiddenInset`，红黄绿按钮是原生控件。
  - Windows/Linux：标题栏 overlay，最小化/最大化/关闭是原生控件。
- shell 是 4 个 layout slot、2 个 column：SidebarTopBar、SidebarContent（可收起）、WorkspaceTopBar、WorkspaceContent。两个 topbar 都是 44px，共用 `ChromeBar` 的高度、中心线、padding 和拖拽规则。
- Sidebar 展开时，SidebarTopBar 与 SidebarContent 共用 `surface-sidebar`，两者之间不画线。
- Sidebar 收起时只保留 SidebarTopBar（无 content、无残余列），它与 WorkspaceTopBar 共用 `surface-workspace`；topbar 下方的 1px 横线完整贯通整行，WorkspaceContent 使用整行宽度。
- WorkspaceTopBar 与 WorkspaceContent 之间固定 1px 横线；Sidebar / Workspace、Chat / RightPanel 之间固定 1px 竖线。所有结构线统一使用 `--divider`，粗细、颜色和交点对齐一致。
- 背景只有 Sidebar / Workspace 两个 column。WorkspaceTopBar 透明；所有右侧 dock tab、Settings、Dialog、Sheet、Popover、Composer 和 onboarding 面板统一复用 Workspace material（`surface-control` 是别名，不是第三种颜色）；Browser 原生网页是唯一无法控制的内容例外。
- Onboarding 继承同一个背景层与 surface system；其 veil 和卡片复用 Workspace material，不再罩一层 opaque ocean。
- 标题栏、onboarding 顶栏和任何全宽 header 必须按平台留出安全区：
  - macOS 左侧避开 traffic lights，且原生红黄绿按钮与顶栏内容同一条中心线：显式设置 `trafficLightPosition`，不依赖 Electron 默认位置。
  - onboarding 顶栏同样使用 44px 行高，与主顶栏共享同一条中心线。
  - Windows 右侧避开 caption buttons。
- 全屏时系统隐藏原生窗口控制；顶栏和 onboarding header 必须收起对应安全区（macOS 左侧、Windows/Linux 右侧），退出全屏后恢复，避免留下空白槽。
- 顶部拖拽区使用 `-webkit-app-region: drag`；拖拽区内只放非交互内容。按钮、输入框、链接等必须是 `no-drag`。
- Workspace topbar 底部的 1px 横线是唯一横向结构线；Sidebar topbar 不画线，避免展开时在 sidebar 内部切一刀。
- Windows WCO 使用透明背景，按主题和背景图右上角亮度自动选择 `symbolColor`；原生按钮仍是系统控件，不做 DOM 自绘。
- resize handle 使用同一条 1px `--divider` 实线；hover / drag 只增强颜色，不改变粗细，也不叠加第二条线。
- 标题栏双击执行平台标准行为：macOS 按系统“双击标题栏”偏好缩放/最小化；Windows 最大化/还原。
- 窗口关闭、最小化、恢复、重新激活走 Electron 生命周期：
  - macOS 关闭所有窗口后应用保持运行，`activate` 重建窗口。
  - 非 macOS 关闭最后一个窗口后退出。
- 启动时恢复上次窗口大小、位置和最大化状态；恢复结果必须落在当前屏幕可用区域内。
- 主应用是单实例：第二次启动不创建新窗口，聚焦已有窗口并路由到请求的会话/页面。
- 最小尺寸、初始尺寸和屏幕缩放变化后仍保持可用布局。

## 3. 菜单与快捷键

- main 显式设置产品级应用菜单，不依赖 Electron 默认菜单：
  - macOS：系统顶部菜单 App / File / Edit / View / Window / Help。
  - Windows/Linux：顶栏汉堡按钮弹出 native 应用菜单（File / Edit / View / Window / Help）。
- 应用菜单至少包含：
  - About / 版本信息
  - Settings（macOS `Cmd+,`，Windows/Linux 对应入口）
  - Open/Close pane 等产品级动作
  - Edit roles：Undo、Redo、Cut、Copy、Paste、Select All
  - Quit 与平台标准退出快捷键
  - 开发构建才显示 Reload / Toggle DevTools；生产构建不显示。
- 菜单文案走 i18n；菜单项状态跟随当前窗口与焦点。
- 文本右键菜单由 main 的 `context-menu` 事件驱动：
  - 可编辑区域：Undo / Redo、Cut / Copy / Paste、Select All。
  - 有选区但不可编辑：Copy、Select All。
  - 无选区：不弹空菜单。
  - 链接、图片、文件等对象由对应功能提供明确动作，不用浏览器默认菜单。
- 键盘快捷键优先在应用层定义；不得只在某个 React 组件里监听，导致焦点离开后失效。
- 不新增 renderer 自绘菜单或常驻菜单栏；Windows/Linux 的汉堡按钮直接弹出 native 菜单。

## 4. 选择、光标与焦点

- 应用 chrome 默认 `user-select: none`，包括导航、标题、按钮、菜单、设置项、空状态和提示文案。
- 以下内容必须显式恢复 `user-select: text`：
  - 输入框、textarea、contenteditable
  - 聊天正文与 Markdown
  - 代码、日志、终端
  - 错误详情、告警描述
  - 文件路径、版本号、可复制的命令
- 可点击元素使用 `cursor: pointer`；禁用态使用 `cursor: default`；文本内容保持文本光标；分栏和拖拽区使用对应 resize/grab 光标。
- 焦点必须可见，且遵循 `:focus-visible`；不得用 `outline: none` 去掉键盘焦点。
- 不得通过全局 `user-select: none` 顺带关闭 content 的复制能力；也不得用双击选中全文代替复制按钮。

## 5. 导航与外链

- 主窗口和所有应用页面统一拦截 `window.open`：
  - 内部 URL 走应用内路由。
  - `http/https` 外链交给系统默认浏览器。
  - 其他协议拒绝或走明确的深链处理。
- `will-navigate` 只允许应用自身页面；外部导航一律转交 `shell.openExternal`。
- 不允许外链在 Electron 里新开一个无控制策略的 `BrowserWindow`。
- 用户从聊天、Markdown、设置帮助、文档入口触发外链时，行为一致。
- 浏览器 pane 的远程内容仍按 untrusted 处理，不能获得应用 preload、Node 或 IPC 能力。

## 6. 系统集成

按产品需要启用，但一旦启用必须遵守平台习惯：

- 文件选择、目录选择、保存、覆盖确认使用系统文件对话框。
- 支持从系统拖放文件到 Chat Composer / 文件 pane；拖放区域有明确 hover 态和拒绝态。
- 系统通知只在窗口未聚焦时发送；点击通知聚焦窗口并打开对应会话。
- macOS Dock / Windows Taskbar / Linux 启动器显示真实的未读/运行状态时，必须有清除和退出策略。
- 最近文档、跳转列表、Dock 菜单如启用，数据来自真实 session/file，不做静态装饰。
- 深链（如 `odela://session/...`）必须经过 main 校验，拒绝任意路径和任意命令。
- Windows/Linux 系统托盘随应用启动；关闭窗口隐藏到托盘，托盘 Quit 才退出。开机自启仍是产品开关。

## 7. 更新与信任

- macOS 应用内自动更新必须使用 Developer ID Application 签名；ad-hoc 签名无法满足 Squirrel.Mac 的 designated requirement。
- ad-hoc / 未签名构建只检查新版本并打开下载页，不调用 `quitAndInstall`，不下载后报签名错误。
- 签名构建才允许应用内下载、安装、重启；签名和公证的切换不改 UI 流程以外的协议。
- 不通过脚本替换 `.app`、移除 quarantine 或绕过 Squirrel 校验来实现“自动更新”。

## 8. 验收清单

按优先级验收；P0 未完成不宣称“标准桌面体验”。

### P0

- [ ] macOS traffic lights 与 Windows caption buttons 不被任何 header 遮挡
- [ ] 标题栏可拖拽；拖拽区内的按钮、输入框和链接可点击
- [ ] 双击标题栏执行平台标准缩放/最大化
- [ ] 应用菜单包含 About、Settings、Edit roles、Quit
- [ ] 输入框和可选中文本有原生右键菜单
- [ ] 主窗口外链走系统浏览器，`window.open` 不产生无策略窗口
- [ ] chrome 不可选中，聊天/代码/错误/路径可选中
- [ ] 生产构建不显示 Reload / DevTools 菜单项

### P1

- [ ] 窗口大小、位置、最大化状态可恢复
- [ ] 第二次启动聚焦已有窗口，不创建新实例
- [ ] macOS `activate` 与 `window-all-closed` 行为正确
- [ ] 文件对话框和拖放行为符合平台习惯
- [ ] 通知点击能打开正确会话
- [ ] ad-hoc macOS 更新只引导下载，不再触发签名错误

### P2

- [ ] Dock/Taskbar badge、下载进度、最近文档
- [ ] `odela://` 深链及单实例路由
- [x] Windows/Linux 系统托盘；开机自启仍待做
- [ ] 崩溃恢复和异常退出提示

## 9. 反模式

- 在 renderer 里手搓窗口按钮、菜单或右键菜单，只为了像素一致。
- 用 `title` 属性、`window.alert` 或浏览器默认弹窗替代原生菜单。
- 全站 `user-select: none`，导致聊天、代码和错误无法复制。
- 允许 `window.open` 默认创建新 Electron 窗口。
- 用自签名、脚本替换 `.app` 或移除 quarantine 绕过 macOS 更新校验。
- 只实现鼠标交互，没有键盘、焦点和菜单路径。

## 10. 暂不启用：Dock / Taskbar badge

当前不做 Dock / Taskbar badge，先把语义和前置条件固定下来。

- macOS：Dock 图标 badge 使用 `app.dock.setBadge()` 或 `app.setBadgeCount()`，可显示数字或标记。
- Windows：任务栏按钮使用 `BrowserWindow.setOverlayIcon()` 叠加标记；数字通常要画进 overlay icon，没有系统级数字 badge。
- 进度类反馈使用 `setProgressBar()`，不要和 badge 混用。
- 只有在产品明确“未读 / 待审批”的计数来源、聚合方式、清除时机后才能启用：
  - 待审批数量和已完成未查看数量是否分开？
  - 多 session 如何聚合？
  - 窗口聚焦、点击 session、标记 seen 时分别清哪个计数？
  - 应用退出、恢复、重启后计数从哪里重建？
- 不允许用 badge 表示“正在运行”；运行态用应用内状态，不用系统图标。
- 不先做 macOS 再做 Windows；两端同时上线，或都不上线。

## 11. 应用图标

- macOS 使用 Icon Composer `.icon`（`resources/icon.icon`），由 electron-builder 生成 `Assets.car`；不要只提供 legacy `.icns`。
- light 与 dark 外观都指向同一张白底黑 glyph 资产；odela 不随系统深色图标样式反转设计。
- `icon.icns` 只用于 DMG 卷标和 macOS 26 以前的 fallback。
- Tinted / 着色样式暂不支持；需要先设计 mono 图层，不能靠系统自动着色。
- Windows 用 `icon.ico`，Linux 用 `icon-linux.png`；改图标时同时检查 Finder、Dock、安装包和更新后的旧图标缓存。
