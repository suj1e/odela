package omp

import (
	"context"
	"encoding/json"
	"io"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness/ndjson"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func handshakePipe(t *testing.T, ready string) (*Process, io.Writer, <-chan json.RawMessage) {
	t.Helper()
	inReader, inWriter := io.Pipe()
	outReader, outWriter := io.Pipe()
	process := newProcess("s-test", inReader, outWriter, nil)
	outbound := make(chan json.RawMessage, 16)
	t.Cleanup(func() {
		process.start()
		_ = process.Close(context.Background())
		_ = inWriter.Close()
	})
	go func() {
		defer close(outbound)
		reader := ndjson.NewReader(outReader, defaultMaxFrame)
		for {
			raw, err := reader.ReadFrame(context.Background())
			if err != nil {
				return
			}
			outbound <- raw
		}
	}()
	go func() {
		_, _ = inWriter.Write([]byte(ready + "\n"))
	}()
	return process, inWriter, outbound
}

func readOutputFrame(t *testing.T, outbound <-chan json.RawMessage) map[string]interface{} {
	t.Helper()
	select {
	case raw, ok := <-outbound:
		if !ok {
			t.Fatal("outbound stream closed")
		}
		var frame map[string]interface{}
		if err := json.Unmarshal(raw, &frame); err != nil {
			t.Fatal(err)
		}
		return frame
	case <-time.After(eventTimeout):
		t.Fatal("timed out waiting for outbound frame")
		return nil
	}
}

func TestHandshakeWithoutV2(t *testing.T) {
	process, _, output := handshakePipe(t, `{"type":"ready","protocolVersion":1,"supportedProtocolVersions":[1],"maxFrameBytes":1048576}`)
	if err := process.handshake(context.Background()); err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"get_state", "set_ask_dialog", "set_subagent_subscription", "get_available_commands"} {
		frame := readOutputFrame(t, output)
		if frame["type"] != want {
			t.Fatalf("frame = %v, want %s", frame["type"], want)
		}
	}
}

func TestHandshakeNegotiatesV2WhenSupported(t *testing.T) {
	process, _, output := handshakePipe(t, `{"type":"ready","protocolVersion":1,"supportedProtocolVersions":[1,2],"maxFrameBytes":1048576,"maxReassembledFrameBytes":67108864}`)
	if err := process.handshake(context.Background()); err != nil {
		t.Fatal(err)
	}
	first := readOutputFrame(t, output)
	if first["type"] != "negotiate_protocol" || first["protocolVersion"] != float64(2) {
		t.Fatalf("first frame = %v, want negotiate_protocol v2", first)
	}
	for _, want := range []string{"get_state", "set_ask_dialog", "set_subagent_subscription", "get_available_commands"} {
		frame := readOutputFrame(t, output)
		if frame["type"] != want {
			t.Fatalf("frame = %v, want %s", frame["type"], want)
		}
	}
}

func TestFailedV2NegotiationKeepsV1(t *testing.T) {
	process, input, output := handshakePipe(t, `{"type":"ready","protocolVersion":1,"supportedProtocolVersions":[1,2],"maxFrameBytes":1048576,"maxReassembledFrameBytes":67108864}`)
	if err := process.handshake(context.Background()); err != nil {
		t.Fatal(err)
	}
	// Drain the bootstrap frames so the pipe does not block.
	for range 5 {
		readOutputFrame(t, output)
	}
	process.start()
	if _, err := input.Write([]byte(`{"type":"response","id":"protocol","command":"negotiate_protocol","success":false,"error":"v2 disabled"}` + "\n")); err != nil {
		t.Fatal(err)
	}
	if _, err := input.Write([]byte(`{"type":"command_output","text":"still v1"}` + "\n")); err != nil {
		t.Fatal(err)
	}
	events := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeCommandOutput)
	})
	if len(events) == 0 {
		t.Fatal("no command output event")
	}
	for _, event := range events {
		if eventType(t, event) == string(protocol.EventTypeError) {
			t.Fatalf("failed optional negotiation emitted an error: %+v", event)
		}
	}
}
