# 桌面右栏与输入框标准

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
- tab 可以移动到右/左/上/下，`Fill and arrange`，或 `Open in new window`。第一版至少支持移动到下方 drawer；右侧栏仍是默认位置。
- 右栏宽度可拖拽，允许明显宽于聊天列。默认约 55%，最大约 70% 工作区；最小 360 DIP。
- 空状态列出可添加的 surface，不使用空白卡片。
- 窄窗改为右侧 sheet；不挤压聊天列。

## 输入框

![输入框与 footer](reference/claude-composer.png)

- 输入框只承担 prompt：圆角 surface 内是文本编辑器，右下角是回车/发送。
- footer 在输入框**外面**，单独一行：
  - 左：权限模式（如 `Auto`）、附件 `+`、麦克风。
  - 右：模型 + reasoning、运行状态。
- footer 不塞 Tree / Goal / Compact / BTW / Todo；这些进聊天头部（conversation header）的 `会话` 菜单，不挂在输入框上。
- 队列、审批、目标、BTW 放在输入框上方，形成 banner stack，不进入输入框。
- 聊天列宽度独立于右栏；输入框固定在聊天列底部，不随右栏变宽。
- 运行中：输入框内保持草稿；footer 右侧显示状态；发送动作切换为 stop/queue/steer。
- 附件在输入框上方或内部顶部，不挤占 footer。
- 保留 odela 的深色暖灰体系、MyGo 原生控件和当前字体，不照搬 Claude 的视觉 token。

## odela 映射

- `shell.Registry` 的 `Visible` 对应 tab 是否存在，`Focused` 对应 active tab。
- `PanelOpen` / `PanelActive` 是 shell 本地状态，不进 workspace contract。
- 首批 surface：`files`、`browser`、`terminal`、`subagents`。
- 右栏 `+` 菜单只列当前未打开的 surface；全部打开时显示禁用说明。
- 输入框的权限控件继续复用现有 approval popover，只改变位置和默认展示密度。
- `Tree` / `Goal` / `Compact` / `Recap` / `BTW` / `Todo` 收进聊天头部的 `会话` 菜单，不删除能力；输入框 footer 不出现 kebab。

## 当前实现状态

- 四个方向都已接：右、左、上、下；右栏是默认位置，宽/高按边独立记忆。
- Files / Terminal / Subagents 可以弹到独立窗口；Browser 仍留在主窗口，因为 WebView 生命周期绑定主窗口。
- 未选中或关闭 tab 只隐藏 pane，不销毁资源。

## 验证

- 1440×900、1024×768、800×700 三档。
- tab 打开、切换、关闭、溢出、空状态、最大化、移动到下方。
- 输入框空闲、聚焦、长文本、附件、运行中、审批中、队列。
- 键盘 Tab / Arrow / Enter / Escape / focus return。
- `just check`。
