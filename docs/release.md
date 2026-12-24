# 发布

> 适用于当前 odela（`apps/core` + `apps/cli` + `apps/desktop`）的 0.1.x 发布；0.1.74 为首个新结构版本，旧运行时/配置/数据不继承。
>
> **状态：v0.1.79 已发布（2026-12-24）。** Release：<https://github.com/suj1e/odela-releases/releases/tag/v0.1.79>（public 非 draft，11 资产：win `exe`+blockmap+`latest.yml`、mac `dmg`+`zip`+blockmaps+`latest-mac.yml`、linux `AppImage`+`latest-linux.yml`、`SHA256SUMS`；tag `v0.1.79`=`4a83525` → main `2086fca`）；含 #273 窗口关闭行为对齐与停用 herdr tabs 清理、#277 聊天头部居中/大头像/实时 Bot 状态、#278 移除 Drafting 输入指示、#276 skill persistent leader/sender/explorer 角色。v0.1.75/0.1.76/0.1.77/0.1.78 release 保留（v0.1.78：<https://github.com/suj1e/odela-releases/releases/tag/v0.1.78>；11 资产；tag `v0.1.78`=`69ae42bb`→main `7036cf8`；含 #269 `herdr-app` 专用 `odela bots` space（folder `~/odela-workspace`；#266 可选集成默认开启）；v0.1.77：<https://github.com/suj1e/odela-releases/releases/tag/v0.1.77>；11 资产；tag `v0.1.77`=`1c8ffe31`→main `f9255eb`；v0.1.76：<https://github.com/suj1e/odela-releases/releases/tag/v0.1.76>；11 资产；tag `v0.1.76`=`e556208`→main `7e87d3a`；v0.1.75：<https://github.com/suj1e/odela-releases/releases/tag/v0.1.75>；11 资产；tag `v0.1.75`=`8505f1c`→main `84b2cb5`）；旧 `v0.1.74` tag 冻结保留、无 release（不含 updater；v0.1.75/76/77/78 tag 未动）。0.1.74/0.1.73 用户需手动安装首个含 updater 版本（v0.1.75 起）一次，之后可应用内自动更新。

## 应用内自动更新（electron-updater）

启用应用内自动更新，更新源与公开下载都走 `suj1e/odela-releases`（GitHub Releases）：

- `apps/desktop/electron-builder.yml` 配置 `publish`（provider `github`、owner `suj1e`、repo `odela-releases`、`releaseType: release`）；打包生成 `latest*.yml`、`.blockmap` 与随包 `resources/app-update.yml`。
- 更新 feed（公开 Release 资产）：
  - Windows：`latest.yml` + `odela-<version>-win-x64.exe.blockmap`；
  - macOS：`latest-mac.yml` + `odela-<version>-mac-arm64.zip.blockmap` / `.dmg.blockmap`；
  - Linux：`latest-linux.yml`（AppImage 内嵌 blockmap，feed 中为 `blockMapSize`）。
- 桌面行为（ADR-0026 决策 #5）：启动后延迟 5s 自动检查（每 6h；`autoCheckUpdates` 默认开，可在 Settings 关闭）；可自动安装平台（Windows/Linux）发现新版本后静默下载（`autoDownload = !manualRequired`）→ 提示「已下载，重启安装」，**不强制重启**（`autoInstallOnAppQuit = false`）；不阻塞首屏/输入/滚动。macOS ad-hoc 等 `manualRequired` 平台不自动下载，直接进入 `manual-required` 显示「前往下载页」。Settings「更新」分区：当前版本、自动检查更新开关（`preferences.json` `autoCheckUpdates`）、手动检查、下载进度、重启安装、错误重试、`manual-required` 前往下载页；开发/未打包态 `disabled`。
- 主进程接入要求（desktop worker 落代码；exact patch）：
  - `apps/desktop/package.json`：新增 `"dependencies": { "electron-updater": "^6.8.11" }` 并更新 `pnpm-lock.yaml`（必须放 `dependencies`，electron-vite 会 externalize、electron-builder 才能把生产依赖打进 `app.asar` 的 `node_modules`；当前 `electron-builder.yml` 已不再排除生产 `node_modules`）。`release-check` 会校验 `dependencies` 包含 `electron-updater` 且生产依赖闭合（含传递依赖）都在 asar 的 `node_modules` 内。
  - main：`import { autoUpdater } from 'electron-updater'`，读取随包 `resources/app-update.yml`（provider github / owner `suj1e` / repo `odela-releases`）；设置 `autoUpdater.autoDownload = !manualRequired`（Windows/Linux `manualRequired=false` 自动静默下载；macOS ad-hoc 等 `manualRequired=true` 不自动下载）、`autoUpdater.autoInstallOnAppQuit = false`、`autoUpdater.disableDifferentialDownload = true`（所有平台；blockmap 仍生成上传供 feed 校验，运行期走完整下载）；Windows 另设 `autoUpdater.installDirectory = dirname(app.getPath("exe"))`；日志写 `userData/logs/updater.log`。
  - 暴露给 renderer 的状态（经 preload 窄 IPC，`UpdaterState`）：当前版本 `version`（`app.getVersion()`）、`status`（`disabled`/`idle`/`checking`/`not-available`/`available`/`downloading`/`downloaded`/`manual-required`/`error`；开发/未打包态为 `disabled`）、`availableVersion?`、`percent?`、`releaseNotes?`、`error?`、`manualRequired?`；动作：手动检查（`updater:check`）、开始下载（`updater:download`，`available`/`downloading` 时可调用）、重启安装（`updater:install` → `quitAndInstall(true, true)`，仅 `downloaded` 可调用）、前往下载页（`updater:open-download-page`，打开 `https://github.com/suj1e/odela-releases/releases/latest`）；下载进度事件 200ms 节流；错误映射为固定中文文案（不泄露主机路径）。
  - **macOS ad-hoc 签名限制**：当前 macOS 产物为 ad-hoc 签名、未公证；Squirrel.Mac 的 designated requirement 绑定 cdhash，无法用后续构建满足，`quitAndInstall` 可能失败。检测到新版本或安装失败时进入 `manual-required`：提供「前往下载页」打开 `https://github.com/suj1e/odela-releases/releases/latest` / 手动下载 dmg 覆盖安装，不调用/捕获 `quitAndInstall` 错误；接入 Developer ID 签名与公证后再恢复应用内安装。
  - **Windows / Linux**：产物未签名；Windows SmartScreen 可能提示。Linux AppImage 自动更新依赖以 AppImage 方式运行（需 `APPIMAGE` 环境）；开发态/解包运行不支持自更新，回退手动下载。
  - 旧版本迁移：0.1.74（未发布、无 updater）/ 0.1.73 用户需手动安装首个带 updater 的版本一次，之后才可应用内自动更新；release notes 必须写明。
- 不做签名/公证 secret 注入；不把 token 写进 app-update.yml、仓库或日志。

## 仓库与权限

| 仓库 | 可见性 | 职责 |
| --- | --- | --- |
| `suj1e/odela` | private | 源码、CI、构建、tag |
| `suj1e/odela-releases` | public | 安装包、updater feed（`latest*.yml`/blockmap）、`SHA256SUMS`、release notes |
| `suj1e/odela-website` | public | 下载页/文档站点 |

- 源码仓库不创建公开 Release；公开下载与自动更新 feed 只来自 `suj1e/odela-releases`。
- 两个仓库使用同一个 tag：`v0.1.N`。

## 版本规则

- 当前版本段：`0.1.x`；首个版本 `0.1.0`；之后每次正式发布递增 patch（`0.1.(N+1)`）。`0.2.0` 留给 breaking change，当前阶段不自动进入 `0.2`。
- 唯一版本源：`apps/desktop/package.json` 的 `version`；tag 必须严格等于 `v${version}`；`latest*.yml` 的 `version`/`path`/`sha512`/`size` 必须与产物一致。
- patch 只递增，不重用 tag/版本号；失败重试复用尚未发布的版本，已发布版本只往后加。
- Go 二进制版本由 `scripts/package.mjs` 通过 `-ldflags -X` 注入，不单独维护：
  - `odelad`：`-X main.version=<version>`，`odelad --version` 输出 `odelad <version>`；
  - `odela`：`-X github.com/suj1e/odela/apps/cli/internal/version.Version=<version>`，`odela --version` 输出 `odela <version>`，MCP `serverInfo.version` 同源。
- 桌面 `app.getVersion()` 来自 `apps/desktop/package.json`。

## 产物与安装包布局

| 平台 | 安装包 | electron-builder 目标 | updater 资产 |
| --- | --- | --- | --- |
| Windows x64 | `odela-<version>-win-x64.exe` | NSIS | `latest.yml`、`.exe.blockmap` |
| macOS arm64 | `odela-<version>-mac-arm64.dmg`、`odela-<version>-mac-arm64.zip` | dmg + zip | `latest-mac.yml`、`.dmg.blockmap`、`.zip.blockmap` |
| Linux x64 | `odela-<version>-linux-x64.AppImage` | AppImage | `latest-linux.yml`（AppImage 内嵌 blockmap） |

每个平台产物都随带：

- `resources/bin/odelad(.exe)`：daemon（`apps/core/cmd/odelad`）；
- `resources/bin/odela(.exe)`：CLI 与 `odela mcp`（`apps/cli/cmd/odela`）；
- `resources/app.asar`：`out/**`、`package.json` 与生产依赖 `node_modules`（`electron-updater` 等）；不含 `src/`、测试/smoke 残留、原型或 devDependencies；
- `resources/app-update.yml`：electron-builder 根据 `publish` 生成的更新源配置（provider github / owner `suj1e` / repo `odela-releases`）；
- `resources/skill/odela/SKILL.md`：随包内置的 odela Bot 行为 skill（`scripts/package.mjs` 从仓库 `apps/cli/skill/odela/SKILL.md` 暂存并经 extraResources 放入；`release-check` 校验存在且内容/哈希与仓库源一致）；
- `resources/icon.ico`、`resources/icon-linux.png`、`resources/CHANGELOG.md`：沿用旧 odela 图标资源，供桌面 main 从 `resourcesPath` 读取窗口/运行时图标（`apps/desktop/src/main/app-icon.ts`）。

打包图标沿用旧 `main` 的 `apps/desktop/resources/` 资源，不换新图标：macOS 用 `icon.icon`（Icon Composer，需 Xcode 26；CI 用 `macos-26-intel` x64 runner 交叉构建 arm64 dmg；`dmg.title: odela`、ad-hoc `identity: "-"`），Windows 用 `icon.ico`（同时用于 exe 与 NSIS 安装器/快捷方式图标），Linux 用 `icon-linux.png`；`directories.buildResources` 指向 `resources`。

桌面 main 查找 daemon 的约定（`apps/desktop/src/main/daemon-launcher.ts`）：打包后先查 `process.resourcesPath/bin/odelad(.exe)`（即 `resources/bin/`），再查应用可执行文件同目录，最后查 `PATH`。开发态未打包时查可执行文件同目录与 `PATH`。

安装目录不包含：测试文件、dev mock、源码、原型或 devDependencies。

## 签名现状

- macOS：ad-hoc 签名，未公证；首次打开需在「系统设置 → 隐私与安全性」允许；当前无法用 Squirrel.Mac 应用内安装更新（见上）。
- Windows / Linux：未签名；Windows SmartScreen 会提示。
- 不引入签名/公证 secret；不打印任何密钥。后续接入 Developer ID + 公证后再恢复 macOS 应用内安装。

## 自动化流程

### 1. `ci`

`.github/workflows/ci.yml`，PR 与 push `main` 触发：

- pnpm 版本与 `apps/desktop/package.json` 的 `packageManager` 对齐（当前 `pnpm@11.29.1`）；
- 安装 desktop 依赖（`pnpm --dir apps/desktop install --frozen-lockfile`）；
- 运行唯一门禁 `just check` 与 `just build`。

### 2. `prepare-release`

`.github/workflows/prepare-release.yml`，手动 `workflow_dispatch`：

1. 读取远程最大的 `v0.1.N`，计算 `0.1.(N+1)`；
2. 更新 `apps/desktop/package.json` 的 `version` 与 `CHANGELOG.md`（插入新版本小节）；
3. 创建 `release/v0.1.(N+1)` 分支和 PR（用 `RELEASE_TOKEN`）。

远程没有任何 `v0.1.x` tag 时该 workflow 失败；首个 `0.1.0` 由 `tag-release` 在首次 main CI 成功后创建。

### 3. `tag-release`

`.github/workflows/tag-release.yml`，由 `main` 的 `ci` 成功后触发：

1. 读取 checkout commit 的 `apps/desktop/package.json` 版本；
2. 若 `v${version}` 不存在且版本大于最新 `v0.1.*` tag，创建 annotated tag；
3. 用 `RELEASE_TOKEN` push tag，触发 `release`。

### 4. `release`

`.github/workflows/release.yml`，仅 `v0.1.*` tag 触发：

1. `validate`：校验 tag `v0.1.N` 等于 `apps/desktop/package.json` 的 `version`，且版本符合 `0.1.N`；
2. `check`：Ubuntu 上跑 `just check`（完整门禁）；
3. `package`：三平台矩阵（`windows-latest` / `macos-26-intel`（x64 runner 构建 darwin/arm64）/ `ubuntu-latest`）分别执行
   - `node scripts/package.mjs --platform <goos/arch>`
   - `node scripts/release-check.mjs --platform <goos/arch>`
   - 上传安装包、`latest*.yml`、`blockmap` 与平台校验和（`SHA256SUMS-<artifact>`）；
4. `publish`：汇总三平台安装包、updater feed/blockmap，重新生成统一 `SHA256SUMS`，用 `RELEASE_TOKEN` 在 `suj1e/odela-releases` 创建/更新 `v0.1.N` 公开 Release 并上传全部资产。直接公开，不做 draft；release notes 从 `CHANGELOG.md` 对应小节生成并附带安装要求/升级提示/自动更新说明。

Package 与 publish 全部成功才会产生公开 Release；`publish` 失败时修复后可重跑同一 tag/版本（已存在 Release 时 `--clobber` 覆盖资产并更新 notes）。

## 必需的 secret

在 `suj1e/odela` 的 Actions secrets 配置：

```txt
RELEASE_TOKEN
```

fine-grained PAT 或 GitHub App，至少需要：

- `suj1e/odela`：contents write（prepare-release 推分支；tag-release 推 tag）、pull requests write（prepare-release 开 PR）
- `suj1e/odela-releases`：contents write（创建/更新 Release、上传安装包与 updater feed/blockmap 资产）

不要把 token 写进仓库、release notes 或日志。没有该 secret 时，prepare/tag/publish 都会明确失败。

## 本地验证

```bash
just check
just build
just package -- --platform windows/amd64
just release-check -- --platform windows/amd64
```

只需本机工具链（Go 1.27.4、Node 22.12+、pnpm 11）；也可直接运行 `node scripts/package.mjs --platform ...` 与 `node scripts/release-check.mjs --platform ...`。打包前确保已安装 desktop 依赖：`pnpm --dir apps/desktop install --frozen-lockfile`（或给 `package.mjs` 加 `--install`）。

`package.mjs` 做的事：

1. 读 `apps/desktop/package.json` 版本；
2. `CGO_ENABLED=0 GOOS/GOARCH go build -trimpath -ldflags "-s -w -X ..."` 构建 `odelad`、`odela` 到 `build/bin/<goos>-<arch>/`，清理旧文件，按平台检查 `.exe` 后缀，并执行 `--version` 校验；
3. 暂存二进制到 `apps/desktop/build/bin/`，`pnpm --dir apps/desktop run build`，调用 electron-builder 输出到 `build/desktop/`（含安装包、`latest*.yml`、blockmap 与随包 `app-update.yml`）；
4. 校验安装目录内 `resources/bin` 的二进制与 `--version`、`app.asar`、`app-update.yml`，校验安装包与 `latest*.yml`/blockmap 一致性，写覆盖全部发布资产的 `build/desktop/SHA256SUMS`。

`scripts/updater-feed.mjs` 统一解析/校验 `latest*.yml` 与 blockmap（版本、path、每个文件的 sha512/size、Windows/macOS sidecar blockmap、Linux `blockMapSize`）。

`release-check.mjs` 检查：

- `apps/desktop/package.json` 版本（`0.1.N`、`dependencies` 必须包含 `electron-updater`）；CI 中 `GITHUB_REF` tag 等于 `v${version}`；
- `electron-builder.yml`：`appId`/`productName`、`extraResources` 到 `bin`、三平台目标（mac dmg+zip）、`publish` 指向 `suj1e/odela-releases`、`nsis.include`、`npmRebuild: false`、`asar: true`、未排除生产 `node_modules`；
- `scripts/nsis/installer.nsh` 覆盖旧/新进程名且按可执行文件路径过滤；
- 预期安装包/zip、`latest.yml`/`latest-mac.yml`/`latest-linux.yml`、blockmap 存在且非空；feed 版本/path/sha512/size 与产物一致；`SHA256SUMS` 覆盖全部发布资产且校验值一致；
- `resources/bin/odelad(.exe)` 与 `resources/bin/odela(.exe)` 存在且可执行 `--version` 等于包版本（跨架构主机跳过执行并给出警告）；
- `resources/app-update.yml` 指向 `suj1e/odela-releases`；
- `resources/skill/odela/SKILL.md` 存在且与仓库 `apps/cli/skill/odela/SKILL.md` 内容一致；
- `app.asar` 含 `out/main/index.js`、`out/preload/index.js`、`package.json`；生产依赖 `dependencies` 及传递依赖闭合在 `app.asar/node_modules` 内（必须含 `node_modules/electron-updater/package.json`）；不含 `out/smoke/`、应用 `src/`、测试文件。

## 旧 0.1.73 升级说明

M1 明确不保留旧 odela 运行时、旧配置或兼容 shim；0.1.74 不迁移 0.1.73 数据。

- 首个带应用内自动更新的版本：旧版本（含 0.1.74 / 0.1.73）需手动安装本版本一次，之后才可通过应用内更新升级。
- 升级前建议：退出旧 odela 桌面与进程，备份数据目录 `~/.odela`（Windows 为 `%USERPROFILE%\.odela`）和 `~/odela-workspace`；需要干净环境时先卸载旧版（卸载不删除用户数据）。
- Windows NSIS 安装器在写入文件前，会按安装目录（`$INSTDIR` 与注册表记录的 odela 安装目录）停止位于这些目录内的 `odela.exe`、`odela-core.exe`、`relay.exe`、`odelad.exe`；只按「允许的进程名 + 可执行文件路径位于安装目录内」匹配，不按映像名全局杀进程，避免误杀无关进程。卸载前同样先停止这些进程。
- 新 daemon 的 `EnsureConfig` 遇到损坏/不兼容的旧 `config.json` 会明确报错并给出路径，不会自动删除数据；按错误提示备份或清理后重试。
- 发布 notes 必须包含上述升级提示与备份建议。

## 回滚

- 不移动、不删除已发布 tag；不重用版本号。
- 仅 release notes/资产缺失或页面有误：直接修复 `suj1e/odela-releases` 的 Release 页面/补齐资产（含 `latest*.yml`/blockmap 与 `SHA256SUMS`），再发下一个 patch。
- 代码或产物问题：修复后按流程发新的 `0.1.(N+1)`，不覆盖已发布版本号；不要通过修改 `latest*.yml` 把客户端指回旧版本（客户端不会自动降级）。
- 自动更新 feed 资产损坏/版本不匹配：修复 `suj1e/odela-releases` 的 Release 资产与 `latest*.yml`，必要时发布 hotfix `0.1.(N+1)`；离线/受限用户可手动下载 dmg/exe/AppImage 覆盖安装。
- CI 失败不产生公开 Release；publish 失败可修复后重跑同一未发布/未完成 tag。
- 桌面/CLI/daemon 回滚：安装上一个可用版本安装包；M1 无迁移/兼容 shim，回滚前备份 `~/.odela`，确认旧版本能读当前数据。
- 具体步骤见 [`runbooks/rollback.md`](runbooks/rollback.md)。
