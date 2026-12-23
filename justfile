default:
    @just --list

# 检查 Go、Node、pnpm、just 与 gh
doctor:
    @go version
    @node --version
    @pnpm --version
    @just --version
    @gh --version | head -1 || true

# 唯一门禁：文档、布局、Go（T0 无 Go module 时跳过）
check: check-docs check-layout check-go

# 必需文件、相对链接、AGENTS.md 行数、ADR 命名
check-docs:
    node scripts/check-docs.mjs

# 文件行数上限、垃圾场目录、package main 位置
check-layout:
    node scripts/check-layout.mjs

# 各 Go module 的 vet/test（T1 初始化 apps/core 与 apps/cli）
check-go:
    node scripts/check-go.mjs

# 格式化 Go module（T1 接入后生效）
fmt:
    @if [ -f apps/core/go.mod ]; then cd apps/core && go fmt ./...; else echo "fmt: apps/core 尚未初始化（T1）"; fi
    @if [ -f apps/cli/go.mod ]; then cd apps/cli && go fmt ./...; else echo "fmt: apps/cli 尚未初始化（T1）"; fi

# 构建 daemon + CLI + desktop（T1/T5 接入）
build:
    @echo "build: 尚未实现（T1 接入 odelad/odela，T5 接入 desktop）"

# 运行 odela daemon（T1 接入）
dev-daemon:
    @echo "dev-daemon: 尚未实现（T1 落地 apps/core）"

# 启动 desktop 开发模式（T5 接入）
dev-desktop:
    @echo "dev-desktop: 尚未实现（T5 落地 apps/desktop）"

# Go 单测 + desktop 单测（T1/T5 接入）
test:
    @echo "test: 尚未实现（T1 接入 Go 单测，T5 接入 desktop 单测）"

# M1 端到端验收脚本（T6 接入）
e2e-m1:
    @echo "e2e-m1: 尚未实现（T6 接入真实 hc/pi 验收清单与脚本）"

# desktop 打包冒烟与截图（T5 接入）
smoke-desktop:
    @echo "smoke-desktop: 尚未实现（T5 落地 apps/desktop 后接入）"

# 当前分支与最近提交
status:
    @echo "branch: $(git branch --show-current)"
    @echo "head:   $(git rev-parse --short HEAD)"
