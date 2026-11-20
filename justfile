default:
    @just --list

# 文档结构、源文件布局、Go module vet/test
check: check-docs check-layout check-go

check-docs:
    node scripts/check-docs.mjs

check-layout:
    node scripts/check-layout.mjs

check-go:
    node scripts/check-go.mjs

# 当前分支、未发布提交数、开放 issue
status:
    @echo "branch:    $(git branch --show-current)"
    @echo "unshipped: $(git rev-list --count "$(git describe --tags --abbrev=0 2>/dev/null || git rev-list --max-parents=0 HEAD)"..HEAD)"
    @echo "open:      $(gh issue list --state open --json number --jq length 2>/dev/null || echo "n/a")"
