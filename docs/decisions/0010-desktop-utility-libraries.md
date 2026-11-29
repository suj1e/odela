# 0010 桌面端工具能力优先使用官方/成熟方案

- 日期：2026-11-29
- 状态：已采纳

## 背景

桌面端自己维护了 CodeMirror 语言映射、字节/数字格式化、下载文件名清洗和 Shiki 高亮器。
这些问题都有官方或成熟方案；继续手写会把维护成本和行为差异留在产品代码里。

## 选项

1. 继续维护本地实现：改动最少，但重复逻辑继续增长，边界靠人工记忆。
2. 只用官方来源判断：能保证事实，但不能说明依赖是否成熟、是否适配。
3. 官方优先 + 成熟方案评估 + 单一 canonical 实现：迁移成本略高，但能删除重复路径。

## 结论

选 3。

- CodeMirror 语言识别使用官方 `@codemirror/language-data` 的
  `LanguageDescription.matchFilename`；MDX/PYI 只保留明确的别名覆盖。
- 字节格式化使用 `pretty-bytes` 的 binary 模式；token 使用平台
  `Intl.NumberFormat` compact；统一放在 `@/lib/format`。
- 相对时间使用 `Intl.RelativeTimeFormat`；统一放在 `@/lib/time`。
- 下载文件名清洗使用 `basename` + `filenamify`；保留 `uniqueFilePath` 和
  `isInsideDirectory` 的安全检查。
- 删除未被引用的 Shiki highlighter；聊天代码高亮继续使用 `@streamdown/code`。
- `just check` 增加 `check-capabilities`，对上述已知能力做硬检查。

## 依据

- CodeMirror language-data 6.5.2，MIT；官方文档和源码：
  <https://codemirror.net/docs/ref/#language.LanguageDescription.matchFilename>，
  <https://code.haverbeke.berlin/codemirror/language-data/src/branch/main/src/language-data.ts>（访问 2026-11-29）。
- pretty-bytes 7.2.0，MIT；官方 README 7.2.0，binary 模式输出 KiB：
  <https://github.com/sindresorhus/pretty-bytes>（访问 2026-11-29）。
- filenamify 7.0.3，MIT；官方 README 覆盖 Windows 保留名和尾随字符：
  <https://github.com/sindresorhus/filenamify>（访问 2026-11-29）。
- Node `path.basename` 官方文档：
  <https://nodejs.org/api/path.html#pathbasenamepath-suffix>（访问 2026-11-29）。
- `Intl.NumberFormat` / `Intl.RelativeTimeFormat`：ECMA-402
  <https://tc39.es/ecma402/>（访问 2026-11-29）。

## 后果

- 图标数据从 renderer 首包移到 FileTree 挂载时的异步 chunk，首包减少约 3MB。
- Files/Terminal/Browser 等右侧 pane 和 FileEditor 改为按需 chunk；renderer 首包从约 9.3MB 降到约 5.0MB。

- 删除本地语言表、三套 formatter、自写相对时间和文件名清洗。
- 引入三个依赖，但各自覆盖一个明确能力；不再为同类问题新增第二套实现。
- 后续同类手搓由 `check-capabilities` 和各子系统的 typecheck/test 拦截。
