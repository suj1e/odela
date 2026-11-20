# 0004 纯原生 UI，browser pane 唯一 WebView

- 日期：2026-11-20
- 状态：已采纳

## 背景

MyGo 同时支持网页窗口、原生 UI 和混合。项目原型是 HTML，但目标是拒绝 Web app shell：不做 HTML/CSS/JS 前端，不用浏览器技术搭主界面。

## 选项

1. 整窗网页：开发快，但回到 webview 路线，启动与内存成本高。
2. 原生 + 网页混合 shell：两套渲染与状态模型，边界容易失控。
3. 纯原生 shell，browser pane 用 `ui.WebView`：主界面全 Go，浏览器页面隔离在一个 pane。

## 结论

选 3。

- shell、chat、sidebar、dock、settings、onboarding 全部用 MyGo 原生 UI。
- browser pane 是唯一 `ui.WebView`；默认 `PageOptions.Untrusted`，不绑定 Go 服务、不继承应用权限。
- 不引入 HTML/CSS/JS 前端、Bun、Vite 或生成的 TypeScript 客户端。
- 原型 HTML 只作视觉参考，不进入产品。

## 复审条件

- 原生 UI 缺少必需的交互能力，且有插件/原生模块无法补齐。
- browser pane 需要与应用深度交互，说明它不该是浏览器，应该改成原生视图。

## 后果

- 所有 UI 组件与布局用 Go 写；性能按原生 UI 预算控制。
- WebView2 / WebKitGTK 只在 browser pane 需要；缺失时隐藏或禁用该 pane，不退回网页 shell。
- 需要系统能力时优先 MyGo API 或原生模块，不用 webview 补。
