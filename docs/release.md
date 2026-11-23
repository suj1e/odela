# 发布记录

## 发布链

| 仓库 | 可见性 | 职责 |
| --- | --- | --- |
| `suj1e/odela` | private | 源码、构建、打包、测试 |
| `suj1e/odela-releases` | public | 安装包、release notes、校验值、LICENSE/NOTICE |
| `suj1e/odela-website` | public | Astro + Starlight 站点、下载页、GitHub Pages |

- 公开仓库只收产物，不 checkout 私有源码、不跑构建。
- 私有仓库用 fine-grained PAT 或 GitHub App，只授予 `odela-releases` 的 contents:write。
- 版本 tag 在私有仓库与公开 release 保持一致；下载 URL 使用 `odela-releases`。
- 源码以后公开也不迁移下载地址；发布链保持不变。

## 规则

- M1 发未签名安装包：macOS / Windows / Linux 可下载、可安装、可运行。
- 界面默认中文；License Apache-2.0；遥测默认关，崩溃报告 opt-in。
- 更新使用 MyGo native updater；应用检查已签名的更新清单并验签安装。M1 不再声称“不做自动更新”。
- 更新签名密钥与操作系统代码签名是两套机制：M1 不做后者，但必须生成、备份并保护 MyGo 更新私钥。
- 更新构建：`MYGO_UPDATER_PRIVATE_KEY="$(cat <path>/mygo-update.key)" just package --platform <platform>`；发布时把安装包、更新归档、`update-<platform>.json` 和 `install.ps1` 一起上传到 `odela-releases`。
- 首次安装仍可能触发 macOS Gatekeeper / Windows SmartScreen；这是操作系统安装签名问题，不是更新签名问题。
- tag 等于版本号；版本号只在发布 PR 改。
- tag 所在 commit 的 CI 全绿才发。
- 产物与校验值齐全；冒烟通过才对外。

## 记录

| 版本 | 日期 | 内容 | 证据 |
| --- | --- | --- | --- |
| — | — | 尚未发布 | — |
