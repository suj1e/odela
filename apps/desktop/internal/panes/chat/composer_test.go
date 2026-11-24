package chat

import (
	"strings"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/client"
)

func TestComposerInputHeightGrowsAndCaps(t *testing.T) {
	if got := composerInputHeight("one line", 0, 0); got != composerMinInput {
		t.Fatalf("single line = %v, want %v", got, composerMinInput)
	}
	if got := composerInputHeight("one\ntwo", 0, 0); got <= composerMinInput {
		t.Fatalf("two lines = %v, want more than %v", got, composerMinInput)
	}
	if got := composerInputHeight(strings.Repeat("line\n", 40), 0, 0); got != composerMaxInput {
		t.Fatalf("long draft = %v, want cap %v", got, composerMaxInput)
	}
	if got := composerInputHeight("one line", 90, 0); got != 90 {
		t.Fatalf("manual floor = %v, want 90", got)
	}
	if got := composerInputHeight("one line", 300, 0); got != 300 {
		t.Fatalf("manual floor above cap = %v, want 300", got)
	}
}

func TestModelDisplayItemsKeepRecentsAndProviderGroups(t *testing.T) {
	rows := []client.ModelPickerRow{
		{Provider: "commandcode", ID: "a", Name: "Recent"},
		{Provider: "zhipu", ID: "b", Name: "GLM"},
		{Provider: "zhipu", ID: "c", Name: "GLM Air"},
	}
	items, hidden := modelDisplayItems(rows, 1, "", false)
	if hidden != 0 {
		t.Fatalf("hidden = %d, want 0", hidden)
	}
	if len(items) == 0 || items[0].header == "" {
		t.Fatalf("items = %+v, want a recent header first", items)
	}
	counts := map[string]int{}
	providers := map[string]bool{}
	for _, item := range items {
		if item.isHeader() {
			providers[item.header] = true
			continue
		}
		counts[item.row.ID]++
	}
	if counts["a"] != 1 {
		t.Fatalf("recent row appears %d times, want once", counts["a"])
	}
	if counts["b"] != 1 || counts["c"] != 1 {
		t.Fatalf("model counts = %v, want b and c once", counts)
	}
	if !providers["zhipu"] {
		t.Fatalf("headers = %v, want provider group", providers)
	}
}

func TestModelDisplayItemsFilterAndLimit(t *testing.T) {
	rows := make([]client.ModelPickerRow, 0, 10)
	for i := 0; i < 10; i++ {
		provider := "zhipu"
		if i%2 == 0 {
			provider = "commandcode"
		}
		rows = append(rows, client.ModelPickerRow{
			Provider: provider,
			ID:       "model-" + string(rune('a'+i)),
			Name:     "Model " + string(rune('A'+i)),
		})
	}
	items, hidden := modelDisplayItems(rows, 0, "", false)
	if hidden != 2 {
		t.Fatalf("hidden = %d, want 2", hidden)
	}
	shown := 0
	for _, item := range items {
		if !item.isHeader() {
			shown++
		}
	}
	if shown != 8 {
		t.Fatalf("shown = %d, want 8", shown)
	}
	filtered, hidden := modelDisplayItems(rows, 0, "zhipu", false)
	if hidden != 0 {
		t.Fatalf("search hidden = %d, want 0", hidden)
	}
	for _, item := range filtered {
		if !item.isHeader() && item.row.Provider != "zhipu" {
			t.Fatalf("search kept %+v, want zhipu only", item.row)
		}
	}
}

func TestComposerToolbarFitsNarrowWindow(t *testing.T) {
	for _, width := range []int{760, 420, 360} {
		pane := New(&captureClient{}, "s")
		pane.SetMeta(Meta{Folder: `D:\dev\odela-dev\odela`, Branch: "feat/composer-redesign", Model: "commandcode/deepseek/deepseek-v4.1-flash", Thinking: "low"})
		tt := ui.NewTester(pane.View, width, 480)
		tt.Frame()
		send, ok := tt.Find("发送")
		if !ok {
			t.Fatalf("%dpx: send button missing", width)
		}
		if send.X < 0 || send.X+send.W > float32(width) {
			t.Fatalf("%dpx: send outside window: %+v", width, send)
		}
		if _, ok := tt.Find("Message"); !ok {
			t.Fatalf("%dpx: message input missing", width)
		}
		pane.Close()
	}
}

func TestComposerInputHeightUsesMeasuredWrappedRows(t *testing.T) {
	if got := composerInputHeight("one wrapped paragraph", 0, 140); got != 140 {
		t.Fatalf("measured height = %v, want 140", got)
	}
	if got := composerInputHeight("one wrapped paragraph", 0, 500); got != composerMaxInput {
		t.Fatalf("measured cap = %v, want %v", got, composerMaxInput)
	}
}

func TestComposerEditorPaintsNoSecondSurface(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	tt := ui.NewTester(pane.View, 900, 600)
	tt.Frame()
	pane.mu.Lock()
	theme := pane.composerTheme
	pane.mu.Unlock()
	if theme == nil {
		t.Fatal("editor theme was not built")
	}
	if theme.Background != colComposer {
		t.Fatalf("editor background = %v, want composer surface %v", theme.Background, colComposer)
	}
}
