default:
    @just --list

# 文档结构/链接、源文件布局、AGENTS.md 行数；有 Go 代码后追加 go vet / go test
check: check-docs check-layout
    @if [ -f go.work ]; then \
        go vet ./... && go test ./...; \
    else \
        echo "check: 暂无 go.work，跳过 go vet / go test"; \
    fi

check-docs:
    node scripts/check-docs.mjs

check-layout:
    node scripts/check-layout.mjs

# 当前分支、未发布提交数、开放 issue
status:
    @echo "branch:    $(git branch --show-current)"
    @echo "unshipped: $(git rev-list --count "$(git describe --tags --abbrev=0 2>/dev/null || git rev-list --max-parents=0 HEAD)"..HEAD)"
    @echo "open:      $(gh issue list --state open --json number --jq length 2>/dev/null || echo "n/a")"
