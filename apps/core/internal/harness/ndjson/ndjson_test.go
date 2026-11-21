package ndjson

import (
	"bytes"
	"context"
	"errors"
	"strings"
	"testing"
)

func TestReadWriteFrames(t *testing.T) {
	var buffer bytes.Buffer
	writer := NewWriter(&buffer, 64)
	ctx := context.Background()
	for _, frame := range []string{`{"a":1}`, `{"b":2}`} {
		if err := writer.WriteFrame(ctx, []byte(frame)); err != nil {
			t.Fatalf("write %s: %v", frame, err)
		}
	}
	reader := NewReader(&buffer, 64)
	for _, want := range []string{`{"a":1}`, `{"b":2}`} {
		frame, err := reader.ReadFrame(ctx)
		if err != nil {
			t.Fatalf("read: %v", err)
		}
		if string(frame) != want {
			t.Fatalf("frame = %q, want %q", frame, want)
		}
	}
}

func TestOversizeFrameRejected(t *testing.T) {
	reader := NewReader(strings.NewReader("123456789\n"), 8)
	if _, err := reader.ReadFrame(context.Background()); !errors.Is(err, ErrFrameTooLarge) {
		t.Fatalf("read error = %v, want ErrFrameTooLarge", err)
	}
	var buffer bytes.Buffer
	writer := NewWriter(&buffer, 8)
	if err := writer.WriteFrame(context.Background(), []byte("123456789")); !errors.Is(err, ErrFrameTooLarge) {
		t.Fatalf("write error = %v, want ErrFrameTooLarge", err)
	}
	if buffer.Len() != 0 {
		t.Fatalf("writer emitted %d bytes for rejected frame", buffer.Len())
	}
}

func TestContextCancellation(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	reader := NewReader(strings.NewReader("{}\n"), 64)
	if _, err := reader.ReadFrame(ctx); !errors.Is(err, context.Canceled) {
		t.Fatalf("read error = %v, want context.Canceled", err)
	}
	writer := NewWriter(&bytes.Buffer{}, 64)
	if err := writer.WriteFrame(ctx, []byte("{}")); !errors.Is(err, context.Canceled) {
		t.Fatalf("write error = %v, want context.Canceled", err)
	}
}
