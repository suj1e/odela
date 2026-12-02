# relay

手机端跨网络中继：把 mobile 连接到 core 的 remote gateway。

- 技术栈：Go。
- 传输：桌面/core 侧由 `cored` 在 loopback 提供 `/rpc` + `/events`；`relay` 暴露 `/c/<token>/...`，验证 token 后代理 HTTP 与 WebSocket，并额外提供 `/healthz` 和 `/app.apk`。
- 不解析 workspace 帧、不持有 session；不存消息、不做离线队列。
- 当前 MVP 为 LAN 明文 HTTP/WS（token 鉴权），E2EE 与公网部署尚未实现。
- 构建：`just build-relay`；运行参数见 `cmd/relay/main.go`（`--listen`、`--upstream`、`--token`、`--apk`）。
