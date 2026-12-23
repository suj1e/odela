# 回滚

新 odela（0.1.x）的撤回/恢复步骤；通用规则见 [`../release.md`](../release.md) 的「回滚」。

## 原则

- 不移动、不删除已发布 tag；不重用版本号。
- 已发布版本发现代码或产物问题时，修复后发新的 `0.1.(N+1)`。
- 仅 release notes/资产缺失等页面问题：修复 `suj1e/odela-releases` 的 Release（可重跑 `release` 的 publish job 或手工覆盖资产），不重发版本。
- 回滚可能丢数据；操作前先备份。

## 1. 撤回/替换公开资产

仅在 tag 已存在、Release 资产（安装包、`latest*.yml`/blockmap 或 `SHA256SUMS`）错误且需要立即替换时：

```bash
# 需要 suj1e/odela-releases contents write 权限
gh release view v0.1.N --repo suj1e/odela-releases
# 重跑 release workflow（同一 tag）会 --clobber 覆盖资产并更新 notes；
# 或手工下载修正后的产物与 SHA256SUMS 后：
gh release upload v0.1.N <files...> --repo suj1e/odela-releases --clobber
gh release edit v0.1.N --repo suj1e/odela-releases --notes-file release-notes.md --latest
```

不得删除 tag 或把同一版本号指向不同提交；若源码/产物有缺陷，走下一个 patch。

- updater feed 规则：不要修改 `latest*.yml` 把客户端指向旧版本（electron-updater 不会自动降级）；若某个平台 feed/blockmap 损坏，修复该 Release 的同版本资产并重算 `SHA256SUMS`，或直接发布 `0.1.(N+1)` hotfix。
- macOS 当前 ad-hoc 签名不提供应用内安装，发布页/download 链接必须保持可用作为手动更新 fallback；Windows/Linux 更新失败时也以手动下载安装包为准。

## 2. 用户侧回滚到上一版本

1. 退出 odela 桌面，并结束仍在运行的 daemon/CLI（Windows 升级安装器会在安装前按安装目录停止 `odela.exe` / `odelad.exe`）。
2. 备份数据与 workspace：
   - 数据：`~/.odela`（Windows：`%USERPROFILE%\.odela`）
   - workspace：`~/odela-workspace`
3. 从 `suj1e/odela-releases` 的对应 tag 下载上一版本安装包（macOS 用 dmg；Windows 用 exe；Linux 用 AppImage），校验 `SHA256SUMS` 后手动覆盖安装（自动更新不会降级到旧版本）。
4. 启动桌面确认 daemon/CLI 可用；若旧版本读不了当前数据（M1 无兼容 shim），用步骤 2 的备份恢复或按全新数据启动。卸载/覆盖安装不会自动删除 `~/.odela` 与 `~/odela-workspace`。
5. 若回滚源于坏更新：记录应用内更新状态/版本、桌面 updater 日志与 `latest*.yml` 版本；发布 hotfix 前不要删除旧 Release 资产。

## 3. 失败发布处置

- `validate`/`check`/`package`/`release-check` 失败：不会创建公开 Release，修复代码后重新走 prepare-release/tag-release 或重跑同一 tag 的 CI。
- `publish` 失败：修复原因（常见为 `RELEASE_TOKEN` 缺失/权限不足）后重跑同一 tag 的 `release`；已创建 Release 时脚本用 `--clobber` 更新资产与 notes。
- tag 已推送但未发布成功：保留 tag，不删除；修复后重跑同一 tag 的 release workflow。
- 自动更新故障（feed 404、版本不匹配、blockmap 校验失败、macOS 无法安装、Windows SmartScreen/SmartScreen 拦截）：先手动下载安装包恢复用户，再修复/重发 patch；不改已发布 tag，不把 feed 指回旧版本。
