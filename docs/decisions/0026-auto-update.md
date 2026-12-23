# 0026 启用应用内自动更新（electron-updater + odela-releases feed）

- 日期：2026-12-23
- 状态：已采纳（产品/UX 起草；实现细节随 R2-U 由 architect/release 复核补充）
- 关联：[`plans/odela-full-product-plan.md`](../plans/odela-full-product-plan.md) §3.8、§7.1 决策 #5、[`release.md`](../release.md)

## 背景

M1 的 0.1.74 决定**不做应用内自动更新**：不配置 electron-builder `publish`，不生成/上传 `latest*.yml`、`.blockmap`、`app-update.yml`，桌面端无更新能力（见 `release.md`）。
用户新指令「都做完再打包，自动更新一并做完，整个新产品要做完」；0.1.74 发布已暂停，完整产品将启用应用内自动更新。需要一套成熟、可验证、能兼容当前未签名/ad-hoc 分发的更新方案。

## 选项

1. **electron-updater + electron-builder `publish`（generic feed → `suj1e/odela-releases`）**：electron-builder 官方配套、成熟；打包时生成 `latest*.yml` + `.blockmap`（+mac zip）；`electron-updater` 校验 sha512 并差分下载；无需自研更新框架/服务。
2. **GitHub provider（`electron-updater` 内置 github provider）**：同样成熟；但依赖 GitHub API 解析 Release 资产（rate limit/鉴权/网络差异），且资产需符合命名规则；与现有 odela-releases 发布流程耦合度高，错误面更大。
3. **自研更新检查（下载安装包 + 校验 SHA256 + 手动打开安装）**：零依赖；但需自写下载器/进度/重启安装/差分，违背「不手搓/官方方案优先」，且 macOS/Linux 安装体验差。
4. **不做自动更新，仅通知有新版本**：不满足用户要求「自动更新一并做完」。

## 结论

选 **1**：`electron-updater` + electron-builder `publish`（generic feed 指向 `suj1e/odela-releases` 最新 Release 的 `latest/download` 或等价稳定 URL，最终 URL/字段由 architect/release 在 PR 定稿）。

- 新依赖 `electron-updater`（桌面 runtime 依赖）；理由：electron-builder 官方更新客户端，避免自写更新器。
- 打包产物：Windows NSIS 开启 `differentialPackage: true` 生成 `.blockmap` + `latest.yml`；macOS 新增 `zip` target（Squirrel.Mac/electron-updater 必需）并生成 `latest-mac.yml`（dmg 保留供人工下载）；Linux AppImage 生成 `latest-linux.yml`；asar 内生成 `app-update.yml` 指向 feed。
- 发布流程：`scripts/package.mjs` 保留 updater 元数据；`scripts/release-check.mjs` 从「禁止 electron-updater/latest*.yml/blockmap/publish」改为「要求并校验三者 + 安装包」；`.github/workflows/release.yml` 的 package 矩阵上传 `latest*.yml`/`.blockmap`/mac `zip`，publish 汇总上传到 `suj1e/odela-releases` Release（仍由 `RELEASE_TOKEN` 发布，不引入新 secret）。
- 桌面行为（决策 #5）：启动后延迟自动检查 → 发现更新静默下载 → 提示「已下载，重启安装」，**不强制重启**；不阻塞首屏/输入/滚动。Settings「更新」分区：当前版本、自动检查更新开关（默认开，桌面本地偏好 `userData/preferences.json`）、手动检查、进度、重启安装、错误重试；`manual-required` 时「前往下载页」。
- 签名限制：
  - Windows/Linux 未签名安装包可走 electron-updater（SmartScreen/系统提示仍在）；更新包由 `latest*.yml` 的 sha512 校验。
  - macOS 当前 ad-hoc 签名、未公证：`quitAndInstall` 可能失败 → 捕获后进入 `manual-required`，UI 提示并打开 `https://github.com/suj1e/odela-releases/releases/latest`（决策 #5）；正式自动更新需后续引入 Developer ID 签名 + 公证（本 ADR 不引入签名 secret）。
- 旧版迁移：0.1.74（无 updater）用户需手工安装首个带 updater 的版本一次；此后可自动更新。release notes 必须写明。
- 版本规则不变：`apps/desktop/package.json` 唯一版本源，`latest*.yml` 版本须与 tag/package 一致（release-check 校验）。

## 复审条件

- 引入 macOS Developer ID 签名/公证或 Windows 代码签名后，重审校验与安装策略（可用 `publisherName` 校验）。
- electron-updater/electron-builder 在 Electron 45 + 三平台出现阻断问题，或 GitHub `releases/latest/download` 重定向/限速不可用。
- 需要自定义更新通道（beta/内测）或企业分发时。

## 后果

- 变容易：用户自动获得新版本；发布资产与流程统一到 odela-releases；更新状态全部来自官方 updater 事件。
- 变难：release 矩阵/校验/上传资产变多（mac zip、blockmap、latest*.yml）；mac ad-hoc 只能降级到下载页；三平台打包验证依赖 CI。
- 必须同步：`apps/desktop`（依赖、main updater、Settings UI、preload/IPC）、`electron-builder.yml`、`scripts/package.mjs`、`scripts/release-check.mjs`、`.github/workflows/release.yml`、`docs/release.md`（删除 M1「不做自动更新」段，改为本方案）、`docs/tech-design.md`、测试（release-check/updater 状态机/smoke）与 `contracts`（无 daemon 契约变更）。
