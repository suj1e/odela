package desktop

import (
	"context"
	"log"
	"os"
	"time"

	"github.com/suj1e/odela/apps/desktop/internal/client"
)

// ConnectFunc probes core and returns a client, or an error to fall back to the
// Wave 0 fake. Tests replace it.
type ConnectFunc func(ctx context.Context) (client.CoreClient, error)

type coreMode int

const (
	modeReal coreMode = iota
	modeFake
	modeUnavailable
)

// chooseCore tries core, launches cored on failure and retries once, and only
// falls back to the fake client when explicitly allowed.
func chooseCore(opts Options, sessionID string) (client.CoreClient, string, coreMode) {
	if opts.FakeCore || os.Getenv("ODELA_FAKE") == "1" {
		return client.NewFake(), "fake client（ODELA_FAKE）", modeFake
	}
	connect := opts.Connect
	if connect == nil {
		connect = func(ctx context.Context) (client.CoreClient, error) {
			return client.Connect(ctx, sessionID)
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	core, err := connect(ctx)
	cancel()
	if err == nil && core != nil {
		return core, coreNote(core, sessionID), modeReal
	}

	launcher := opts.Launcher
	if launcher == nil {
		launcher = systemLauncher()
	}
	if launchErr := launcher.Launch(context.Background()); launchErr != nil {
		log.Printf("desktop: launch core: %v", launchErr)
		return newUnavailableClient(launchErr), "core 不可达", modeUnavailable
	}
	wait := opts.LaunchWait
	if wait <= 0 {
		wait = 3 * time.Second
	}
	waitCtx, waitCancel := context.WithTimeout(context.Background(), wait)
	core, err = waitForConnect(waitCtx, connect, wait)
	waitCancel()
	if err == nil && core != nil {
		return core, coreNote(core, sessionID), modeReal
	}
	log.Printf("desktop: core did not start: %v", err)
	return newUnavailableClient(err), "core 不可达", modeUnavailable
}

func coreNote(core client.CoreClient, sessionID string) string {
	note := "core 已连接"
	if status := core.Status(); status.Endpoint != "" {
		note += " · " + status.Endpoint
	}
	if sessionID == "" {
		note += "（未 attach session）"
	}
	return note
}
