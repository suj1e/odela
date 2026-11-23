# 状态

当前阶段：M1 本地桌面核心，目标 0.1.0 公开发布。里程碑与出口见 `docs/roadmap.md`。

| 项 | 状态 |
| --- | --- |
| 文档与规则 | 已建立 |
| 编码规范与布局检查 | 已建立 |
| 应用配置 | `mygo.json` + 图标已建立 |
| 工具链 | Go 1.27.4 + MyGo 0.10.0；`.mise.toml` 固定 Go |
| 应用代码 | M1 功能完成：core + OMP/Pi + desktop shell/panes + CLI + settings/onboarding；本地包与网站已就绪 |
| UI | 原型 shell + spaces/Add space + chat minimap/composer/审批 + files 预览 + settings 五段；machine/screens 为 M2 占位 |
| Recovery | core 重启 resume + transcript cache E2E 通过；关窗重开复用同一 session 并 seed transcript 通过 |
| Packaging | 三平台未签名包 + SHA256SUMS 已生成；`just release-check` 通过；未发布 |
| Website | S0 + S1 + S2：中英站、文档、下载页、真实 app 截图；`npm run check/build` 通过；未发布 0.1.0 |
| Adapters | OMP/Pi fixture 回放；OMP 真实 prompt + 工具 + 审批（桌面卡）通过；Pi 真实 prompt 通过 |
| Updates | MyGo native updater 已接入 Settings；公钥已写入 `mygo.json`；本机检查入口已验证，开发 feed 尚未发布 |
| 契约 v1 | workspace/control 生成 + examples 通过；control 28 个命令；fixture P0 字段（usage/state/ui-answer/requestId）已补 |
| Local acceptance | 按 `docs/runbooks/local-acceptance.md` 待本人验收；未发布 |
| Releases | `odela-releases` 仓库已建；0.1.0 产物仅本地生成，未上传 |
| `just check` | 可用（文档 + 布局 + 契约 drift + Go tests） |
| CI | 已配置，billing 阻塞（当前以本地 `just check` 为准） |
| 分支保护 | 待配置 |

## 事实来源

- CI：GitHub Actions
- 分支与提交：`git`
- 未发布提交、开放 issue：`just status`

本页只在阶段变化时更新；日常状态不改这里。
