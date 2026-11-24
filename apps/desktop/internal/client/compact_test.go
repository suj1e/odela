package client

import (
	"context"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func TestSessionCompactCommandShape(t *testing.T) {
	cmd, err := sessionCompactCommand("compact-1", "ses_1", "  keep the API decisions  ")
	if err != nil {
		t.Fatalf("command: %v", err)
	}
	value, err := cmd.AsCommandSessionCompact()
	if err != nil {
		t.Fatalf("not a compact command: %v", err)
	}
	if value.Id != "compact-1" || value.SessionId != "ses_1" ||
		value.Type != protocol.CommandTypeSessionCompact {
		t.Fatalf("compact command = %+v", value)
	}
	if value.CustomInstructions == nil || *value.CustomInstructions != "keep the API decisions" {
		t.Fatalf("instructions = %v, want trimmed", value.CustomInstructions)
	}

	plain, err := sessionCompactCommand("compact-2", "ses_1", "   ")
	if err != nil {
		t.Fatalf("plain command: %v", err)
	}
	empty, err := plain.AsCommandSessionCompact()
	if err != nil {
		t.Fatalf("not a compact command: %v", err)
	}
	if empty.CustomInstructions != nil {
		t.Fatalf("instructions = %v, want unset", *empty.CustomInstructions)
	}
}

func TestSessionCompactErrorIsReadable(t *testing.T) {
	err := sessionCompactError(protocol.Response{
		Ok:    false,
		Error: &protocol.Error{Message: "compaction is not available"},
	})
	if err == nil || !strings.Contains(err.Error(), "client: session compact: compaction is not available") {
		t.Fatalf("error = %v", err)
	}
	bare := sessionCompactError(protocol.Response{Ok: false})
	if bare == nil || !strings.Contains(bare.Error(), "client: session compact failed") {
		t.Fatalf("bare error = %v", bare)
	}
}

func TestFakeSessionCompactRecordsInstructions(t *testing.T) {
	fake := NewFake()
	if err := fake.SessionCompact(context.Background(), "  keep open tasks  "); err != nil {
		t.Fatalf("compact: %v", err)
	}
	fake.mu.Lock()
	calls, instructions := fake.compactCalls, fake.compactInstructions
	fake.mu.Unlock()
	if calls != 1 || instructions != "keep open tasks" {
		t.Fatalf("calls = %d, instructions = %q", calls, instructions)
	}
}
