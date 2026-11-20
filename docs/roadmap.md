# 路线

只写阶段与出口条件，不写日期。阶段变化更新这里；日常进度看 `just status`。

## M0 仓库骨架（进行中）

- [x] 文档树、评审与提交规则
- [x] `just check` 文档校验
- [ ] `main` 分支保护 + CI 必需检查
- [ ] 首个可运行应用

出口：CI 在 `main` 绿，分支保护生效。

## M1 desktop 最小可运行

- MyGo 应用能启动，有窗口与基本导航
- `dev` / `test` / `release` 进 justfile
- `docs/subsystems/desktop.md` 契约稳定

出口：至少一个平台跑通启动、交互、退出的冒烟。

## M2 core + relay 连通

- `contracts/` 定义首个协议
- desktop 经 core / relay 建立连接
- 失败、超时、重连有测试

出口：一次真实跨网络连接可复现。

## M3 mobile 配对

- 扫码或配对流程可用
- 与 desktop 共享同一 `contracts/` 版本

出口：真机完成配对与最小操作。
