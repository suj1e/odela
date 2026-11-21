package pi

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func feed(t *testing.T, process *Process, frames ...string) {
	t.Helper()
	for _, frame := range frames {
		var wire wireFrame
		if err := json.Unmarshal([]byte(frame), &wire); err != nil {
			t.Fatalf("decode frame %q: %v", frame, err)
		}
		process.handleFrame(&wire)
	}
}

func drain(process *Process) []protocol.Event {
	var events []protocol.Event
	for len(process.events) > 0 {
		events = append(events, <-process.events)
	}
	return events
}

func assertEventTypes(t *testing.T, events []protocol.Event, want []string) {
	t.Helper()
	var got []string
	for _, event := range events {
		typ, err := event.Discriminator()
		if err != nil {
			t.Fatalf("discriminator: %v", err)
		}
		got = append(got, typ)
	}
	if strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("events = %v, want %v", got, want)
	}
}

func partText(message protocol.Message) string {
	var builder strings.Builder
	for _, part := range message.Parts {
		if part.Type == protocol.MessagePartTypeText && part.Text != nil {
			builder.WriteString(*part.Text)
		}
	}
	return builder.String()
}

func eventMustJSON(t *testing.T, event protocol.Event) []byte {
	t.Helper()
	raw, err := event.MarshalJSON()
	if err != nil {
		t.Fatalf("marshal event: %v", err)
	}
	return raw
}

func command(t *testing.T, raw string) protocol.Command {
	t.Helper()
	var cmd protocol.Command
	if err := json.Unmarshal([]byte(raw), &cmd); err != nil {
		t.Fatalf("decode command %q: %v", raw, err)
	}
	return cmd
}

type nopWriteCloser struct{}

func (nopWriteCloser) Write(p []byte) (int, error) { return len(p), nil }

func (nopWriteCloser) Close() error { return nil }

type writeCollector struct {
	buffer bytes.Buffer
}

func (w *writeCollector) Write(p []byte) (int, error) { return w.buffer.Write(p) }

func (w *writeCollector) Close() error { return nil }

func (w *writeCollector) frames(t *testing.T) []map[string]interface{} {
	t.Helper()
	var frames []map[string]interface{}
	for _, line := range strings.Split(strings.TrimSpace(w.buffer.String()), "\n") {
		if line == "" {
			continue
		}
		var frame map[string]interface{}
		if err := json.Unmarshal([]byte(line), &frame); err != nil {
			t.Fatalf("decode written frame %q: %v", line, err)
		}
		frames = append(frames, frame)
	}
	return frames
}
