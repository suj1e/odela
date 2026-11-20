# 0007 M1 不做 UI mods

- 日期：2026-11-20
- 状态：已采纳
- 取代：0006

## 背景

0006 曾计划用声明式 mods 做 UI 扩展。但 MyGo 原生 UI 是静态编译的 Go，没有跨平台运行时插件加载器；不能执行代码的 mods 只能改配置，不是真正的 mods。继续保留会制造「装一个 mod 就多出功能」的错误期待，也给 M1 增加无收益的加载器、manifest 和权限逻辑。

## 结论

- M1 不做 UI mods，不做 plugins 页面，不做 mod 加载器。
- desktop = shell + 内置 panes：chat、browser、files、terminal。
- 主题、布局、快捷键、pane 顺序/可见性是普通应用设置，不是扩展机制。
- `odela --skills` 只列内置命令；它仍是 agent 的扩展面。
- 真正的第三方 mods 不在当前路线里；如果以后要做，另写 ADR，采用外部进程/WASM + 声明式 UI，不加载原生代码、不使用 WebView。

## 后果

- 删除 `apps/desktop/internal/mods/`、mod manifest 校验、settings plugins。
- 文档、测试、CLI 清单不再出现 mod 注册命令。
- M1 范围更小：先把 shell、四个内置 pane、CLI 和 core 做稳。
- 以后需要扩展，优先扩 CLI 语义命令；需要 UI 扩展时再单独设计。

## 复审条件

- 用户明确需要第三方 UI 扩展，且愿意接受独立进程/WASM 沙箱的成本。
- CLI 无法覆盖必要的扩展场景。
