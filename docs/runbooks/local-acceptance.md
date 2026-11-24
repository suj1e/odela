# 本地验收（M1）

发布前由本人按本页操作；没有本页证据不发布。

## 环境

- macOS 12+；Go/MyGo 只影响从源码构建，不影响安装包验收。
- App：`/Applications/odela.app`
- CLI：`~/.local/bin/odela`（在 `PATH`）
- 数据：`~/Library/Application Support/odela/`
- 包：`build/package/`（未签名）

Windows 对应（`install.ps1` 不写 `PATH`，用完整路径调 CLI）：

- App：`%LOCALAPPDATA%\Programs\odela\odela.exe`
- CLI：`%LOCALAPPDATA%\Programs\odela\odela.exe`
- 数据：`%LOCALAPPDATA%\odela\`
- 包：`build/package/windows-amd64/odela-setup-<version>-amd64.exe`

## 1. 启动与 shell

```sh
open /Applications/odela.app
odela --skills --json
odela status --json
```

预期：

- 顶栏、sidebar、chat、右侧 dock 与当前原生实现一致。
- `--skills` 返回 28 个命令、`running: true`。
- `status` 返回 4 个 pane 和当前 session。

## 2. Add space 与切换

- 点 sidebar 的 `+`，选择文件夹与 OMP/Pi，Add。
- 预期：新 space 和 session 出现在 sidebar；chat 切到新 session；files/terminal 根目录切到所选文件夹。
- 关掉 app 重开，space 列表与 active space 恢复。

## 3. Chat、审批、停止

- 在 chat 输入：`用 bash 工具运行 echo odela-ok，然后只回复输出。`
- 预期：出现审批卡；允许后工具变为 completed，助手回复 `odela-ok`。
- 再发一个会运行 `sleep 30` 的工具请求；允许后点停止按钮。
- 预期：turn 结束为 aborted，工具为 cancelled，composer 回到发送。
- 滚动 transcript：右侧 minimap 的用户消息刻度跟随；hover 出现预览；点击跳转。
- 发送后 transcript 自动到底；上滑后底部出现向下箭头，点击回到底部并恢复跟随。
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

- browser pane 显示真实页面，地址栏完整；截图尺寸大于 0。
- `eval` 返回 `Example Domain`。
- files pane 打开仓库根目录的 `AGENTS.md`。

## 5. Files / Terminal

- files：展开目录，打开文件，编辑并保存；切到 `diff` 看 `+N/−N`；切到 `branches` 看当前分支；hover 文件看预览，点预览打开居中 modal。
- 保存失败（例如只读目录）要显示可读错误。
- terminal：执行 `pwd` 与 `git status`；关闭后重新打开。

## 6. Settings / Onboarding

- 顶栏齿轮打开设置；常规/外观/提醒/本机/更新 可见。
- 外观改动立即保存；禁用遥测。
- 更新段显示当前版本、检查更新与自动检查开关；点检查更新打开 MyGo native updater。开发 feed 尚未发布，检查结果可能为无更新。
- 首次启动的 onboarding 可跳过/完成，完成后不再出现。

## 7. 恢复

- 关窗不退出 core；重开 app，session 与 transcript 恢复。
- 退出 app，杀掉 `cored`，再启动 app：应自动拉起 `Contents/Resources/bin/cored`，恢复同一 session 与 transcript。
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
