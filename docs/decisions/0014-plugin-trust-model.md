# 0014 外部插件按可信代码处理

- 日期：2026-12-06
- 状态：已采纳

## 背景

插件需要把任意 DOM 挂进右侧 tab，并复用宿主的文件、主题、标题与脏状态。Electron renderer 不能同时做到“让插件直接 mount 到宿主 DOM”和“让插件拿不到宿主全局能力”：同一 realm 内 `window.odela` 无法只对应用代码可见。v1 已有 GitHub/npm/tar.gz 安装、启停和自定义协议，但没有签名、权限声明或沙箱。

## 选项

1. **可信本地代码**：插件与应用同权限；安装即运行；在文档和 Plugin Center 明确警告。
2. **iframe/utility 沙箱**：插件在独立 origin 的 iframe 中运行，通过 postMessage 代理 `TabContext`；需要重做贡献注册、match、mount 和生命周期协议。
3. **声明式 manifest**：插件只声明文件匹配规则，viewer 仍以受限 API 注入；会移除现有 `activate/registerTab` 能力。

## 结论

选 1，直到出现真实的第三方插件市场或安全需求。

- 外部插件代码在 renderer 主世界运行，与应用同权限：可读写工作区文件、运行终端、控制浏览器、调用 core 与安装其他插件。
- 对照：Herdr mods/plugins 与 DSH 同为可信扩展模型；Herdr 明确说明 mods “不是安全边界”，DSH 客户端插件在同一 document 激活。沙箱只在接受不可信第三方代码时才是必需。
- 不做签名、信任审核或权限系统；Plugin Center 常驻信任警告，安装前不改写这一事实。
- 安装前显示 manifest、解析来源与 SHA-256；支持一个版本的更新/回滚；`minAppVersion` 阻止旧应用加载新插件。
- 插件 manifest 以包内 `plugin.json` 为准；默认导出只校验 `id`/`apiVersion` 与安装记录一致，`name`/`version` 一律取安装记录。
- 安装限制为体积、条目数、文件类型与路径；拒绝 symlink/hardlink，防止 `odela-plugin://` 通过链接逃出插件目录。
- 插件错误必须显示在 Plugin Center，不能只写 console。
- 内建 tab 与外部插件共用贡献 API；贡献 id 按插件 id 作用域。

## 复审条件

- 引入第三方插件市场、远程安装默认开启，或需要按权限审计插件行为。
- 插件 API 需要访问宿主 DOM 之外的能力，或现有同 realm 模型导致实际安全事故。
- 需要热更新/多版本插件并行；届时优先评估独立 origin 的 iframe 方案，而不是继续扩大同 realm 权限。
