# 0028 头像=颜色+5 blob 图案、改名仅显示名、桌面偏好归 desktop 本地

- 日期：2026-12-23
- 状态：已采纳（产品/UX 起草；字段/存储细节随契约 PR 由 architect 复核）
- 关联：[`plans/odela-full-product-plan.md`](../plans/odela-full-product-plan.md) §3.3、§3.5、§7.1 决策 #1/#2/#3/#7

## 背景

M2 需要：头像选择、Bot 新建/编辑体验、托盘/关窗/通知/更新开关等桌面偏好、未读游标。要避免：把仅桌面行为塞进 daemon 全局配置、改名导致目录/hc 终端不一致、头像上传引入图片处理/存储复杂度。

## 选项

1. **头像=8 色 + 5 个 blob 图案（`avatar.shape: 0..4`）**：复用现有 `BlobAvatar` 视觉；无图片上传/裁剪/存储；契约与 UI 简单；旧数据无字段时由 id 派生保持稳定。
2. **头像=上传自定义图片**：表达力强；需图片选择/裁剪/压缩/存储/读取契约/安全隐患，工作量与风险大。
3. **改名=仅改 `meta.name`（显示名/引用名）**：不搬 workspace 目录、不重启/不改 hc 终端名；UI 明示目录不变；名字仍合法且唯一、冲突 `-32602`；引用解析保持 id 优先/name 兜底。
4. **改名=同步重命名 workspace 目录 + 重启 hc 终端**：语义一致；但需停/起终端、迁移目录、失败回滚，风险高、打扰正在干活的 Bot。
5. **桌面偏好（通知开关、自动检查更新、关窗行为、快捷键）放 daemon `config.json`**：跨客户端理论一致；但 daemon `config.get` 现有形状稳定、这些偏好是 per-desktop/per-install（更新器、托盘、快捷键、窗口），且需扩 `config.update` RPC 与并发/同步语义。
6. **桌面偏好放 desktop main 本地 `userData/preferences.json`**：与 Electron 能力同层（Tray/Notification/globalShortcut/autoUpdater/loginItem），无 daemon 契约变更；单机单用户足够；daemon `config.json` 只保留全局 Bot 行为项（`default_agent`）。

## 结论

- 头像选 **1**（8 色 + 5 blob 图案；`bots.suggest/create/update` 带 `avatar: {shape}`；不做自定义图片上传，列后续）。
- 改名选 **3**（仅 `meta.name`；id/workspace/hc 终端不变，编辑弹窗明示；名字合法唯一，冲突 `-32602`；引用解析 id 优先/name 兜底）。
- 桌面偏好选 **6**（通知开关、自动检查更新开关、关窗行为 `closeToTray`/`quitOnClose`、快捷键、开机自启[若做] 放 `userData/preferences.json`；daemon `config.json` 不扩通知/更新/窗口字段；未读游标属 daemon 数据面，存 `meta.json` 或 `read.json` 由 architect 在未读契约 PR 定）。
- 关窗行为（决策 #1）：默认关闭主窗口最小化到托盘；Settings「关闭窗口时退出 odela」默认关；Linux 无托盘时降级为关窗退出。

## 复审条件

- 用户要求自定义头像图片/多桌面偏好同步；出现多设备/多用户共享同 daemon 且需要一致偏好时，再评估迁入 daemon 配置。
- 改名需要与 workspace 目录名严格一致（例如 CLI 直接暴露目录约定）时重审改名语义。

## 后果

- 变容易：头像/编辑/托盘/更新设置实现简单、无迁移；旧数据兼容；不改 daemon config 契约主体。
- 变难：改名后显示名与目录名可能不同（UI/文档必须明示，CLI 以 id/name 解析而非目录猜测）；桌面偏好不跨机器同步（单机可接受）。
- 必须同步：`contracts/`（`Bot.avatar`、`bots.suggest/create/update`、事件 `bot.updated`、未读）、`apps/core`、`apps/desktop`（BlobAvatar/新建/编辑/设置/托盘）、`docs/plans/odela-full-product-plan.md`、`docs/tech-design.md`、`docs/scope.md`；`contracts` 与实现同 PR。
