default:
    @just --list

# 检查 Go、Node、pnpm、just 与 gh
doctor:
    @go version
    @node --version
    @pnpm --version
    @just --version
    @gh --version | head -1 || true

# 唯一门禁：文档、布局、组件 lock、Go 测试、desktop typecheck/vitest
check: check-docs check-layout check-contracts check-components check-go check-desktop

# 必需文件、相对链接、AGENTS.md 行数、ADR 命名
check-docs:
    node scripts/check-docs.mjs

# 文件行数上限、垃圾场目录、package main 位置
check-layout:
    node scripts/check-layout.mjs

# 各 Go module 的 vet/test
check-go:
    node scripts/check-go.mjs

# OpenRPC 1.3 meta-schema + JSON Schema 2020-12 + examples 校验
check-contracts:
    node scripts/check-contracts.mjs

# 受保护 shadcn/AI Elements 组件 hash 校验
check-components:
    node scripts/check-components.mjs

# desktop TypeScript 类型检查 + vitest 单测
check-desktop: typecheck test-desktop

typecheck:
    pnpm --dir apps/desktop typecheck

# 格式化 Go module（T1 接入后生效）
fmt:
    @if [ -f apps/core/go.mod ]; then cd apps/core && go fmt ./...; else echo "fmt: apps/core 尚未初始化（T1）"; fi
    @if [ -f apps/cli/go.mod ]; then cd apps/cli && go fmt ./...; else echo "fmt: apps/cli 尚未初始化（T1）"; fi

# 构建 Go 二进制（build/bin/odelad、odela）与 desktop（apps/desktop/out）
build: build-go build-desktop

build-go:
    mkdir -p build/bin
    cd apps/core && go build -o ../../build/bin/odelad$(go env GOEXE) ./cmd/odelad
    cd apps/cli && go build -o ../../build/bin/odela$(go env GOEXE) ./cmd/odela

build-desktop:
    pnpm --dir apps/desktop build

# 三平台打包（windows/amd64、darwin/arm64、linux/amd64）；本地只打包不发布，生成 updater feed 资产（latest*.yml/blockmap/mac zip + app-update.yml）
# 例：just package -- --platform windows/amd64
package *args:
    node scripts/package.mjs {{args}}

# 校验版本、安装包、随包二进制、updater 资产与 SHA256SUMS；不构建、不上传
# 例：just release-check -- --platform windows/amd64
release-check *args:
    node scripts/release-check.mjs {{args}}

# 运行 odela daemon（本地开发）
dev-daemon:
    cd apps/core && go run ./cmd/odelad serve

# 启动 desktop 开发模式
dev-desktop:
    pnpm --dir apps/desktop dev

# Go 单测 + desktop 单测
test: check-go test-desktop

test-desktop:
    pnpm --dir apps/desktop test

# M1 端到端验收：隔离临时目录 + 真实 hc/pi（不显示窗口、结束清理）
e2e-m1:
    node scripts/e2e-m1.mjs

# desktop 隐藏窗口冒烟与截图（--hidden，不显示可见窗口）
smoke-desktop:
    pnpm --dir apps/desktop smoke

# R3 真实端到端验收（R2 core/CLI 真实 hc+pi + 真实 desktop↔daemon 隐藏 smoke；隔离临时目录/清理）
e2e-r2:
    node scripts/e2e-r2.mjs
    node scripts/e2e-r2-desktop.mjs

# R3 真实 desktop ↔ 真实 daemon 隐藏 smoke（--hidden / show:false，不显示可见窗口）
e2e-r2-desktop:
    node scripts/e2e-r2-desktop.mjs

# 当前分支与最近提交
status:
    @echo "branch: $(git branch --show-current)"
    @echo "head:   $(git rev-parse --short HEAD)"
