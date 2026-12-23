# 发布

> 适用于当前 odela（`apps/core` + `apps/cli` + `apps/desktop`）的 0.1.x 发布；0.1.74 为首个新结构版本，旧运行时/配置/数据不继承。
>
> **状态：0.1.74 发布暂停。** `v0.1.74` tag 已冻结在旧 main、尚未发布；等本轮 R2 体验补齐 + R2-U 自动更新 + R3 验收固化完成后再处理（不移动/删除 tag、不重用版本号；发布流程暂缓）。

## 决定：0.1.74 不做应用内自动更新

- 0.1.74 不配置 electron-builder `publish`，不生成/上传 `latest*.yml`、`.blockmap` 或 `app-update.yml`，应用内不检查/下载更新。
- 公开下载只走 `suj1e/odela-releases` 的 GitHub Release 资产：三平台安装包 + `SHA256SUMS`。
- 自动更新、更新通知与下载页联动按 ADR-0026 在本轮 R2-U 实施；届时同步修改本页与 `electron-builder.yml`（0.1.74 本身仍不配置 publish/updater feed）。

## 仓库与权限

| 仓库 | 可见性 | 职责 |
| --- | --- | --- |
| `suj1e/odela` | private | 源码、CI、构建、tag |
| `suj1e/odela-releases` | public | 安装包、`SHA256SUMS`、release notes |
| `suj1e/odela-website` | public | 下载页/文档站点 |

- 源码仓库不创建公开 Release；公开下载只来自 `suj1e/odela-releases`。
- 两个仓库使用同一个 tag：`v0.1.N`。

## 版本规则

- 当前版本段：`0.1.x`；首个版本 `0.1.0`；之后每次正式发布递增 patch（`0.1.(N+1)`）。`0.2.0` 留给 breaking change，当前阶段不自动进入 `0.2`。
- 唯一版本源：`apps/desktop/package.json` 的 `version`；tag 必须严格等于 `v${version}`。
- patch 只递增，不重用 tag/版本号；失败重试复用尚未发布的版本，已发布版本只往后加。
- Go 二进制版本由 `scripts/package.mjs` 通过 `-ldflags -X` 注入，不单独维护：
  - `odelad`：`-X main.version=<version>`，`odelad --version` 输出 `odelad <version>`；
  - `odela`：`-X github.com/suj1e/odela/apps/cli/internal/version.Version=<version>`，`odela --version` 输出 `odela <version>`，MCP `serverInfo.version` 同源。
- 桌面 `app.getVersion()` 来自 `apps/desktop/package.json`。

## 产物与安装包布局

| 平台 | 安装包 | electron-builder 目标 |
| --- | --- | --- |
| Windows x64 | `odela-<version>-win-x64.exe` | NSIS |
| macOS arm64 | `odela-<version>-mac-arm64.dmg` | dmg |
| Linux x64 | `odela-<version>-linux-x64.AppImage` | AppImage |

每个平台产物都随带：

- `resources/bin/odelad(.exe)`：daemon（`apps/core/cmd/odelad`）；
- `resources/bin/odela(.exe)`：CLI 与 `odela mcp`（`apps/cli/cmd/odela`）；
- `resources/app.asar`：只包含 `out/**` 与 `package.json`，不含 `src/`、测试、`node_modules`；
- `resources/icon.ico`、`resources/icon-linux.png`、`resources/CHANGELOG.md`：沿用旧 odela 图标资源，供桌面 main 从 `resourcesPath` 读取窗口/运行时图标（`apps/desktop/src/main/app-icon.ts`）。

打包图标沿用旧 `main` 的 `apps/desktop/resources/` 资源，不换新图标：macOS 用 `icon.icon`（Icon Composer，需 Xcode 26；CI 用 `macos-26-intel` x64 runner 交叉构建 arm64 dmg；`dmg.title: odela`、ad-hoc `identity: "-"`），Windows 用 `icon.ico`（同时用于 exe 与 NSIS 安装器/快捷方式图标），Linux 用 `icon-linux.png`；`directories.buildResources` 指向 `resources`。

桌面 main 查找 daemon 的约定（`apps/desktop/src/main/daemon-launcher.ts`）：打包后先查 `process.resourcesPath/bin/odelad(.exe)`（即 `resources/bin/`），再查应用可执行文件同目录，最后查 `PATH`。开发态未打包时查可执行文件同目录与 `PATH`。

安装目录不包含：测试文件、dev mock、源码、`node_modules`。

## 签名现状

- macOS：ad-hoc 签名，未公证；首次打开需在「系统设置 → 隐私与安全性」允许。
- Windows / Linux：未签名；Windows SmartScreen 会提示。
- 不引入签名/公证 secret；不打印任何密钥。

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
   - 上传安装包与平台校验和（`SHA256SUMS-<artifact>`）；
4. `publish`：汇总三平台安装包，重新生成统一 `SHA256SUMS`，用 `RELEASE_TOKEN` 在 `suj1e/odela-releases` 创建/更新 `v0.1.N` 公开 Release 并上传资产。直接公开，不做 draft；release notes 从 `CHANGELOG.md` 对应小节生成并附带安装要求/升级提示。

Package 与 publish 全部成功才会产生公开 Release；`publish` 失败时修复后可重跑同一 tag/版本（已存在 Release 时 `--clobber` 覆盖资产并更新 notes）。

## 必需的 secret

在 `suj1e/odela` 的 Actions secrets 配置：

```txt
RELEASE_TOKEN
```

fine-grained PAT 或 GitHub App，至少需要：

- `suj1e/odela`：contents write（prepare-release 推分支；tag-release 推 tag）、pull requests write（prepare-release 开 PR）
- `suj1e/odela-releases`：contents write（创建/更新 Release 与上传资产）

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
3. 暂存二进制到 `apps/desktop/build/bin/`，`pnpm --dir apps/desktop run build`，调用 electron-builder 输出到 `build/desktop/`；
4. 校验安装目录内 `resources/bin` 的二进制与 `--version`、`app.asar` 存在，写 `build/desktop/SHA256SUMS`。

`release-check.mjs` 检查：

- `apps/desktop/package.json` 版本（`0.1.N`、无 `electron-updater`）；CI 中 `GITHUB_REF` tag 等于 `v${version}`；
- `electron-builder.yml`：`appId`/`productName`、`extraResources` 到 `bin`、三平台目标、`nsis.include`、`npmRebuild: false`、`asar: true`、无 `publish`/updater 配置；
- `scripts/nsis/installer.nsh` 覆盖旧/新进程名且按可执行文件路径过滤；
- 预期安装包存在且非空；`SHA256SUMS` 覆盖全部产物且校验值一致；无 `latest*.yml`/`.blockmap`/`app-update.yml`；
- `resources/bin/odelad(.exe)` 与 `resources/bin/odela(.exe)` 存在且可执行 `--version` 等于包版本（跨架构主机跳过执行并给出警告）；
- `app.asar` 含 `out/main/index.js`、`out/preload/index.js`、`package.json`，且不含 `node_modules/`、`src/`、测试文件。

## 旧 0.1.73 升级说明

M1 明确不保留旧 odela 运行时、旧配置或兼容 shim；0.1.74 不迁移 0.1.73 数据。

- 升级前建议：退出旧 odela 桌面与进程，备份数据目录 `~/.odela`（Windows 为 `%USERPROFILE%\.odela`）和 `~/odela-workspace`；需要干净环境时先卸载旧版（卸载不删除用户数据）。
- Windows NSIS 安装器在写入文件前，会按安装目录（`$INSTDIR` 与注册表记录的 odela 安装目录）停止位于这些目录内的 `odela.exe`、`odela-core.exe`、`relay.exe`、`odelad.exe`；只按「允许的进程名 + 可执行文件路径位于安装目录内」匹配，不按映像名全局杀进程，避免误杀无关进程。卸载前同样先停止这些进程。
- 新 daemon 的 `EnsureConfig` 遇到损坏/不兼容的旧 `config.json` 会明确报错并给出路径，不会自动删除数据；按错误提示备份或清理后重试。
- 发布 notes 必须包含上述升级提示与备份建议。

## 回滚

- 不移动、不删除已发布 tag；不重用版本号。
- 仅 release notes/资产缺失或页面有误：直接修复 `suj1e/odela-releases` 的 Release 页面/补齐资产，再发下一个 patch。
- 代码或产物问题：修复后按流程发新的 `0.1.(N+1)`，不覆盖已发布版本号。
- CI 失败不产生公开 Release；publish 失败可修复后重跑同一未发布/未完成 tag。
- 桌面/CLI/daemon 回滚：安装上一个可用版本安装包；M1 无迁移/兼容 shim，回滚前备份 `~/.odela`，确认旧版本能读当前数据。
- 具体步骤见 [`runbooks/rollback.md`](runbooks/rollback.md)。
