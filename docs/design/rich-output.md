# Rich output

目标：让 assistant 输出不只显示 Markdown 文本，而是把图片、工具产物、图表和代码结果交给受控组件渲染。不是 GenUI，不让模型生成 HTML 或布局。

## v1 已实现

- `MessagePart.type` 增加 `image`，携带 `InlineImage`：`data`（base64）、`mimeType`、可选 `alt`。
- `Tool.images` 增加图片数组，工具结果里的 image content block 显示在工具卡片内。
- OMP adapter 按官方内容块解析 `data` / `mimeType`；持久化 session 的 `blob:sha256:` 引用从 `~/.omp/agent/blobs/<sha256>` 解析（默认数据目录）。
- Pi adapter 按 `@earendil-works/pi-ai` 的 `ImageContent`（`type`、`data`、`mimeType`）解析。
- 桌面端 `RichImage`：聊天内图片、工具图片、点击全屏、Esc 关闭、alt。
- 手机端 `RichImage`：聊天内图片、工具图片、点击全屏。
- Markdown 文本继续由 Streamdown 渲染；Mermaid、数学、代码、表格在桌面端可用。
- 图片只接受 PNG/JPEG/WebP/GIF/AVIF；单图 base64 上限 12 MiB，超限丢弃。

## 明确的 v1 边界

- 图片字节内联在消息/工具载荷里，还没有独立 artifact store；后续大文件需要改引用模型。
- OMP blob 解析使用官方默认目录；自定义 OMP 数据目录暂不支持。
- 手机端 Mermaid 仍未渲染，只显示代码块。
- 手机端数学、复杂表格、sources 还是后续项。
- 用户上传图片还没有写回 transcript。
- 不渲染 HTML、SVG、PDF、音频、视频。
- 远程图片只支持既有 Markdown 图片路径，不做跟踪像素防护。

## v2 方向

- Artifact store：内容寻址、鉴权读取、range、缓存、清理、fork 引用。
- 移动端 Mermaid：本地 WebView 沙箱，`securityLevel: strict`，不联网、不暴露 bridge。
- 数学、PDF/CSV、音视频、图表 artifact。
- 用户附件写回 transcript。
- 工具 diff、测试、stack、ANSI 终端输出的手机端渲染。
- 远程图片点击加载或代理。
- 未知内容块降级占位，不丢整条消息。

## 依据

- OMP RPC / session format：<https://omp.sh/docs/rpc>、<https://omp.sh/docs/session-format>
- Pi `ImageContent`：`@earendil-works/pi-ai` 类型定义；Pi RPC 文档 <https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/rpc.md>
- 契约：`contracts/workspace/schemas/message-part.json`、`inline-image.json`、`tool.json`
