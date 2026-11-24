# 桌面 UI/UX 标准

来源：Claude Code on desktop 侧栏改版视频，`@ClaudeDevs`，2026-11-24。截图是内部交互参考，不复制品牌、配色或文案。

## 右栏

![右侧栏与输入框](reference/claude-side-panel.png)

![右侧栏 tab 条](reference/claude-panel-tabs.png)

![右栏 + 菜单](reference/claude-add-menu.png)

![Move tab 菜单](reference/claude-move-menu.png)

- 右栏是一条 tab strip + 一个 active surface，不是卡片网格。
- tab 是**实例名**：文件名、站点名、终端名、子代理名；前面带类型图标。不是固定的 `Files` / `Browser` / `Terminal` 类型名。
- active tab 是完整的浅色 pill；非 active 只显示图标和弱化标题。
- tab strip 右侧固定 `+`、`...`、最大化/还原、弹窗/停靠控件。
- `+` 菜单按工具类型添加 surface：Changes、Browser、Files、Terminal、Side chat、Simulators。odela 首批为 Files、Browser、Terminal、Subagents。
- 关闭 tab 只隐藏，不销毁 pane；重新打开保留内容。
- tab 可以移动到右/左/上/下，`Fill and arrange`，或 `Open in new window`；右侧栏是默认位置。
- 右栏宽度可拖拽，允许明显宽于聊天列。默认约 55%，最大约 70% 工作区；最小 360 DIP。
- 空状态列出可添加的 surface，不使用空白卡片。
- 窄窗改为右侧 sheet；不挤压聊天列。

## 输入框

![输入框与 footer](reference/claude-composer.png)

- 输入框只承担 prompt：圆角 surface 内是文本编辑器，右下角是回车/发送。
- footer 在输入框**外面**，单独一行：
  - 左：权限模式（如 `Auto`）、附件 `+`、麦克风。
  - 右：模型 + reasoning、运行状态。
- footer 不塞 Tree / Goal / Compact / BTW / Todo；输入框和聊天头部都不挂常驻菜单。
- 队列、审批、目标、BTW 放在输入框上方，形成 banner stack，不进入输入框。
- 聊天列宽度独立于右栏；输入框固定在聊天列底部，不随右栏变宽。
- 运行中：输入框内保持草稿；footer 右侧显示状态；发送动作切换为 stop/queue/steer。
- 附件在输入框上方或内部顶部，不挤占 footer。
- 保留 odela 的深色暖灰体系、MyGo 原生控件和当前字体，不照搬 Claude 的视觉 token。

## odela 映射

- `shell.Registry` 的 `Visible` 对应 tab 是否存在，`Focused` 对应 active tab。
- shell 的 `panels` / `panelOf` 是本地布局状态，不进 workspace contract。
- 首批 surface：`files`、`browser`、`terminal`、`subagents`。
- 右栏 `+` 菜单只列当前未打开的 surface；全部打开时显示禁用说明。
- 输入框的权限控件继续复用现有 approval popover，只改变位置和默认展示密度。
- `Tree` / `Goal` / `Compact` / `Recap` / `BTW` / `Todo` 不作为输入框/头部常驻菜单暴露；输入框 footer 不出现 kebab。

## UX 原则

- 操作必须有即时反馈：按钮 hover/pressed、tab active、菜单开合、发送/停止状态都在 100ms 内可见。
- 不把低频工具挂到输入框上；输入框周围只保留输入、发送、附件、权限、模型这些高频动作。
- 危险/不可逆动作要明确命名和恢复路径；关闭 tab 只隐藏，关闭弹窗恢复原 tab。
- 空、加载、错误、禁用、权限受限都要有具体文案，不能用空白或“something went wrong”。
- 菜单和 popover 打开后焦点可预测，Esc 关闭，关闭后焦点回到触发控件。
- 键盘路径与鼠标路径一致：Tab/方向键/Enter/Esc 都能完成同一任务。
- 不抢用户上下文：流式输出、自动滚动、后台 subagent 都不能覆盖用户正在读的位置或正在输入的内容。
- 文案用用户语言，命名动作而不是内部实现；不显示 raw key、协议名或调试字段。
- harness 图形标识可以保留，但不显示 OMP/Pi 文案、feature 列表或 harness 名称；聊天头部、欢迎页的文字身份用 odela，sidebar session 行保留图形标识，OMP/Pi 文字只出现在新建 space 的 agent 选择等必要配置里。
- 所有面板共享同一套控件词汇、间距和状态色；不为单个面板另造按钮样式。

## 滚动

- 所有可滚动表面用 MyGo `Scroll` / `List` / `Table` 的 glide，不手写滚动物理。
- 不得在每帧把 offset 钉到底部。自动跟随只在明确的新内容/发送/首次 seed 时触发；用户滚轮一离开底部就交还控制权。
- 滚动条统一为细 overlay：track 8 DIP、thumb 4 DIP、最短 30 DIP；不显示 12 DIP 以上的常驻粗条。
- 不让嵌套 `Scroll` 抢滚轮；确实需要嵌套时，内层到边界后把滚轮交给外层。
- 必须验证：滚轮/触控板离开底部后不反弹、不跳回；流式新内容只在底部时跟随；拖动/键盘滚动不抖动。

## 当前实现状态

- 四个方向都已接：右、左、上、下；右栏是默认位置，宽/高按边独立记忆。
- Files / Terminal / Subagents 可以弹到独立窗口；Browser 仍留在主窗口，因为 WebView 生命周期绑定主窗口。
- 未选中或关闭 tab 只隐藏 pane，不销毁资源。

### UI primitive 审计

- tabs：`sidebar`、`settings`、`browser`、`files`、右栏都走 `ui.TabsBase`。
- 列表：模型选择、slash 命令、session tree、subagents 走虚拟 `ui.List`。
- 树：文件树走 `ui.TreeBase`。
- 单选：权限模式走 `ui.RadioGroup` / `ui.RadioBase`。
- 菜单/弹层：走 `ui.Menu` / `Popover` / `PopoverBase`；没有自写点击外部关闭或 focus return。
- 滚动：只有动态 transcript、表单、树外层等使用 `ui.Scroll`；sidebar 分组、agents、模型、slash、session tree、subagents 已走 List；没有自写 wheel 物理。

## 验证

- 1440×900、1024×768、800×700 三档。
- tab 打开、切换、关闭、溢出、空状态、最大化、移动到下方。
- 输入框空闲、聚焦、长文本、附件、运行中、审批中、队列。
- 键盘 Tab / Arrow / Enter / Escape / focus return。
- `just check`。
