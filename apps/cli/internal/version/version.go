// Package version 保存可经 -ldflags -X 注入的 CLI/MCP 版本号。
package version

// Version 默认 "dev"，构建时用 -X 注入：
// -X github.com/suj1e/odela/apps/cli/internal/version.Version=<version>
var Version = "dev"
