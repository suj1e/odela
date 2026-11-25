package omp

import (
	"context"
	"encoding/json"
	"io"
	"strings"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness/ndjson"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func handshakePipe(t *testing.T, ready string) (*Process, io.Writer, io.ReadCloser) {
	t.Helper()
	inReader, inWriter := io.Pipe()
	outReader, outWriter := io.Pipe()
	process := newProcess("s-test", inReader, outWriter, nil)
	t.Cleanup(func() {
		process.start()
		_ = process.Close(context.Background())
		_ = inWriter.Close()
	})
	go func() {
		_, _ = inWriter.Write([]byte(ready + "\n"))
	}()
	return process, inWriter, outReader
}

func respondNegotiate(t *testing.T, out io.Reader, in io.Writer, success bool) {
	t.Helper()
	reader := ndjson.NewReader(out, defaultMaxFrame)
	raw, err := reader.ReadFrame(context.Background())
	if err != nil {
		return
	}
	var frame map[string]interface{}
	if json.Unmarshal(raw, &frame) != nil || frame["type"] != "negotiate_protocol" {
		return
	}
	response := map[string]interface{}{
		"type":    "response",
		"id":      frame["id"],
		"command": "negotiate_protocol",
		"success": success,
	}
	if success {
		response["data"] = map[string]interface{}{"protocolVersion": 2}
	}
	payload, _ := json.Marshal(response)
	_, _ = in.Write(append(payload, '\n'))
}

func TestHandshakeRequiresV2(t *testing.T) {
	process, _, _ := handshakePipe(t, `{"type":"ready","protocolVersion":1,"supportedProtocolVersions":[1],"maxFrameBytes":1048576,"maxReassembledFrameBytes":67108864}`)
	err := process.handshake(context.Background())
	if err == nil || !strings.Contains(err.Error(), "protocol v2") {
		t.Fatalf("handshake error = %v, want required v2", err)
	}
}

func TestHandshakeNegotiationFailure(t *testing.T) {
	process, input, output := handshakePipe(t, `{"type":"ready","protocolVersion":1,"supportedProtocolVersions":[1,2],"maxFrameBytes":1048576,"maxReassembledFrameBytes":67108864}`)
	go respondNegotiate(t, output, input, false)
	err := process.handshake(context.Background())
	if err == nil || !strings.Contains(err.Error(), "rejected") {
		t.Fatalf("handshake error = %v, want rejected negotiation", err)
	}
}

func TestHandshakeNegotiationSuccess(t *testing.T) {
	process, input, output := handshakePipe(t, `{"type":"ready","protocolVersion":1,"supportedProtocolVersions":[1,2],"maxFrameBytes":1048576,"maxReassembledFrameBytes":67108864}`)
	done := make(chan error, 1)
	go func() {
		done <- respondNegotiateBytes(output, input, true)
	}()
	if err := process.handshake(context.Background()); err != nil {
		t.Fatal(err)
	}
	select {
	case err := <-done:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(eventTimeout):
		t.Fatal("negotiation responder did not finish")
	}
}

func TestHandshakeBuffersStartupFrame(t *testing.T) {
	process, input, output := handshakePipe(t, `{"type":"ready","protocolVersion":1,"supportedProtocolVersions":[1,2],"maxFrameBytes":1048576,"maxReassembledFrameBytes":67108864}`)
	go func() {
		reader := ndjson.NewReader(output, defaultMaxFrame)
		raw, err := reader.ReadFrame(context.Background())
		if err != nil {
			return
		}
		var request map[string]interface{}
		if json.Unmarshal(raw, &request) != nil {
			return
		}
		// Real OMP interleaves startup events before the negotiation response.
		_, _ = input.Write([]byte(`{"type":"available_commands_update","commands":[{"name":"interleaved"}]}` + "\n"))
		response := map[string]interface{}{
			"type":    "response",
			"id":      request["id"],
			"command": "negotiate_protocol",
			"success": true,
			"data":    map[string]interface{}{"protocolVersion": 2},
		}
		payload, _ := json.Marshal(response)
		_, _ = input.Write(append(payload, '\n'))
		for range 4 {
			if _, err := reader.ReadFrame(context.Background()); err != nil {
				return
			}
		}
	}()
	if err := process.handshake(context.Background()); err != nil {
		t.Fatal(err)
	}
	process.start()
	events := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeCommandsUpdated)
	})
	got, err := events[len(events)-1].AsEventCommandsUpdated()
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Commands) != 1 || got.Commands[0].Name != "interleaved" {
		t.Fatalf("commands = %+v, want interleaved", got.Commands)
	}
}

func respondNegotiateBytes(out io.Reader, in io.Writer, success bool) error {
	reader := ndjson.NewReader(out, defaultMaxFrame)
	raw, err := reader.ReadFrame(context.Background())
	if err != nil {
		return err
	}
	var frame map[string]interface{}
	if err := json.Unmarshal(raw, &frame); err != nil {
		return err
	}
	response := map[string]interface{}{
		"type":    "response",
		"id":      frame["id"],
		"command": "negotiate_protocol",
		"success": success,
	}
	if success {
		response["data"] = map[string]interface{}{"protocolVersion": 2}
	}
	payload, err := json.Marshal(response)
	if err != nil {
		return err
	}
	if _, err := in.Write(append(payload, '\n')); err != nil {
		return err
	}
	if !success {
		return nil
	}
	for range 4 {
		if _, err := reader.ReadFrame(context.Background()); err != nil {
			return err
		}
	}
	return nil
}
