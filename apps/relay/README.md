# relay

手机端跨网络中继：把 mobile 连接到 core，只转发 workspace 流量。

- 技术栈：Go
- 不解析 OMP / Pi 帧，不持有 session 状态
- 契约：`contracts/` 尚未定义；配对与鉴权待 ADR
- 状态：未开始

desktop 不走 relay；窗口关闭后的存活由 core 负责。
