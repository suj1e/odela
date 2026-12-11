default:
    @just --list

# 检查 Go、Node、pnpm、just、gh 与平台依赖
doctor:
    @go version
    @node --version
    @pnpm --version
    @just --version
    @gh --version | head -1

# 安装 Electron 依赖，锁文件为准
install:
    pnpm --dir apps/desktop install --frozen-lockfile

# 格式化 Go module
fmt:
    cd apps/core && go fmt ./...
    cd apps/cli && go fmt ./...

# 唯一门禁：文档/布局/状态 -> 契约 drift -> Go/TS 检查 -> 零旧框架引用
check: check-docs check-layout check-components check-doc-state check-capabilities check-surfaces _check-contracts check-go check-desktop check-retired-desktop

check-docs:
    node scripts/check-docs.mjs

check-layout:
    node scripts/check-layout.mjs

# 受保护 shadcn/AI Elements 组件 hash 校验
check-components:
    node scripts/check-components.mjs

# 状态表与代码事实、文档里的命令/计数与 justfile、契约一致
check-doc-state:
    node scripts/check-doc-state.mjs

# 重新生成 contracts 的 Go + TypeScript 类型
contracts:
    node scripts/contracts.mjs

_check-contracts:
    node scripts/check-contracts.mjs

check-go:
    node scripts/check-go.mjs

typecheck:
    pnpm --dir apps/desktop typecheck

test-desktop:
    pnpm --dir apps/desktop test

check-desktop: typecheck test-desktop

check-capabilities:
    node scripts/check-capabilities.mjs

# 页面只使用 surface-* 语义材质，禁止回退到裸背景/旧 app token
check-surfaces:
    node scripts/check-surfaces.mjs

check-retired-desktop:
    node scripts/check-retired-desktop.mjs

# Go 单测 + Electron 单测；不依赖真实模型
test: check-go check-desktop

build-core:
    mkdir -p build/core
    cd apps/core && go build -o ../../build/core/odela-core ./cmd/cored

build-cli:
    mkdir -p build/cli
    cd apps/cli && go build -o ../../build/cli/odela ./cmd/odela

build-relay:
    mkdir -p build/relay
    cd apps/relay && go build -o ../../build/relay/relay ./cmd/relay

test-relay:
    cd apps/relay && go test ./...

build-desktop:
    pnpm --dir apps/desktop build

build: build-core build-cli build-relay build-desktop

# 启动 Electron 开发模式
dev: dev-desktop

dev-core:
    cd apps/core && go run ./cmd/cored

dev-desktop:
    pnpm --dir apps/desktop dev

# 打包后启动 Electron 做一次冒烟并截图
smoke-desktop: build-desktop
    pnpm --dir apps/desktop exec node scripts/smoke.mjs

# Electron + CLI control socket 冒烟（需要本机 GUI）
e2e-desktop: build
    pnpm --dir apps/desktop exec node scripts/e2e-control.mjs

# 三平台未签名安装包 + SHA256SUMS；不发布
# 例：just package -- --platform windows/amd64
package *args:
    node scripts/package.mjs {{args}}

# 校验版本、产物、校验值；不发布
release-check *args:
    node scripts/release-check.mjs {{args}}

# core + fake harness 的脚本化端到端
e2e: build
    node scripts/e2e.mjs

# 本地支持包：版本、设置、会话摘要、日志；不含令牌/transcript
support:
    node scripts/support.mjs

# 清理构建产物，不动用户数据
clean:
    rm -rf build apps/desktop/out apps/desktop/dist

# 当前分支、未发布提交数、开放 issue
status:
    @echo "branch:    $(git branch --show-current)"
    @echo "unshipped: $(git rev-list --count "$(git describe --tags --abbrev=0 2>/dev/null || git rev-list --max-parents=0 HEAD)"..HEAD)"
    @echo "open:      $(gh issue list --state open --json number --jq length 2>/dev/null || echo "n/a")"
