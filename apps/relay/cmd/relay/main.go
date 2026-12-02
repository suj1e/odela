package main

import (
	"context"
	"flag"
	"log/slog"
	"os"
	"os/signal"
	"syscall"

	"github.com/suj1e/odela/apps/relay/internal/relay"
)

// main parses flags and serves the relay. Business logic lives in internal.
func main() {
	if err := run(); err != nil {
		slog.Error("relay exited", "error", err)
		os.Exit(1)
	}
}

func run() error {
	listen := flag.String("listen", relay.DefaultListen, "LAN listen address")
	upstream := flag.String("upstream", "", "core remote base URL, e.g. http://127.0.0.1:54321")
	token := flag.String("token", "", "pair token from remote.json")
	apk := flag.String("apk", "", "APK file served at /app.apk")
	flag.Parse()

	server, err := relay.New(relay.Config{
		Listen:   *listen,
		Upstream: *upstream,
		Token:    *token,
		APKPath:  *apk,
	})
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	// Never log the token or any URL that carries it.
	slog.Info("relay listening", "listen", server.ListenAddr(), "upstream", server.UpstreamHost())
	return server.Serve(ctx)
}
