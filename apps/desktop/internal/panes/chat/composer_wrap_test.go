package chat

import (
	"strings"
	"testing"

	"github.com/egoist/mygo/ui"
)

func TestComposerWrappedTextGrows(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	pane.prompt = strings.Repeat("word ", 90)
	tt := ui.NewTester(pane.View, 800, 600)
	for i := 0; i < 3; i++ {
		tt.Frame()
	}
	area, ok := tt.Find("Message")
	if !ok {
		t.Fatal("composer editor not found")
	}
	if area.H <= composerMinInput {
		t.Fatalf("wrapped input height = %v, want more than %v", area.H, composerMinInput)
	}
	if area.H > composerMaxInput {
		t.Fatalf("wrapped input height = %v, want at most %v", area.H, composerMaxInput)
	}
}
