# 状态

当前阶段：M1 已公开发布，持续输出 `0.1.x` patch；M2 手机远程 MVP 已并入 `main`，但完整 M2 尚未完成。里程碑与出口见 [`roadmap.md`](roadmap.md)，M2 边界见 [`milestones/m2.md`](milestones/m2.md)。

| 项 | 状态 |
| --- | --- |
| 文档与规则 | 已建立；组件来源与冻结规则见 [`design/component-policy.md`](design/component-policy.md) |
| 编码规范与布局检查 | 已建立；`just check` 为唯一门禁 |
| 桌面工程 | Electron 45 + electron-vite 6 + React 19 + TypeScript；shell、chat、browser、files、terminal、settings 可运行 |
| 桌面发布 | macOS arm64、Windows x64、Linux x64 安装包由 `release.yml` 构建并发布到 `suj1e/odela-releases` |
| 桌面 UI | 四 slot、两 column shell（SidebarTopBar / SidebarContent / WorkspaceTopBar / WorkspaceContent；两 column / 两个可见背景（Workspace material 统一），无 island）；shadcn/ui `radix-vega` + AI Elements 底层组件；Chat、Reasoning、Tool、Plan、Queue、Sources、Stack Trace、Test Results、Suggestion 等已接入；chat 支持从文件管理器拖入图片、PDF、文本/代码；设置页含常规、智能体、外观、通知、对话显示、快捷键、技能、远程访问、更新；更新页含发布记录 |
| 首次启动 | 全屏 onboarding：Welcome（真实 Pi 状态）→ 内联官方安装 → Open odela；继承全局 BackgroundLayer，不创建项目或 session，设置 → 常规可重看 |
| Agent 管理 | 设置 → 智能体扫描本机 Pi；显示真实路径/版本；按官方命令安装并重新扫描 |
| 通知 | 主进程监听完成/审批事件，通过 Electron 原生通知发送；窗口前台不重复弹；点击通知打开对应 session |
| CLI | `apps/cli` Go 模块；status / pane / browser / files 控制面随安装包发布 |
| Core | Pi 1.10 adapter、session、workspace 事件、恢复/重连已实现；命令/事件/契约已收敛：`/compact`、retry 状态条、标准 session clone fork、`compaction.retry`；headless daemon |
| 契约 v1 | workspace/control 生成与 examples 通过；control 命令与桌面/CLI 同步 |
| Browser | `WebContentsView`：标签、导航、history、downloads、find、zoom、screenshot、click/fill/type/press/snapshot/eval/content 已可用 |
| Terminal | 当前 main 的 `TerminalHost` + `node-pty` + xterm，多 tab；utility process 隔离仍待做 |
| 打包/更新 | electron-builder 打包；公开 `latest*.yml` feed 已配置；启动 5 秒后自动检查，设置 → 更新保留手动入口 |
| 网站 | 独立仓库 `suj1e/odela-website`；下载页在运行时解析 `odela-releases` 最新 Release |
| M2 手机 | mobile / relay / 配对 / 会话 / 新建会话 / 流式 / 审批 / 重连 MVP 已并入 main；mobile UI 已换 gluestack v5 + UniWind + ChatAI，iOS 验收通过，Android debug APK 构建与核心界面/流程验收通过；真实 harness 审批与键盘极端场景待补。常驻服务、多端审批、推送、正式移动发布未完成 |
| CI | GitHub Actions：`just check`、三平台打包、公开 Release、updater 元数据 |
| 分支保护 | 以仓库平台配置为准 |

## 事实来源

- CI：GitHub Actions
- 分支与提交：`git`
- 未发布提交、开放 issue：`just status`
- 发布产物：<https://github.com/suj1e/odela-releases>

本页只在阶段或产品能力变化时更新；日常状态不改这里。
