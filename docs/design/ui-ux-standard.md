# 桌面 UI/UX 标准

来源：Claude Code on desktop 侧栏改版视频，`@ClaudeDevs`，2026-11-24。截图是内部交互参考，不复制品牌、配色或文案。

实现参考：[Kero](https://github.com/egoist/kero)，MyGo 作者的跨平台原生应用；仅作工程参考，不写入产品规则。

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

- Composer 只有一个圆角 surface：输入区与底部工具栏共享背景、边框和圆角。
- 输入区用透明 editor，不画背景、边框、阴影或第二层圆角；输入区与工具栏之间不画分隔线，靠间距和控件对齐分区。
- 工具栏左侧：权限模式、附件、项目文件夹、Git 分支；右侧：模型、推理等级、发送/停止。项目上下文只在这里出现，不再单独放在输入框上方。
- 队列、审批、目标、BTW 放在 Composer 上方，形成 banner stack，不进入 surface。
- 聊天列宽度独立于右栏；Composer 固定在聊天列底部，不随右栏变宽。
- 输入高度随内容（含 soft wrap）自动增长，超过上限后在 editor 内滚动；手动拖动只提高下限。
- 运行中不显示 Agent Working 文案；思考和工作阶段按所选 Working Effect 播放（Neon 为低亮度呼吸 / 流动渐变，Paper Plane 沿 Composer 自身边框飞行），等待审批仍为琥珀色，完成/错误短暂反馈后回 idle。
- Settings → 外观 → Agent Working Effects 提供 Neon Border / Paper Plane Orbit / None；默认 Paper Plane Orbit，选择立即生效并写入 `appearance.working_effect`。
- Paper Plane Orbit 沿 Composer 自身的闭合边框飞行：飞机按切线旋转，尾部蓝→紫渐隐光轨；与 Neon 共用同一条边框路径，不额外画外圈轨道。飞机与光轨被裁在边框内外各数像素的带内，不会覆盖输入区、工具栏或相邻界面。
- 动态边框只在最外层 Composer 上绘制；`ReduceMotion` 时改为静态状态色，纸飞机停在固定位置。
- 发送为空时禁用；执行中切换为 Stop；模型和推理分别是入口，共享当前 harness 的模型目录和 reasoning 映射。
- 附件在输入区顶部；不增加 Voice。
- 保留 odela 的深色暖灰体系、MyGo 原生控件和当前字体；Composer dark token 使用 `#1c1c1f`、`#222225`，边框 `#38383d`。

## odela 映射

- `shell.Registry` 的 `Visible` 对应 tab 是否存在，`Focused` 对应 active tab。
- shell 的 `panels` / `panelOf` 是本地布局状态，不进 workspace contract。
- 首批 surface：`files`、`browser`、`terminal`、`subagents`。
- 右栏 `+` 菜单只列当前未打开的 surface；全部打开时显示禁用说明。
- 输入框的权限控件继续复用现有 approval popover；模型与推理分别复用 harness 模型目录和 thinking.set。
- `Tree` / `Goal` / `Compact` / `Recap` / `BTW` / `Todo` 不作为输入框/头部常驻菜单暴露；输入框 toolbar 不出现 kebab。
- Composer 的文件夹入口只负责展开 Spaces，不在 pane 内另造项目选择器；Git 分支暂为实时只读上下文。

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
