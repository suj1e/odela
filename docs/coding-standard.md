# 编码规范

只写能判定、值得反复检查的规则。工具能抓的交给 `just check`，不抄进文档。

## Go

- `gofmt` 必须无 diff；`go vet ./...` 必须通过。
- 不引入 cgo；需要原生能力走 MyGo 插件机制。
- `context.Context` 作为第一个参数；取消与超时向上传递。
- 错误用 `%w` 包装；对外错误码只来自 `contracts/`。
- goroutine 必须有退出路径；禁止启动后不管生命周期的裸 `go func()`。
- 不吞错误；确实忽略时写明原因。

## 前端（desktop webview）

- 用 Bun 安装与构建；锁文件进仓库。
- TypeScript 必须过 `tsc --noEmit`；不用 `any` 逃逸检查。
- 调 Go 只通过 MyGo 生成的类型化客户端，不手写桥接协议。

## 契约

- 改 `contracts/` 必须同 PR 改消费方与 `docs/subsystems/`。
- 优先做加法；破坏性变更要升版本并写迁移说明。
- 事件、错误码、字段名是公开 API，改名等于破坏性变更。

## 文档

- 相对链接必须可解析，由 `just check` 校验。
- `AGENTS.md` 只放路由，≤60 行。
- 一条规则只存在一个地方；别处只放指针。
