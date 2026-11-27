# 状态

当前阶段：M1 本地桌面核心，桌面端从旧实现切换到 Electron。里程碑与出口见 `docs/roadmap.md`。

| 项 | 状态 |
| --- | --- |
| 文档与规则 | 已建立 |
| 编码规范与布局检查 | 已建立 |
| 桌面工程 | `apps/desktop` 的 Electron 45 + electron-vite 6 + React/TS 骨架已建立；UI 与 panes 迁移中 |
| CLI | `apps/cli` Go 模块已迁入；命令与控制 socket 接线进行中 |
| 工具链 | Go 1.27.4（mise）+ Node 22.12+ + pnpm 11；Electron 45 自带 Node 24 |
| 应用代码 | core 的 OMP/Pi adapter、session、transport 已实现；desktop 仍在迁移 |
| 契约 v1 | workspace/control 生成 + examples 通过；control 28 个命令；TS 生成到 `apps/desktop/src/shared/protocol` |
| 桌面 UI | shadcn/ui + Radix 基础组件已选型；shell/panes 按 `docs/design/ui-ux-standard.md` 重建 |
| Browser | `WebContentsView` 宿主方案已定；标签、历史、下载、查找、缩放迁移中 |
| Terminal | utility process + `node-pty` 方案已定；迁移中 |
| 打包 | desktop 用 electron-builder；三平台安装包待 Electron 版重跑 |
| 更新 | 由 Electron main 负责；签名清单与 feed 未定，见 `docs/release.md` |
| 网站 | 独立仓库；文案与截图待随 Electron 版更新 |
| CI | 已配置；以本地 `just check` 为准 |
| 分支保护 | 待配置 |

## 事实来源

- CI：GitHub Actions
- 分支与提交：`git`
- 未发布提交、开放 issue：`just status`

本页只在阶段变化时更新；日常状态不改这里。
