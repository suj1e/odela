# 0005 CLI 控制面与能力清单

- 日期：2026-11-20
- 状态：已采纳

## 背景

OMP / Pi 需要直接控制 odela：打开 browser pane、导航、放内容、打开 files / terminal。通用 UI 自动化靠坐标和元素树，脆弱且难发现；每个 harness 各接一套 host tools 又会分裂。需要一个任何 agent 都能通过 shell 调用的语义面。

## 选项

1. 只用 `mygo-automation` 的通用 UI 自动化：能点按钮，但 agent 需要先理解界面，慢且易碎。
2. 只做 host tools over RPC：OMP / Pi 各接一套，其他 agent 无法复用，CLI 场景缺失。
3. 语义 CLI + 本地 socket + `--skills` 清单：任何 agent 用 shell 调；host tools 以后复用同一套 handler。

## 结论

选 3。

- `odela --skills` 输出能力清单；`--json` 给机器读，默认给人读。无需 app 运行。
- M1 命令：`status`、`pane`、`browser`、`files`。
- browser 是标准浏览器：真实渲染、地址栏、前进/后退/刷新、下载、查找；CLI 能操作页面。
- CLI 连 desktop 的用户级本地 socket；Unix 0600 / Windows named pipe ACL + token；不开 TCP。
- browser pane 的内容按 untrusted 处理；`browser open` 只允许 http/https；不绑定 Go 服务。
- CLI 不提供 shell 执行、坐标点击或秘密读取；`browser eval` 只在页面上下文执行，不接触应用绑定。
- 同一套 handler 以后可注册成 host tools，CLI 与 host tools 不写两遍逻辑。

## 命令清单（M1）

| 命令 | 作用 |
| --- | --- |
| `odela --skills [--json]` | 列出能力、参数、权限、app 是否在运行 |
| `odela status [--json]` | 当前 workspace、session、pane 状态 |
| `odela pane list` | 列出 pane |
| `odela pane open <browser\|files\|terminal>` | 打开或聚焦 pane |
| `odela pane close <name>` / `focus <name>` | 关闭 / 聚焦 |
| `odela browser open <url>` | 新标签页打开 browser pane 并加载 URL |
| `odela browser tabs list` / `new` / `close` / `select` | 管理标签页 |
| `odela browser history list` / `clear` | 历史 |
| `odela browser bookmarks list` / `add` / `remove` | 书签 |
| `odela browser find <text>` | 页面查找 |
| `odela browser zoom <percent>` | 页面缩放 |
| `odela browser print` | 打印页面 |
| `odela browser navigate <url>` / `reload` / `back` / `forward` | 导航 |
| `odela browser click <selector>` | 点击页面元素，DOM 语义，不是坐标 |
| `odela browser fill <selector> <text>` / `type <selector> <text>` | 填写 / 键入 |
| `odela browser press <key>` | 发送按键 |
| `odela browser snapshot [--json]` | 读取页面结构 / 可交互元素 |
| `odela browser screenshot [--output <path>]` | 截图 |
| `odela browser eval <script>` | 在页面上下文执行 JS；不接触应用绑定 |
| `odela browser content --file <path>` / `--stdin` | 把本地 HTML 作为 untrusted 内容加载 |
| `odela files reveal <path>` | 在 files pane 显示路径 |
| `odela files open <path>` | 在 files pane 打开预览 |

退出码：`0` 成功，`2` app 未运行，`3` 参数错误，`4` 权限拒绝。

## 实现约束

- desktop 持有控制 server；core 不代理 UI 命令。
- socket 与 token 放用户数据目录，权限 0600；CLI 读同一用户的 token。
- 每个请求带 `id`、`command`、`args`；响应带 `ok`、`data` 或 `error.code`。
- 命令写审计日志：时间、命令、参数摘要、调用方 pid；不记录页面内容与秘密。
- `--skills --json` 的 schema 带 `schemaVersion`、`appVersion`、`running`、`commands[]`；新增命令只做加法。
- app 未运行时，除 `--skills` / `status` 外的命令返回 `2`，不自动拉起 app。
- CLI 由安装器放进 PATH；core spawn harness 时把 CLI 路径加入 `PATH`，OMP / Pi 可直接 `odela ...`。

## 后果

- OMP / Pi 用 shell 就能控制 pane，不需要各自实现 UI 自动化。
- mod 注册的命令也进入 `--skills`；外部 mod 的命令带 mod id，避免命名冲突。
- browser pane 是唯一 WebView，按标准浏览器工作；CLI 控制 URL、页面交互和截图，不让页面拿到应用权限。
- 远程控制不走该 socket；M2 通过 workspace / relay，不暴露本地控制面。
- 需要 CLI 契约测试：清单 schema、每个命令、未运行/拒绝/非法参数。

## 复审条件

- agent 需要高频 UI 事件流，CLI 请求/响应不够；此时加事件订阅或 host tools。
- 需要跨机器控制 app；走 M2 的 workspace 协议，不扩展本地 socket。
