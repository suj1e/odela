package main

import (
	"strings"
	"testing"
)

func TestVersionAndArgumentValidation(t *testing.T) {
	if strings.TrimSpace(version) == "" {
		t.Fatal("version must not be empty")
	}
	if err := run([]string{"--version"}); err != nil {
		t.Fatalf("--version returned error: %v", err)
	}
	if err := run([]string{"unexpected"}); err == nil || !strings.Contains(err.Error(), "unexpected argument") {
		t.Fatalf("unexpected argument error = %v", err)
	}
	if err := run([]string{"--no-such-flag"}); err == nil {
		t.Fatal("unknown flag should return error")
	}
}
