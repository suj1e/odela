# 0006 Desktop UI 由 shell + mods 组成

- 日期：2026-11-20
- 状态：已废弃（被 0007 取代）

## 背景

桌面 UI 不是一整块写死的界面：chat、browser、files、terminal、settings 都是可组合的表面。MyGo 的 `mygo.Plugin` 是编译期 Go 包，不是用户可安装的 UI 扩展；项目又拒绝用 Web/JS 做界面。

## 选项

1. 单体 UI：所有 pane 写在一个包里，最快，但职责混在一起，后续无法扩展。
2. 连 shell 都是 mod：最大灵活度，但启动、布局、命令总线没有稳定宿主，容易失控。
3. shell + mods：shell 负责窗口/布局/命令/状态/生命周期；pane 和界面区块是 mod。

## 结论

选 3。

### Shell

- 窗口、三栏布局、拆分/最大化、焦点、命令总线、状态存储、mod 生命周期、持久化、错误隔离。
- 不写具体 pane 的业务；不 import 具体 mod。

### Mod 类型

| 类型 | 作用 |
| --- | --- |
| `pane` | chat、browser、files、terminal 等可停靠表面 |
| `sidebar-section` | 侧边栏区块 |
| `topbar-action` | 顶栏动作 |
| `settings-section` | 设置分区 |
| `command` | 注册到命令总线/CLI 的命令 |
| `theme` | 主题 token |

内置 pane 全部是 mod：chat、browser、files、terminal。shell 只负责组合，不为某个 pane 写特例。

### 外部 mod

- M1 只支持声明式 mod：`<user data>/mods/<id>/mod.json`，贡献 `command` / `menu` / `sidebar-section` / `settings-section` / `theme`。
- 不执行 HTML/JS/任意代码；mod 只能调用白名单命令，默认无网络、无文件系统、无秘密访问。
- 第三方可执行代码 mod 不做。MyGo 原生 UI 是编译期 Go，没有跨平台运行时插件加载器；加载第三方原生代码要自建 ABI、沙箱、签名，暂不启动。

### 边界

- 不是每个 widget 都是 mod；按钮、列表项等内部组件留在 mod 内。
- mod 之间不互相 import；通过 shell 的命令总线和 capability 交互。
- mod 的 manifest/API 带版本；新增能力只做加法。
- 坏 mod 只影响自己，不阻塞 shell 启动。

## 后果

- desktop 的目录结构：`internal/shell/`、`internal/mods/`、`internal/mods/builtin/{chat,browser,files,terminal}`。
- 内置 mod 用 MyGo 原生 UI 实现；外部 mod 只声明贡献。
- CLI `--skills` 把各 mod 注册的命令列出来，命令名带 mod id。
- 测试：shell 用 fake mod；每个内置 mod 有独立视图测试；坏 manifest 有隔离测试。

## 复审条件

- 声明式贡献无法表达必需的扩展；先扩贡献点和白名单命令，不默认引入可执行代码 mod。
- mod API 连续两次无法兼容；此时升 API 版本并写迁移。
