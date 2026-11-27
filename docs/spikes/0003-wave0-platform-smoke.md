# 0003 Wave 0 平台冒烟：Electron 构建与启动

## 状态

可复用的平台结论保留；旧桌面栈的构建数字已随实现退役，不再引用。Electron 版的三平台冒烟记录在桌面骨架跑通后补。

## 问题

桌面 skeleton 能否在真实工具链上构建、启动并打包，而不是只在 `typecheck` / 单测里通过？

## 时间盒

30 分钟 / 平台。macOS、Windows、Linux 各跑一次。

## 方法

```sh
mise exec -- node --version        # >= 22.12
pnpm --dir apps/desktop install
pnpm --dir apps/desktop typecheck
pnpm --dir apps/desktop test
pnpm --dir apps/desktop build
pnpm --dir apps/desktop dev        # 开窗冒烟
```

构建与打包目标是 `just build` / `just package`；打包脚本随 Electron 迁移更新，当前以 `pnpm --dir apps/desktop build` 为准。桌面端不依赖系统 WebView2 或 WebKitGTK，Chromium 随 Electron 提供。

## 结论

- 平台冒烟必须在真机跑；交叉编译不能代替启动验证。
- Electron 的运行时自带 Chromium 与 Node，browser pane 不需要系统 WebView 运行时；终端仍依赖可用的 PTY 与 `node-pty` 原生构建（由 pnpm `onlyBuiltDependencies` 放行）。
- 每个平台记录：构建命令、产物路径、启动结果、进程与窗口、退出方式。
- **未验证**：Electron 版三平台启动与打包（骨架落地后补）；安装器、真实签名与 Gatekeeper / SmartScreen 流程。

## 生产路径

- 每次 shell/pane 变更后至少跑一次 `just build`；发布前接 `just package`。
- Windows / Linux 冒烟必须在对应平台或 CI 跑，不能只用交叉编译代替启动。
