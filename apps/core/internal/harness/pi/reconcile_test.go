package pi

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"
)

func startSwitch(t *testing.T, process *Process, path string) <-chan error {
	t.Helper()
	done := make(chan error, 1)
	go func() {
		done <- process.SwitchSession(context.Background(), path)
	}()
	return done
}

func awaitSwitch(t *testing.T, done <-chan error) error {
	t.Helper()
	select {
	case err := <-done:
		return err
	case <-time.After(3 * time.Second):
		t.Fatal("switch session timed out")
		return nil
	}
}

func TestSwitchSessionCancelledByExtension(t *testing.T) {
	process, collector := newWritableProcess(t)
	done := startSwitch(t, process, "/tmp/session.jsonl")
	request := waitOutboundFrame(t, collector, "switch_session")
	if request["sessionPath"] != "/tmp/session.jsonl" {
		t.Fatalf("sessionPath = %v", request["sessionPath"])
	}
	id, _ := request["id"].(string)
	feed(t, process, fmt.Sprintf(`{"id":%q,"type":"response","command":"switch_session","success":true,"data":{"cancelled":true}}`, id))
	err := awaitSwitch(t, done)
	if err == nil || !strings.Contains(err.Error(), "cancelled") {
		t.Fatalf("error = %v, want cancelled", err)
	}
}

func TestSwitchSessionRejectsActiveTurn(t *testing.T) {
	process, _ := newWritableProcess(t)
	process.mu.Lock()
	process.turnActive = true
	process.mu.Unlock()
	err := process.SwitchSession(context.Background(), "/tmp/session.jsonl")
	if !errors.Is(err, ErrTurnActive) {
		t.Fatalf("error = %v, want ErrTurnActive", err)
	}
}
