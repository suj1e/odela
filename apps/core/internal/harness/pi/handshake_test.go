package pi

import (
	"bufio"
	"context"
	"encoding/json"
	"io"
	"strings"
	"testing"
	"time"
)

func TestHandshakeUsesGetState(t *testing.T) {
	stdoutRead, stdoutWrite := io.Pipe()
	stdinRead, stdinWrite := io.Pipe()
	process := newProcess("session-test", stdoutRead, stdinWrite, nil)

	go func() {
		reader := bufio.NewReader(stdinRead)
		line, err := reader.ReadString('\n')
		if err != nil {
			return
		}
		var request struct {
			Type string `json:"type"`
			Id   string `json:"id"`
		}
		if err := json.Unmarshal([]byte(line), &request); err != nil {
			return
		}
		if request.Type != "get_state" {
			return
		}
		response := `{"id":"` + request.Id + `","type":"response","command":"get_state","success":true,"data":{"model":{"id":"<model>"},"thinkingLevel":"medium","sessionId":"session-1","messageCount":0}}`
		_, _ = stdoutWrite.Write([]byte(response + "\n"))
	}()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := process.handshake(ctx); err != nil {
		t.Fatalf("handshake: %v", err)
	}
	if process.state == nil || process.state.Model == nil || *process.state.Model != "<model>" {
		t.Fatalf("state = %+v", process.state)
	}
	_ = stdinWrite.Close()
	_ = stdoutWrite.Close()
}

func TestHandshakeReportsForkedNativeSessionFile(t *testing.T) {
	stdoutRead, stdoutWrite := io.Pipe()
	stdinRead, stdinWrite := io.Pipe()
	process := newProcess("session-test", stdoutRead, stdinWrite, nil)

	go func() {
		reader := bufio.NewReader(stdinRead)
		line, err := reader.ReadString('\n')
		if err != nil {
			return
		}
		var request struct {
			Id string `json:"id"`
		}
		if err := json.Unmarshal([]byte(line), &request); err != nil {
			return
		}
		response := `{"id":"` + request.Id + `","type":"response","command":"get_state","success":true,"data":{"sessionFile":"/tmp/forked/session.jsonl","sessionId":"session-forked"}}`
		_, _ = stdoutWrite.Write([]byte(response + "\n"))
	}()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := process.handshake(ctx); err != nil {
		t.Fatalf("handshake: %v", err)
	}
	if got := process.NativeSessionFile(); got != "/tmp/forked/session.jsonl" {
		t.Fatalf("native session file = %q, want forked file", got)
	}
	_ = stdinWrite.Close()
	_ = stdoutWrite.Close()
}

func TestHandshakeFailsOnUnsuccessfulResponse(t *testing.T) {
	stdoutRead, stdoutWrite := io.Pipe()
	stdinRead, stdinWrite := io.Pipe()
	process := newProcess("session-test", stdoutRead, stdinWrite, nil)

	go func() {
		reader := bufio.NewReader(stdinRead)
		line, err := reader.ReadString('\n')
		if err != nil {
			return
		}
		var request struct {
			Id string `json:"id"`
		}
		_ = json.Unmarshal([]byte(line), &request)
		_, _ = stdoutWrite.Write([]byte(`{"id":"` + request.Id + `","type":"response","command":"get_state","success":false,"error":{"message":"auth missing"}}` + "\n"))
	}()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := process.handshake(ctx); err == nil || !strings.Contains(err.Error(), "auth missing") {
		t.Fatalf("handshake error = %v, want auth missing", err)
	}
	_ = stdinWrite.Close()
	_ = stdoutWrite.Close()
}
