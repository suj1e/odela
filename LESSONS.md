# 教训

一条事故一个块，五段缺一不可。没有证据的猜测不记。

## 格式

```md
**<一句话规则>**
- 事故：<commit / issue / PR>，后果是 <用户看到什么>
- 修复：<commit>
- 做对的样子：<commit>（可选）
- Seen N× (YYYY-MM-DD, YYYY-MM-DD)
```

同一类问题在不同日期出现 3 次，升级进 `docs/coding-standard.md` 或 CI，原处留索引。升级不是加文档，是加闸。

## 在册

**升级时必须能停掉任何占用 core socket 的旧 odela-core**
- 事故: 2026-12-09 本机从 0.1.39 升级到 0.1.40 后，旧的 0.1.39 `cored` 仍占用 core socket；桌面只按新安装路径查找进程，找不到就抛出 version mismatch，界面一直 `core not connected`，无法新建会话。
- 修复: 复现确认旧 daemon 来自另一可执行路径；0.1.41 起 daemon 改名为 `odela-core`，查找回退到同名进程并停止；不保留 `cored` 兼容，升级前手动结束旧 `cored`。
- 做对的样子: 版本不匹配的 core 必须按 socket/进程而不是只按安装路径清理；升级验收要覆盖“旧版本 core 仍在运行”。
- Seen 1× (2026-12-09)

**Harness 内容块形状只能来自官方规范**
- 事故：2026-12-02 实现图片渲染时，曾按常见 AI SDK 形状给 Pi 的 image block 加了 `source` 嵌套；实际官方 `ImageContent` 只有 `type`、`data`、`mimeType`。用户明确要求 Pi 对接不得猜。
- 修复：移除猜测字段，按 Pi 官方 `session-format` / RPC 和 `pi-ai` 类型实现；证据写进 `docs/design/rich-output.md`，约束写进 `AGENTS.md`。
- 做对的样子：先核对官方文档/源码/真实帧，再写 adapter；字段和事件有版本与链接，fixture 用官方形状。
- Seen 1× (2026-12-02)

**多模块仓库根要显式告诉 LSP 模块在哪**
- 事故：2026-11-24 本机 `lsp` 对全部 `.go` 返回 `gopls` 不可用，先被误判成“没装 gopls”；实测是两个独立原因叠加：仓库根没有 `go.mod`/`go.work`（`scripts/contracts.mjs` 明确不用 `go.work`），agent 的 gopls 只按 cwd 找 `rootMarkers`，找不到就报 `all language servers failed`；另外 agent 进程的 PATH 里看不到 mise shim，裸 `gopls` 报 `not found on PATH`（bash 里能查到，属环境不一致）。
- 修复：仓库内的 LSP 配置把 gopls 的 `rootMarkers` 指向 `apps/core/go.mod`、`apps/cli/go.mod`；TS 走 `apps/desktop/tsconfig.json`。用户级 LSP 配置用绝对路径（mise shim）指定 `command`，不进仓库。
- 做对的样子：改完 `lsp reload`，再跑 `lsp definition` 拿到跨文件命中（`src/main/index.ts` → `src/shared/protocol/...`），而不是只看“无报错”。
- Seen 1× (2026-11-24)

**不要用每帧 offset 覆盖框架的平滑滚动**
- 事故：2026-11-24 桌面 chat transcript 在视图里每帧把 `scroll.Y` 钉到底部，用户滚轮一离开底部就被拉回；用户反馈“滑动不灵敏、不舒适”。
- 修复：`0a27fd4`，自动跟随只在明确的新内容/发送/首次 seed 时触发，wheel/trackpad 有回归测试。
- 做对的样子：让滚动容器自己处理惯性；自动跟随只在新内容/发送/首次 seed 时触发，不覆盖 `scrollTop`；滚动改动验证离开底部不反弹。
- Seen 1× (2026-11-24)

**交付/安装必须走真实打包产物**
- 事故：2026-11-23 本机重装（无 commit），把 `build/desktop/odela` 直接复制到 `%LOCALAPPDATA%\Programs\odela`；后果是 GUI 变 console、图标与资源丢失，用户看到黑控制台。
- 修复：`scripts/package.mjs` 接受 `--`，用 `just package -- --platform windows/amd64` 生成 setup，再以 `/S` 安装并验证。
- 做对的样子：从 setup 安装后的 `odela.exe` 启动，确认图标、开始菜单、进程路径和 GUI 子系统。
- Seen 1× (2026-11-23)

**GUI 验证必须从用户启动环境走**
- 事故：2026-11-23 setup 安装后从受限 Git Bash PATH 启动，`cored` 找不到 harness 可执行文件，Pi 子进程启动失败，模型目录不可用。
- 修复：从开始菜单 / Explorer 启动，继承用户 PATH；core 返回真实 spawn 错误，模型面板映射为“找不到 Pi”或“会话未运行”。
- Seen 1× (2026-11-23)

**本地协议标识不要绑定网站域名**
- 事故：`fa1db08`，contract schema 的 `$id` 一度写成 `odela.dev` / `odela.beer`，后果是把本地协议和无关域名绑在一起，冻结后还要迁移。
- 修复：`d32cd02`，全部改成 `urn:odela:contracts:...`。
- Seen 1× (2026-11-20)

**跨文件 `oneOf` 先 bundle 再 codegen**
- 事故：contracts 初版直接把外部 `oneOf` 喂给 `oapi-codegen`，后果是生成失败或类型塌成不可用。
- 修复：`fa1db08`，`redocly bundle` 内联后再生成；examples 同时校验。
- Seen 1× (2026-11-20)

**同一事实只写一个源**
- 事故：`f773a92`，scope / roadmap / milestones 曾各写一份范围，后果是 agent 会读到互相矛盾的结论。
- 修复：`f773a92`，按 `docs/README.md` 的地图收敛；其他文档只链接。
- Seen 1× (2026-11-20)

**状态必须服从 OSC 7501**
- 事故：会话侧栏自造 `Done` 分组，组内又显示 `idle`；用户看到同一会话状态不一致。用户明确要求使用标准 OSC 7501 状态。
- 修复：`PR #34`，Agents 分组映射为 OSC 7501 的 `Working` / `Idle` / `Blocked` / `Error`，并与行内状态共用映射。
- 做对的样子：状态值只用 OSC 7501 的 `idle` / `working` / `done` / `blocked` / `error`；需要展示细分原因时用附注，不新造并行状态；映射集中在一处并有测试。
- Seen 1× (2026-11-29)

**Windows 打包链要端到端跑通，不能只看 CI 绿**
- 事故：2026-11-29 本机 `just package` 连挂四次：`process.platform` 直接拼成 `GOOS=win32`；`apps/cli` 缺 go-winio 导致 Windows 构建失败；electron-builder 强制 node-gyp 编译 node-pty 触发 MSB8040（缺 Spectre 缓解库）；`checkPackagedBinaries` 把 `cored.exe` 误报为缺失；装好后 `launch.ts` 只找无扩展名的 `cored`，core 没起来，界面看着能开但没有会话。
- 修复：`scripts/package.mjs` 把 `win32` 映射成 `windows`、按 `cored${exeSuffix}` 校验；`apps/cli/go.mod` 补 `github.com/Microsoft/go-winio`；`electron-builder.yml` 设 `npmRebuild: false` 并从 `just install` 去掉 `install-app-deps`（node-pty 1.1 是 N-API + prebuilds，Linux 由自身 install 脚本编译）；`launch.ts` 在 Windows 同时尝试 `cored.exe` 与 `cored`。
- 做对的样子：`just package` 后用 setup 静默安装，确认 `resources/bin/cored.exe` 被桌面端起、`core.log` 出现 listening、会话列表有真实数据，再算装好。
- Seen 1× (2026-11-29)

**水试管的物理方向与动态必须多帧验收，不能只看单帧**
- 事故：2026-11-30 上下文试管初版把水体从顶部向下填，用户一眼看出“做反了”；随后静态水又被指出“动态而非静态”，单帧截图和 typecheck 都没覆盖这两点。
- 修复：`PR #54`，液面改为从底部按真实 `contextUsage.percent` 上升；加入固定步长 24 节点浅水波、弯月面、焦散、悬浮微粒、上浮气泡、hover ripple 和点击溅射；保留 2D/CSS 降级与 reduced-motion。
- 做对的样子：在真实 Electron WebGL2 里至少采两帧并触发 hover，核对液面与 25/50/75% 刻度方向；确认 `fallback=false`、canvas 为 2× 超采样，再算视觉验收。
- Seen 1× (2026-11-30)

**Modal 打开时第一个 Escape 必须关闭 modal，不能被 tooltip 层消耗**
- 事故：2026-12-08 新增桌面 shell 后 smoke 点开 `NewSessionDialog`，按一次 Escape 没有关闭；实测发现自动聚焦的 cwd 输入外层 `Hint` 恰好触发 tooltip，tooltip 成为最高 dismissable layer，第一次 Escape 只关 tooltip，第二次才关 dialog，导致后续脚本等待侧栏按钮超时。
- 修复：`90f42137`，去掉 dialog 内自动聚焦输入框的 `Hint` 包装，改用 `title` 暴露完整路径；按一次 Escape 关闭 dialog。
- 做对的样子：modal 内不要给自动聚焦控件挂会自己开层的 tooltip/popover；Electron smoke 按一次 Escape 断言 dialog 关闭，不只看 Cancel。
- Seen 1× (2026-12-08)

**Hint 只给没有可见文字的控件，不要包可见标签、路径、badge 或行内容**
- 事故：2026-12-08 扫描 renderer，发现约 50 处 `Hint`，大量只是包住可见文件名、状态 badge、模型行、下载项、文件夹路径和已有文字按钮；重复 hover 干扰桌面操作，也给 Radix 增加了不必要的 layer；其中 dialog 内自动聚焦输入框的 Hint 直接造成第一次 Escape 被 tooltip 吞掉。
- 修复：`147fe9bc`，Hint 从约 50 处收敛到 26 处；只保留 icon-only chrome、工具栏、图表 hover 等没有可见文字的目标；可见内容改用 `title` / `aria-label`，自动聚焦输入不再包 Hint。
- 做对的样子：新增 Hint 前先问是否有可见文字；有则不包。需要暴露完整值用 `title`；需要可访问名称用 `aria-label`。modal 内自动聚焦控件禁止挂 tooltip。
- Seen 1× (2026-12-08)

**更新前必须停掉 core/relay，否则安装器覆盖不了运行中的 exe**
- 事故：2026-12-09 更新 0.1.47 后桌面是 0.1.47，`resources/bin/odela-core.exe` 仍是 0.1.46；core 按设计在桌面退出后继续运行，NSIS 无法覆盖运行中的二进制，新桌面版本校验失败。
- 修复：安装前 `stopRunningCore()` + relay `shutdown()` 并等待退出；updater 日志写到 `%APPDATA%/odela/logs/updater.log`；更新后按 core 版本重新启动。
- 做对的样子：更新验收不只查 `app.getVersion()`，还要查 `resources/bin/odela-core.exe --version` 与正在运行的 core 版本。
- Seen 1× (2026-12-09)

**dev 与安装版必须使用不同 AUMID**
- 事故：2026-12-09 dev Electron 窗口沿用生产 AUMID `org.flooc.odela` 并被固定到开始菜单，Windows 任务栏把安装版显示成 “Electron” 和 Electron 图标；窗口图标、exe 图标和快捷方式图标其实都是 odela。
- 修复：dev 使用 `org.flooc.odela.dev`；删除本机残留的 `Electron.lnk` 并重启 Explorer。
- 做对的样子：任务栏身份按 AUMID 解析；不要用窗口标题或 WM_GETICON 证明图标正确，要看 `Appid: ...` 和同名快捷方式。
- Seen 1× (2026-12-09)

**差分下载的进度不能直接当最终下载进度**
- 事故：2026-12-09 更新进度到接近 100% 后又从 0 开始；electron-updater 在 Windows 先尝试差分下载，失败后回退完整下载，两段进度共用同一个进度条。
- 修复：关闭差分下载，单次完整下载；同时把 updater 日志落盘，后续再评估是否恢复差分。
- 做对的样子：用户看到的进度必须单调；如果保留差分，差分阶段显示“准备中”，只有完整下载阶段显示百分比。
- Seen 1× (2026-12-09)

**Harness 拥有会话命名和位置，odela 不预分配路径**
- 事故: 2026-12-10 PR #193 / #195，odela 给 Pi 传自定义 `--session-dir` 并用 `s-*.jsonl` 预分配文件名；用户在 GUI 新建会话后运行普通 `pi -c` 看到 “No sessions”，会话文件也不在 Pi 的 `~/.pi/agent/sessions/--D--dev-zzz--`。
- 修复: PR #197，删除 `SessionDir` / 追加启动参数覆盖；新会话由 Pi 在默认目录按 `timestamp_sessionid.jsonl` 命名，core 只在 spawn 后保存 Pi 上报的 `nativeSessionFile`。旧会话不迁移。
- 做对的样子: 先确认 harness 自己的默认目录、文件名和 CLI 发现规则；odela 只启动、桥接、展示，不预分配路径、不自行命名、不覆盖 harness 默认策略。
- Seen 1× (2026-12-10)
