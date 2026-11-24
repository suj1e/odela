default:
    @just --list

# 检查 Go、MyGo CLI、just、gh、Node 与平台依赖
doctor:
    @go version
    @cd apps/desktop && go tool mygo doctor
    @node --version
    @just --version
    @gh --version | head -1

# 格式化各 Go module
fmt:
    cd apps/core && go fmt ./...
    cd apps/desktop && go fmt ./...

# 唯一门禁：文档/布局/状态 → 契约 drift → Go vet/test
check: check-docs check-layout check-doc-state _check-contracts check-go

check-docs:
    node scripts/check-docs.mjs

check-layout:
    node scripts/check-layout.mjs

# 状态表与代码事实、文档里的命令/计数与 justfile、契约一致
check-doc-state:
    node scripts/check-doc-state.mjs

# 重新生成 contracts 的 Go 类型
contracts:
    node scripts/contracts.mjs

_check-contracts:
    node scripts/check-contracts.mjs

check-go:
    node scripts/check-go.mjs

# 单测 + fake E2E；不依赖真实模型
test:
    node scripts/check-go.mjs

# 编译 core + desktop（本机平台）
build:
    mkdir -p build/core build/desktop
    cd apps/core && go build -o ../../build/core/cored ./cmd/cored
    cd apps/desktop && go build -o ../../build/desktop/odela .

# 三平台未签名安装包 + SHA256SUMS；不发布
# 例：just package -- --platform windows/amd64
package *args:
    node scripts/package.mjs {{args}}

# 校验版本、产物、校验值；不发布
release-check:
    node scripts/release-check.mjs

# core + fake harness 的脚本化端到端
e2e: build
    node scripts/e2e.mjs

# 本地支持包：版本、设置、会话摘要、日志；不含令牌/transcript
support:
    node scripts/support.mjs

dev-core:
    cd apps/core && go run ./cmd/cored

dev-desktop:
    cd apps/desktop && go tool mygo dev

# 当前分支、未发布提交数、开放 issue
status:
    @echo "branch:    $(git branch --show-current)"
    @echo "unshipped: $(git rev-list --count "$(git describe --tags --abbrev=0 2>/dev/null || git rev-list --max-parents=0 HEAD)"..HEAD)"
    @echo "open:      $(gh issue list --state open --json number --jq length 2>/dev/null || echo "n/a")"
