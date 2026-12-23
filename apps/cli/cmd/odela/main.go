// Command odela 是 odela 的本地 CLI 与 odela mcp stdio server 入口。
package main

import (
	"context"
	"os"
	"os/signal"
	"syscall"

	"github.com/suj1e/odela/apps/cli/internal/cli"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	os.Exit(cli.Run(ctx, os.Args[1:], os.Stdin, os.Stdout, os.Stderr))
}
