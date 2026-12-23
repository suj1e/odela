# 发布

> 状态：旧 v0.1.x 发布流程记录，T0 保留；新 odela 结构的发布流程后续按计划更新。

## 发布链

| 仓库 | 可见性 | 职责 |
| --- | --- | --- |
| `suj1e/odela` | private | 源码、CI、构建、tag |
| `suj1e/odela-releases` | public | 安装包、更新元数据、release notes、校验值 |
| `suj1e/odela-website` | public | Astro + Starlight 站点、下载页 |

- 源码仓库不创建公开 Release；公开下载只来自 `suj1e/odela-releases`。
- 两个仓库使用同一个 tag：`v0.1.N`。
- macOS / Windows / Linux 产物都由 `.github/workflows/release.yml` 对应 runner 打包并汇总发布。

## 版本规则

- 当前版本段：`0.1.x`
- 首个版本：`0.1.0`
- 后续每次正式发布：`0.1.1`、`0.1.2`……`0.1.1523`
- `0.2.0` 留给 breaking change；当前阶段不自动进入 `0.2`
- patch 只递增，不重用 tag；失败重试复用未发布的版本，已发布版本只往后加
- `apps/desktop/package.json` 是版本源；tag 必须等于 `v${version}`
- CLI 的 `main.version` 由 `scripts/package.mjs` 注入，不单独维护

## 自动化流程

### 1. prepare-release

`.github/workflows/prepare-release.yml`，手动触发：

1. 读取远程最大的 `v0.1.N`
2. 计算 `0.1.(N+1)`
3. 更新 `apps/desktop/package.json` 和 `CHANGELOG.md`
4. 创建 `release/v0.1.N+1` 分支和 PR

没有任何 `v0.1.x` tag 时该 workflow 会失败；首个 `0.1.0` 由 tag-release 在首次 main CI 成功后创建。

### 2. tag-release

`.github/workflows/tag-release.yml`，由 main 的 CI 成功后触发：

1. 读取 checkout commit 的 package version
2. 如果 `v${version}` 不存在且版本大于最新 tag，创建 annotated tag
3. 用 `RELEASE_TOKEN` push tag

push tag 会触发 release workflow。

### 3. release

`.github/workflows/release.yml`，仅 `v0.1.*` tag 触发：

1. validate：tag 与 package version 严格一致
2. check：Ubuntu 上跑一次 `just check`
3. package：macOS arm64、Windows x64、Linux x64 各自执行
   - `just package -- --platform <goos/arch>`
   - `just release-check -- --platform <goos/arch>`
   - 上传安装包、`.blockmap`、`latest*.yml`、平台校验和
4. publish：
   - 合并所有平台产物
   - 生成统一 `SHA256SUMS`
   - 直接公开创建/更新 `suj1e/odela-releases` 的 `v0.1.N` Release
   - 上传安装包和 updater feed

release 直接公开，不做 draft。发布前质量门禁由 `just check`、`release-check` 和 main CI 保证。

## 必需的 secret

在 `suj1e/odela` 的 Actions secrets 中配置：

```txt
RELEASE_TOKEN
```

建议使用 fine-grained PAT 或 GitHub App，至少需要：

- `suj1e/odela`：contents write、pull requests write（prepare-release 建分支/PR；tag-release 推 tag）
- `suj1e/odela-releases`：contents write（release、assets、tag）

不要把 token 写进仓库、release notes 或日志。没有该 secret 时，prepare/tag/publish 都会明确失败。

## 更新

- `electron-builder.yml` 的 `publish` 指向 `suj1e/odela-releases`。
- 每个 release 包含 `latest.yml` / `latest-mac.yml` / `latest-linux.yml`。
- 应用启动 5 秒后自动检查更新；发现新版本时 toast 提供「下载」，下载完成后 toast 提供「重启安装」。
- 安装前桌面会停止 core 与 relay 并等待进程退出，避免安装器无法覆盖运行中的 `resources/bin/*.exe`；安装后 core 从新安装包重新启动，session 通过 native 文件恢复。Windows 安装器也会在写入文件前结束 `odela-core.exe` / `relay.exe`，覆盖从 0.1.47 升级的情况。
- Windows/Linux 关闭差分下载，更新只走一次完整下载；进度不会在接近 100% 后归零。日志写入 `%APPDATA%/odela/logs/updater.log`。
- Settings → 更新仍保留手动检查；只有支持应用内安装的构建才显示下载/安装入口。
- 当前 macOS 产物为 ad-hoc 签名、未公证。ad-hoc 签名的 designated requirement 绑定当前 cdhash，Squirrel.Mac 无法用后续构建满足它；因此 macOS 检测到新版本时只提供「前往下载页」，不会下载或调用 `quitAndInstall`。接入 Developer ID Application 签名后才会恢复应用内安装。
- Windows/Linux 产物未签名，SmartScreen 会警告。

## 验证

```bash
just check
just package -- --platform windows/amd64
just release-check -- --platform windows/amd64
```

`release-check` 现在还会检查：

- `publish` 指向公开 release 仓库
- `latest*.yml` 存在且版本匹配
- 包内 `resources/app-update.yml` 指向 `suj1e/odela-releases`

## 回滚

- 不移动、不删除已发布 tag。
- 修复后发新的 `0.1.N+1`。
- 如果 release 页面有误但没有可用产物，先修复 release notes/asset，再发后续 patch；不重用版本号。
