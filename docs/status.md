# 状态

当前阶段：M1 本地桌面核心；M2 手机远程 MVP 已提前并入 main，但 M2 未完成。里程碑与出口见 `docs/roadmap.md`，M2 边界与缺口见 `docs/milestones/m2.md`。

| 项 | 状态 |
| --- | --- |
| 文档与规则 | 已建立；组件来源与冻结规则见 `docs/design/component-policy.md` |
| 编码规范与布局检查 | 已建立 |
| 桌面工程 | `apps/desktop` 已切到 Electron 45 + electron-vite 6 + React 19 + TypeScript；shell、chat、browser、files、terminal、settings 已有可运行版本 |
| CLI | `apps/cli` Go 模块已迁入；控制面已支持 status / pane / browser / files 命令，并进入安装包 |
| 工具链 | Go 1.27.4（mise）+ Node 22.12+ + pnpm 11；Electron 45 自带 Node 24 |
| 应用代码 | core 的 OMP/Pi adapter、session、transport 已实现；desktop 已接 core 的 session/事件、prompt、abort、UI answer |
| 契约 v1 | workspace/control 生成 + examples 通过；control 28 个命令；TS 生成到 `apps/desktop/src/shared/protocol` |
| 桌面 UI | shadcn/ui `radix-vega` preset + AI Elements 底层组件已安装；Chat/Message/Prompt Input 附件/Context/Reasoning/Tool/Plan/Queue/Subagent/Checkpoint/Sources/Inline Citation/Stack Trace/Test Results/Suggestion 已接入；workspace 契约已补 sources/testResults/stack/suggestions，desktop 已暴露 session tree/navigate IPC。组件规范见 `docs/design/component-policy.md`。真实 session transcript、slash 菜单、tool diff/media、model/thinking picker、附件、queue、审批/选择/输入/form、files 树/搜索/预览切换/编辑/保存/撤销/changes diff、terminal tabs、subagents、settings、onboarding、local spaces 已可用 |
| Browser | `WebContentsView`：标签、地址栏、前进/后退/刷新、导航、history、downloads、find、zoom、screenshot、click/fill/type/press/snapshot/eval/content 已可用 |
| Terminal | 当前 main + `node-pty` + xterm，多 tab；utility process 隔离待做 |
| 打包 | electron-builder 本机 darwin/arm64 已通过；Windows/Linux 走 `.github/workflows/release.yml` 对应 runner |
| 更新 | Settings 已接 electron-updater 检查/下载/安装入口；签名清单与 feed 未配置 |
| 网站 | 独立仓库；文案与截图待随 Electron 版更新 |
| CI | 已配置；以本地 `just check` 为准 |
| 分支保护 | 待配置 |

## 事实来源

- CI：GitHub Actions
- 分支与提交：`git`
- 未发布提交、开放 issue：`just status`

本页只在阶段变化时更新；日常状态不改这里。
