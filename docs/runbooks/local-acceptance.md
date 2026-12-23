# 本地验收（M1）

> 状态：旧产品 M1 验收记录，T0 保留；新 odela M1 验收见 `docs/plans/refactor-product-requirements.md`。

发布前由本人按本页操作；没有本页证据不发布。

## 环境

- macOS 12+ / Windows 10+ / Linux；源码构建需要 Go 1.27.4、Node 22.12+、pnpm 11，安装包验收不需要工具链。
- App：安装后的 odela 应用（macOS 在 `/Applications`，Windows 在 `%LOCALAPPDATA%`，Linux 用安装包给出的路径）
- CLI：安装器放入 `PATH` 的 `odela`；用 `command -v odela` 确认
- 数据：`app.getPath('userData')`（macOS `~/Library/Application Support/odela/`，Windows `%APPDATA%\odela\`，Linux `~/.config/odela/`）
- 包：`build/package/`（macOS ad-hoc 签名，未公证）

## 1. 启动与 shell

```sh
open "/Applications/odela.app"   # 或对应平台的启动方式
odela --skills --json
odela status --json
```

预期：

- Electron 窗口打开，顶栏、sidebar、chat、右侧 dock 正常渲染；没有白屏或 Node 报错。
- `--skills` 返回 28 个命令、`running: true`。
- `status` 返回 4 个 pane 和当前 session。
- main 进程持有 core 连接；renderer 拿不到 token。

## 2. Add space 与切换

- 点 sidebar 的 `+`，选择文件夹与 Pi，Add。
- 预期：新 space 和 session 出现在 sidebar；chat 切到新 session；files/terminal 根目录切到所选文件夹。
- 关掉 app 重开，space 列表与 active space 恢复。

## 3. Chat、审批、停止

- 在 chat 输入：`用 bash 工具运行 echo odela-ok，然后只回复输出。`
- 预期：出现审批卡；允许后工具变为 completed，助手回复 `odela-ok`。
- 再发一个会运行 `sleep 30` 的工具请求；允许后点停止按钮。
- 预期：turn 结束为 aborted，工具为 cancelled，composer 回到发送。
- 滚动 transcript：右侧 minimap 的用户消息刻度跟随；hover 出现预览；点击跳转。
- 发送后 transcript 自动到底；上滑后底部出现向下箭头，点击回到底部并恢复跟随；上滑期间新内容不抢位置。
- 拖 composer 顶部 grip 改高度，双击复位；hover 助手消息显示复制/时间。
- model/thinking/context chip 显示当前 snapshot；thinking 可切换，model 可输入 id 设置。

## 4. Browser / CLI

```sh
odela browser open https://example.com/
odela browser tabs list --json
odela browser eval 'document.title' --json
odela browser screenshot --output /tmp/odela-browser.png --json
odela files open AGENTS.md
```

预期：

- browser pane 显示真实页面（`WebContentsView`），地址栏完整；截图尺寸大于 0。
- `eval` 返回 `Example Domain`。
- files pane 打开仓库根目录的 `AGENTS.md`。
- 打开全局命令面板或设置对话框时，browser 原生视图被隐藏或挂起；关闭后恢复，不出现 DOM 与原生视图层叠错乱。

## 5. Files / Terminal

- files：展开目录，打开文件，编辑并保存；切到 `diff` 看 `+N/−N`；切到 `branches` 看当前分支；hover 文件看预览，点预览打开居中 modal。
- 保存失败（例如只读目录）要显示可读错误。
- terminal：执行 `pwd` 与 `git status`；关闭后重新打开，进程被清理。

## 6. Settings / Onboarding

- 顶栏齿轮打开设置；常规/智能体/外观/通知/对话显示/账号/远程访问/更新 可见。
- 外观改动立即保存；应用没有遥测上报开关。
- 更新段显示当前版本与检查更新按钮；点检查由 Electron main 执行。公开 feed 可用；检查不到新版本时给出可读状态。
- 首次启动的 onboarding 为全屏两步（Welcome / Choose agent），可跳过或 Open odela；不创建 session，完成后不再自动出现。设置 → 常规可重新查看。

## 7. 恢复

- 关窗不退出 core；重开 app，session 与 transcript 恢复。
- 退出 app，杀掉 `odela-core`，再启动 app：应自动拉起随包分发的 `odela-core`，恢复同一 session 与 transcript。
- 发一条新消息确认 core 仍可用。

## 8. 支持包

```sh
just support
tar -tzf build/odela-support-*.tar.gz | head
```

预期：包含版本、settings、session 摘要、日志；不包含 token、transcript、native session。

## 9. 发布门

- `just check` 通过。
- `just e2e` 通过。
- `just release-check` 通过。
- 本页 1–8 全部通过；P1 列表见 `docs/milestones/m1.md`。
- 发布动作需本人确认。
