# 0003 Wave 0 平台冒烟：macOS hello window

## 问题

Wave 0 的 desktop skeleton 能否在真实工具链上构建、启动并打包成 macOS 应用，而不是只在 `go test` 里通过？

## 时间盒

30 分钟。只验证 macOS；Windows / Linux 留给后续平台机器或 CI。

## 方法

```sh
mise exec -- go version
# go version go1.27.4 darwin/arm64

cd apps/desktop
mise exec -- go test ./...
mise exec -- go tool mygo build
```

MyGo CLI 0.10.0；窗口内容为 `ui.View` 的原生占位视图，`mygo.json` 标识 `org.flooc.odela`。

## 结论

- `go test ./...` 通过；`ui.Tester` 能渲染标题与副标题。
- `go tool mygo build` 成功：`build/darwin-arm64/odela.app`（10.9 MB）和 `odela-0.1.0-arm64.dmg`（4.6 MB），ad hoc 签名。
- 说明 desktop skeleton 的工具链、`mygo.json`、图标和原生窗口路径可用；不是浏览器壳。
- **未验证**：Windows（WebView2 / Direct3D 11）、Linux（GTK 3 / WebKitGTK）、安装器、真实签名与 Gatekeeper 流程。

## 证据

```text
MyGo!!!!! v0.10.0  build
  ○ Compiling darwin/arm64
  ✓ Compiled darwin/arm64  6.3s
  ○ Signing odela.app
  ✓ Signed odela.app  28ms
  ○ Creating odela-0.1.0-arm64.dmg
  ✓ Created odela-0.1.0-arm64.dmg  4.0s
  ✓ Built odela 0.1.0 in 10.9s
```

## 生产路径

- 每次 shell/pane 变更后至少跑一次 `just build`；Wave 3 接 `just package`。
- Windows / Linux 冒烟必须在对应平台或 CI 跑，不能只用交叉编译代替启动。
