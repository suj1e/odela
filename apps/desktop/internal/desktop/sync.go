package desktop

import (
	"context"
	"log"
	"time"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// transcriptSeeder is the chat pane capability that accepts a session snapshot.
type transcriptSeeder interface {
	Seed(protocol.SessionSnapshot) bool
}

func (a *App) seeder() transcriptSeeder {
	seeder, _ := a.chat.(transcriptSeeder)
	return seeder
}

// refreshTranscript asks core for the session snapshot and seeds chat. It is
// the shared step of first attach and reconnect.
func (a *App) refreshTranscript(ctx context.Context) error {
	seeder := a.seeder()
	if seeder == nil || a.core == nil {
		return nil
	}
	snapshot, err := a.core.Snapshot(ctx)
	if err != nil {
		return err
	}
	seeder.Seed(snapshot.Snapshot)
	a.applySnapshot(&snapshot.Snapshot, a.opts.Root)
	return nil
}

// reconnectAndRefresh makes exactly one reconnect attempt, then seeds chat once
// the transport attaches again.
func (a *App) reconnectAndRefresh(ctx context.Context) error {
	if a.core == nil {
		return nil
	}
	if err := a.core.Reconnect(ctx); err != nil {
		return err
	}
	return a.refreshTranscript(ctx)
}

// startTranscriptSync seeds chat at start and watches for one transport
// failure. It is best effort: real core only, no fake turns, bounded retry.
func (a *App) startTranscriptSync() {
	if !a.realCore || a.core == nil || a.seeder() == nil || a.syncCancel != nil {
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	a.syncCancel = cancel
	a.syncWG.Add(1)
	go func() {
		defer a.syncWG.Done()
		a.syncTranscript(ctx)
	}()
}

func (a *App) syncTranscript(ctx context.Context) {
	retried := false
	callCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	err := a.refreshTranscript(callCtx)
	cancel()
	if err != nil {
		retried = true
		callCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
		if retryErr := a.reconnectAndRefresh(callCtx); retryErr != nil {
			log.Printf("desktop: core snapshot: %v", retryErr)
		}
		cancel()
	}

	ticker := time.NewTicker(3 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if retried || a.core == nil || a.core.Status().State != client.StateDisconnected {
				continue
			}
			retried = true
			callCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
			if err := a.reconnectAndRefresh(callCtx); err != nil {
				log.Printf("desktop: core reconnect: %v", err)
			}
			cancel()
		}
	}
}
