package omp

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness/ndjson"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

const eventTimeout = 3 * time.Second

type fixtureLine struct {
	Dir   string          `json:"dir"`
	Frame json.RawMessage `json:"frame"`
}

func loadFixture(t *testing.T, name string) []fixtureLine {
	t.Helper()
	payload, err := os.ReadFile(filepath.Join("testdata", name))
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	lines := make([]fixtureLine, 0, 160)
	for _, raw := range bytes.Split(payload, []byte("\n")) {
		raw = bytes.TrimSpace(raw)
		if len(raw) == 0 {
			continue
		}
		var meta struct {
			Meta json.RawMessage `json:"_meta"`
		}
		if err := json.Unmarshal(raw, &meta); err != nil {
			t.Fatalf("decode fixture line: %v", err)
		}
		if len(meta.Meta) > 0 {
			continue
		}
		var line fixtureLine
		if err := json.Unmarshal(raw, &line); err != nil {
			t.Fatalf("decode fixture frame: %v", err)
		}
		lines = append(lines, line)
	}
	return lines
}

func frameObject(t *testing.T, raw json.RawMessage) map[string]interface{} {
	t.Helper()
	var object map[string]interface{}
	if err := json.Unmarshal(raw, &object); err != nil {
		t.Fatalf("decode frame: %v", err)
	}
	return object
}

// newTestProcess wires a Process to in-memory pipes and completes the ready
// handshake, mirroring what Spawn does around the real subprocess.
func newTestProcess(t *testing.T, ready json.RawMessage) (*Process, io.Writer, <-chan json.RawMessage) {
	t.Helper()
	inReader, inWriter := io.Pipe()
	outReader, outWriter := io.Pipe()
	process := newProcess("s-test", inReader, outWriter, nil)

	rawOutbound := make(chan json.RawMessage, 64)
	go func() {
		defer close(rawOutbound)
		reader := ndjson.NewReader(outReader, defaultMaxFrame)
		for {
			frame, err := reader.ReadFrame(context.Background())
			if err != nil {
				return
			}
			rawOutbound <- frame
		}
	}()

	// The process now requires v2. Answer its negotiation before exposing the
	// bootstrap frames, so existing tests keep seeing get_state first.
	outbound := make(chan json.RawMessage, 64)
	go func() {
		defer close(outbound)
		for raw := range rawOutbound {
			var frame map[string]interface{}
			if json.Unmarshal(raw, &frame) == nil && frame["type"] == "negotiate_protocol" {
				id, _ := frame["id"].(string)
				response, _ := json.Marshal(map[string]interface{}{
					"type":    "response",
					"id":      id,
					"command": "negotiate_protocol",
					"success": true,
					"data":    map[string]interface{}{"protocolVersion": 2},
				})
				if _, err := inWriter.Write(append(response, '\n')); err != nil {
					return
				}
				continue
			}
			outbound <- raw
		}
	}()

	readyWriterDone := make(chan struct{})
	go func() {
		defer close(readyWriterDone)
		_, _ = inWriter.Write(append(ready, '\n'))
	}()
	if err := process.handshake(context.Background()); err != nil {
		t.Fatalf("handshake: %v", err)
	}
	<-readyWriterDone
	process.start()
	t.Cleanup(func() {
		_ = process.Close(context.Background())
		_ = inWriter.Close()
	})
	return process, inWriter, outbound
}

func waitOutbound(t *testing.T, outbound <-chan json.RawMessage) map[string]interface{} {
	t.Helper()
	select {
	case raw, ok := <-outbound:
		if !ok {
			t.Fatal("outbound frame stream closed")
		}
		return frameObject(t, raw)
	case <-time.After(eventTimeout):
		t.Fatal("timed out waiting for outbound frame")
		return nil
	}
}

// feedUntil writes OMP->host frames from cursor through the first frame that
// matches pred and returns the new cursor. Host->omp fixture frames are skipped:
// the test drives those through Process.Send.
func feedUntil(t *testing.T, writer io.Writer, lines []fixtureLine, cursor int, pred func(map[string]interface{}) bool) int {
	t.Helper()
	for index := cursor; index < len(lines); index++ {
		line := lines[index]
		if line.Dir != "omp->host" {
			continue
		}
		if _, err := writer.Write(append(line.Frame, '\n')); err != nil {
			t.Fatalf("feed frame %d: %v", index, err)
		}
		if pred != nil && pred(frameObject(t, line.Frame)) {
			return index + 1
		}
	}
	return len(lines)
}

func nextEvent(t *testing.T, events <-chan protocol.Event) protocol.Event {
	t.Helper()
	select {
	case event, ok := <-events:
		if !ok {
			t.Fatal("event stream closed")
		}
		return event
	case <-time.After(eventTimeout):
		t.Fatal("timed out waiting for event")
		return protocol.Event{}
	}
}

func drainUntil(t *testing.T, events <-chan protocol.Event, pred func(protocol.Event) bool) []protocol.Event {
	t.Helper()
	collected := make([]protocol.Event, 0, 16)
	for {
		event := nextEvent(t, events)
		collected = append(collected, event)
		if pred(event) {
			return collected
		}
	}
}

func waitFor(t *testing.T, condition func() bool) {
	t.Helper()
	deadline := time.Now().Add(eventTimeout)
	for time.Now().Before(deadline) {
		if condition() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("condition not met before timeout")
}

func eventType(t *testing.T, event protocol.Event) string {
	t.Helper()
	disc, err := event.Discriminator()
	if err != nil {
		t.Fatalf("event discriminator: %v", err)
	}
	return disc
}

func byType(t *testing.T, events []protocol.Event, want string) []protocol.Event {
	t.Helper()
	matched := make([]protocol.Event, 0)
	for _, event := range events {
		if eventType(t, event) == want {
			matched = append(matched, event)
		}
	}
	return matched
}

func commandPrompt(id, sessionID, text string) protocol.Command {
	value := protocol.CommandPrompt{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Text:            text,
		Type:            protocol.CommandTypePrompt,
	}
	var command protocol.Command
	if err := command.FromCommandPrompt(value); err != nil {
		panic(err)
	}
	return command
}

func commandAbort(id, sessionID string) protocol.Command {
	value := protocol.CommandAbort{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeAbort,
	}
	var command protocol.Command
	if err := command.FromCommandAbort(value); err != nil {
		panic(err)
	}
	return command
}

func commandUIResponse(id, sessionID, requestID, value string) protocol.Command {
	var answer protocol.UiAnswer
	if err := answer.FromUiAnswer0(protocol.UiAnswer0{Value: value}); err != nil {
		panic(err)
	}
	response := protocol.CommandUiResponse{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		RequestId:       requestID,
		Action:          protocol.UiResponseActionSubmit,
		Answer:          &answer,
		Type:            protocol.CommandTypeUiResponse,
	}
	var command protocol.Command
	if err := command.FromCommandUiResponse(response); err != nil {
		panic(err)
	}
	return command
}
