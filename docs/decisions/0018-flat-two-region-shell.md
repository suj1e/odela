# 0018 桌面 shell 改为两区域平面布局

状态：已采纳（2026-12-08）

## 背景

0016 采用 canvas + sidebar/chat/right dock 三块 island。原型和实际使用确认了 island 的层级，但也暴露出额外边框、阴影、gutter 和 chat header 占用；用户要求主 shell 改为两个平面区域，并删除旧兼容和 island 设置。

## 决策

- 主界面只分两个区域：sidebar（`surface`）和 workspace（`canvas`）。
- 没有 island、圆角、阴影或 gutter；顶栏底部、sidebar 右边、chat/right dock 之间都用 1px 分隔线。
- 顶栏 44px：左侧 cap 与 sidebar 同宽（`--sidebar-px`），放菜单和侧栏开关；右侧 workspace 放会话标题（靠左）和右侧栏开关。
- 原生窗口控制继续由 Electron 负责：Windows/Linux 右侧、macOS 左侧保留平台安全区。
- chat 不再有 58px header；会话标题进入顶栏。right dock 保留自己的 tab strip。
- 左侧栏只保留 New session、Plugins、按 cwd 分组的 folder/session 列表；删除 Agents/Projects tab、搜索和状态分组。
- 删除 `sidebarIsland` / `islandSpacing` 设置；主 shell 不再有 island 配置。设置 modal 仍使用 modal surface；后续设置页改为单一表面 + 1px 分隔线，不再使用 `--modal-gap`。
- 删除桌面端 HistoryDialog / HistoryPane / Header History 入口；`session.tree` 仍保留给 checkpoint 和 compaction。

## 替代方案

- 保留 0016 的 island shell：视觉分层更强，但不符合当前“平面两区域”的产品方向。
- 三栏 full-bleed：宽度利用率高，但 sidebar 与 workspace 的边界不够明确。

## 代价

- 失去 island 的视觉分层，只能依靠 surface / canvas 和 1px 分隔线表达区域。
- 顶栏左侧 cap 必须跟踪可拖拽 sidebar 的实际像素宽度，窗口缩放和收起状态都要同步。
- 设置 modal 仍保留 modal surface；主 shell 去 island 不等于移除所有模态视觉分层。
