# 0026 应用内自动更新：electron-updater + odela-releases feed

- 日期：2026-12-23
- 状态：已采纳（用户要求「自动更新一并做完」；leader 2026-12-23 拍板默认启动自动检查 + 静默下载 + 提示重启安装；本文件定稿技术配置与平台限制）
- 关联：`docs/plans/odela-full-product-plan.md` §3.8、`docs/release.md`、`scripts/package.mjs`、`scripts/release-check.mjs`、`.github/workflows/release.yml`
- 替代：M1「0.1.74 不做应用内自动更新」的临时决定（0.1.74 已冻结、未发布，作为历史保留）

## 背景

用户要求完整新产品，包括应用内自动更新。约束：

- 桌面 = Electron 45 + electron-builder 26 + electron-vite；`apps/desktop/package.json` 是唯一版本源；公开产物与 feed 在 `suj1e/odela-releases`（public），CI 用 `RELEASE_TOKEN` 发布。
- Windows 安装包为 NSIS（`oneClick:false`、`perMachine:false`、允许改安装目录）；daemon `odelad` 与 Bot 终端在桌面退出后继续运行，且 `odelad`/`odela` 随包放在安装目录 `resources/bin/`。
- macOS 为 ad-hoc 签名（`identity: "-"`）、未公证；旧仓库记录（LESSONS/已删旧实现）证明 ad-hoc 签名固定 cdhash，Squirrel.Mac 无法用后续构建满足，不能真正 `quitAndInstall`。
- 旧仓库（0.1.73，commit `0ba03e9`）已验证过 electron-updater `^6.8.11` + electron-builder 26 + `publish: github owner suj1e repo odela-releases releaseType release`、mac `dmg+zip`、`autoUpdater.installDirectory = dirname(app.getPath('exe'))`、`disableDifferentialDownload=true`、mac 通过 `codesign -dv` 判断 `Developer ID Application` 决定能否安装；旧产品曾出现「差分下载进度到 100% 后回退完整下载、进度归零」并被关闭差分下载。本轮复用这些已验证结论，不复用旧运行时。

## 选项

1. **electron-updater（官方 electron-builder 更新客户端）+ `github` provider（`suj1e/odela-releases`）**：旧产品同仓库验证过；官方维护、支持 NSIS/AppImage/mac 检查、`latest*.yml` + sha512 校验；代价是 electron-updater 作为运行时依赖会带入 `node_modules`（需调整 `files`/release-check），GitHub provider 走 GitHub API（公开仓库无 token，匿名每 IP 60 次/小时限流）。
2. **electron-updater + `generic` provider**（`https://github.com/suj1e/odela-releases/releases/latest/download/`）：不走 GitHub API、无限流；依赖 GitHub `/releases/latest/download` 重定向与相对资产解析，未在本仓库验证过，且「latest」指向与检查/下载间隔内新版本并发时有边缘不一致。
3. **自研 updater**：拒绝。违反「不手搓」；签名校验、下载校验、安装器协作、回退处理风险远高于官方方案。
4. **仅手动下载**：用户要求做自动更新，拒绝。

## 结论

选 **1**：electron-updater（与 electron-builder 26 匹配的 6.x 版本，PR 写依赖理由与锁定版本）+ `publish.github`（owner `suj1e`、repo `odela-releases`、releaseType `release`）。若发布后实测 GitHub API 匿名限流成为问题，再按本 ADR 复审切 generic（无需改用户数据/协议）。

### 依赖与打包

- `electron-updater` 放入 `apps/desktop/package.json` 的 **`dependencies`**（运行时依赖，不是 devDependencies）；其余前端/构建库仍在 `devDependencies`。
- `electron-builder.yml`：
  - 删除 `files` 里的全局 `!**/*` 排除（或显式放行生产依赖），让 electron-builder 正常收集 `dependencies`（`electron-updater` 及其传递依赖）进 `app.asar`；继续排除 `out/smoke/**`、`*.map`、源码/测试/prototype；
  - `publish: { provider: github, owner: suj1e, repo: odela-releases, releaseType: release }`（生成 `resources/app-update.yml`，指向 `suj1e/odela-releases`）；
  - `mac.target: [dmg, zip]`（`latest-mac.yml`/自动更新检查需要 zip 元数据；dmg 供人工下载）；
  - `win.target: nsis`；`nsis.differentialPackage: true`（生成 `.blockmap` 并随 Release 上传；见下方「差分下载」）；
  - `linux.target: AppImage`（生成 `latest-linux.yml`）；
  - `npmRebuild: false`、`extraResources`（`bin/`、`CHANGELOG.md`、图标）保持。
- **差分下载（旧 LESSONS 冲突处理）**：electron-builder 生成并上传 `.blockmap`（满足产品/发布资产要求）；但 **运行期默认保持 `autoUpdater.disableDifferentialDownload = true`**（Windows/Linux），以保持进度单调，避免旧事故「接近 100% 后回退完整下载、进度归零」。若后续确需启用差分传输，必须先实现/验收两段式进度（准备/完整下载）再单独改默认；不得静默恢复旧 bug。

### 主进程模块（desktop main，renderer 不 import electron-updater）

- 新增 `apps/desktop/src/main/updater/`（服务/日志/版本说明/校验）与 `apps/desktop/src/shared/updater.ts` 窄类型；preload 暴露 `updater` 命名空间（getState/check/retry/download/install/openDownloadPage/onState），IPC 通道固定，不暴露任意 invoke。
- 状态机：`disabled`（dev/未打包）| `idle` | `checking` | `not-available` | `available` | `downloading`（percent 节流 ~200ms）| `downloaded`（可重启安装）| `manual-required`（当前平台/签名不能自动安装，给「前往下载页」）| `error`（可重试；error 文案可展示，不含 token/路径）。
- 行为（按 leader 决定 #5）：
  - 启动后窗口就绪 + 延迟（约 5s）自动检查（不阻塞首屏）；默认 `autoCheckUpdates=true`（desktop 本地偏好 `preferences.json`）；自动检查间隔默认 6 小时（降低 GitHub API 限流；可后续调；手动检查随时可用）。
  - 发现更新且可自动安装：**静默下载**（`autoDownload=true`；不打断输入/滚动）；下载完成提示「已下载，重启安装」（toast/Settings/托盘菜单项），**不强制重启**；`autoInstallOnAppQuit=false`（默认只在用户点击确认后 `quitAndInstall`；避免退出时意外中断 Bot 消息查看；如产品后续要退出时安装，须在设置文案明确）。
  - 手动检查：总是可用（即使关闭自动检查）；发现更新同样进入下载流程（或按状态显示下载/重试）。
  - 下载/检查失败：进入 `error` + 可重试；离线/超时/404/校验失败不影响聊天/daemon；日志写 `app.getPath('userData')/logs/updater.log`（不写 token）。
  - 安装：主进程标记 `isQuitting`（防止托盘关窗逻辑拦截退出）→ `autoUpdater.quitAndInstall(true, true)`；Windows 沿用 `autoUpdater.installDirectory = dirname(app.getPath('exe'))`（适配自定义安装目录）。
  - `manual-required`：mac ad-hoc（或 Linux AppImage 不可写/无 APPIMAGE 环境、检测到无法自动安装时）只检查元数据/显示可用版本与更新说明，**不下载/不安装**；提供「前往下载页」→ `shell.openExternal('https://github.com/suj1e/odela-releases/releases/latest')`。
- Settings → 更新分区：当前版本 `v{appVersion}`（产品版本，不是 Electron 版本）；自动检查开关；手动检查；版本/更新说明摘要；进度（shadcn `Progress`）；重启安装（确认弹层）/重试/前往下载页；全部状态来自真实事件，不显示假进度/假成功。非侵入提示用 toast/设置入口小标/托盘菜单。
- 版本说明：打包携带 `CHANGELOG.md`（已有 extraResources）；仓库新增/复用 `parseChangelog` 读取（纯 main 逻辑，测试覆盖），不手写版本号。
- 托盘/关窗：`isQuitting` 标记供托盘 close-to-tray 逻辑让路（见 ADR-0028）。

### 平台差异

- **Windows（NSIS，未签名）**：可自动更新（SmartScreen 仍可能提示）。`quitAndInstall` 启动静默安装 → `scripts/nsis/installer.nsh` 的 `customCheckAppRunning` 按安装目录停止 `odela.exe`/`odelad.exe`/`odela-core.exe`/`relay.exe`（旧/新）后写文件 → 安装器启动新桌面；新桌面按既有 `daemon-launcher` 拉起新 `odelad`，启动对账用 hc labels/terminal.list 认领仍由 herdr-core 托管的 Bot 终端，`~/.odela` 数据保留；Bot 终端不因桌面/旧 daemon 重启而终止（hc server 独立托管）。安装后必须真机验证升级链路（含自定义安装目录、运行中 odelad、NSIS 静默升级）。
- **macOS（ad-hoc，`identity: "-"`，未公证）**：`canInstallUpdates()` 用 `/usr/bin/codesign -dv --verbose=4 app.getPath('exe')` 检查 `Authority=Developer ID Application`；不满足则 `manual=true`：允许 `autoUpdater.checkForUpdates()` 获取版本/说明（`autoDownload=false`），发现更新后状态 `manual-required`，不调用 `downloadUpdate`/`quitAndInstall`，只提供「前往下载页」；`latest-mac.yml` 与 mac `zip` 仍生成上传（供检查/未来签名版使用）。正式自动安装需后续引入 Developer ID 签名+公证（另 ADR/secret 变更，不在本轮）。
- **Linux（AppImage，未签名）**：electron-updater AppImage 更新要求以 AppImage 运行且 `process.env.APPIMAGE` 存在、文件所在目录可写；不满足或安装失败 → `manual-required`/error + 前往下载页；`latest-linux.yml` 随 Release 上传；不做 sudo/系统级替换。

### 发布资产与脚本（release worker 配合；本 ADR 不改 workflow）

- `scripts/package.mjs`：继续 `--publish never` 本地打包（配置了 `publish` 后应生成 `latest{,-mac,-linux}.yml`、`.blockmap`、mac zip；用实际产物验证）；收集/报告 updater 元数据文件；产物校验扩展：
  - Windows：`odela-<ver>-win-x64.exe`、`latest.yml`、对应 `.blockmap`；
  - macOS：dmg、`odela-<ver>-mac-arm64.zip`、`latest-mac.yml`（及生成的 blockmap 若有）；
  - Linux：AppImage、`latest-linux.yml`、对应 `.blockmap`；
  - 安装目录 `resources/app-update.yml` 存在且指向 `suj1e/odela-releases`（github provider）。
- `scripts/release-check.mjs`：删除 M1「禁止 electron-updater / publish / latest*.yml / blockmap / app-update.yml」断言，改为**要求并校验**：`electron-updater` 在 dependencies；`publish` 为 github `suj1e/odela-releases`；`differentialPackage: true`；mac 有 zip；`latest*.yml` 存在、版本 == package version、列出的安装包/资产存在且 sha512 与资产匹配（或至少文件名/大小匹配）；`app-update.yml` 存在且 provider/owner/repo 正确；`.blockmap` 存在；asar 允许生产 `node_modules/`（仅允许 `dependencies` 闭包，仍禁源码/测试/prototype/dev 依赖）；继续校验随包 odelad/odela `--version` 与 SHA256SUMS（SHA256SUMS 列人类下载资产+zip；updater 元数据/blockmap 一并列出或明确规则，release-check 自洽即可）。
- `.github/workflows/release.yml`（release worker 修改）：package 矩阵 artifact 上传清单加 `latest*.yml`、`*.blockmap`、mac `.zip`；publish 汇总复制安装包+zip+`latest*.yml`+blockmap 到 `suj1e/odela-releases` Release（`--latest` 保持，feed 取最新正式 Release）；发布前校验每平台资产齐全且版本一致；release notes 增加：首个带 updater 版本需从 0.1.74 手动安装一次、mac 自动安装限制/前往下载页、未签名提示。
- `RELEASE_TOKEN` 权限不变（`suj1e/odela` contents+PR write；`suj1e/odela-releases` contents write）；应用内 feed 为公开仓库，**不嵌入任何 token**；日志/notes 不打印 token。
- `docs/release.md` 同步：删除「0.1.74 不做自动更新」决定段，改为自动更新章节（feed、资产清单、平台限制、回滚发新 patch、版本规则）。
- 版本：`v0.1.74` tag 已冻结且未发布，**不移动/不删除 tag**；完整产品发布由 `prepare-release` 从最大 tag（v0.1.74）生成下一个 patch（`v0.1.75` 起）并按流程打 tag/发布；0.1.74 不含 updater，release notes 说明需手动安装首个含 updater 版本。

## 后果

- 变容易：官方更新链路、签名校验/回退、与 electron-builder 发布资产一致；Windows/Linux 自动更新可用；mac 有明确降级路径。
- 变难：desktop 增加生产依赖与 asar `node_modules`（release-check 需按生产依赖校验）；mac 正式自动安装仍需 Developer ID；GitHub provider 有匿名 API 限流；差分下载默认关闭（blockmap 生成但运行期不用，需旧事故背景）。
- 必须同步：`apps/desktop/package.json`、`electron-builder.yml`、`scripts/package.mjs`、`scripts/release-check.mjs`、`.github/workflows/release.yml`、`docs/release.md`、`docs/runbooks/`、`apps/desktop/README.md`、`docs/tech-design.md`/`docs/status.md`。

## 复审条件

- 引入 Apple Developer ID 签名与公证、或 Windows 代码签名：macOS 可恢复应用内安装，重审 `manual-required` 逻辑与 secrets。
- GitHub provider 匿名 API 限流/不可达成为真实问题：切 generic provider（`releases/latest/download/`）并做三平台下载验证。
- 确需差分下载：实现并验收两段式进度后，才能取消 `disableDifferentialDownload`。
- 支持应用商店/其他分发渠道或私有 feed：重新评估 updater/签名策略。
