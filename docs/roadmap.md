# 路线

只写阶段与出口条件，不写日期。阶段变化更新这里；范围边界见 `docs/scope.md`，日常进度看 `just status`。

## M0 仓库骨架（进行中）

- [x] 文档树、评审与提交规则
- [x] 编码规范与布局检查
- [x] `just check` 文档与布局校验
- [ ] `main` 分支保护 + CI 必需检查
- [ ] 首个可运行应用

出口：CI 在 `main` 绿，分支保护生效。

## M1 desktop 最小可运行

- 确定 UI 形态（原生 / webview / 混合），做一个 pane 原型
- MyGo 应用能启动，有窗口与基本导航
- `dev` / `test` / `release` 进 justfile
- `docs/subsystems/desktop.md` 契约稳定

出口：至少一个平台跑通启动、交互、退出的冒烟。

## M2 core 本地回路 + OMP

- `contracts/` 定义 workspace 契约
- fake adapter 跑通会话回放
- core 持有 OMP session，desktop 走本地 IPC
- prompt、流式渲染、abort、resume、`ask` 可用

出口：关掉桌面窗口，core 里的 session 还在，重开能接上。

## M3 Pi adapter

- Pi adapter 过同一套 conformance
- UI 可切换 OMP / Pi，不支持的能力由能力表隐藏
- 升级 harness 先跑 fixture 回放

出口：同一 UI 对两种 harness 行为一致。

## M4 mobile 经 relay

- relay 隧道与配对
- mobile 看到同一 session，审批所有权明确
- 与 desktop 共享同一 `contracts/` 版本

出口：真机完成配对与最小操作。
