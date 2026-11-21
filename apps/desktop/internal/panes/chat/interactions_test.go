package chat

import (
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func longSnapshot(count int) protocol.SessionSnapshot {
	var messages []protocol.Message
	for i := 0; i < count; i++ {
		user := strings.Repeat("问题", 6) + " " + string(rune('A'+i))
		answer := strings.Repeat("回答内容。", 20)
		messages = append(messages, protocol.Message{
			Id: "u", SessionId: "s", Role: protocol.MessageRoleUser,
			CreatedAt: time.Now(),
			Parts: []protocol.MessagePart{{
				Id: "p", Text: &user, Type: protocol.MessagePartTypeText,
			}},
		})
		messages = append(messages, protocol.Message{
			Id: "a", SessionId: "s", Role: protocol.MessageRoleAssistant,
			CreatedAt: time.Now(),
			Parts: []protocol.MessagePart{{
				Id: "p", Text: &answer, Type: protocol.MessagePartTypeText,
			}},
		})
	}
	return protocol.SessionSnapshot{Seq: 10, Messages: messages}
}

func TestMinimapTicksScrollAndPreview(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	pane.Seed(longSnapshot(30))
	tt := ui.NewTester(pane.View, 900, 400)
	tt.Frame()

	initialActive := pane.activeTick
	if initialActive < 0 || initialActive >= 30 {
		t.Fatalf("initial active tick = %d", initialActive)
	}
	if _, ok := tt.Find("Go to message 30"); !ok {
		t.Fatalf("texts/ticks missing last tick: %q", tt.Texts())
	}
	if pane.scroll.MaxY <= 0 {
		t.Fatalf("transcript did not overflow: maxY=%v", pane.scroll.MaxY)
	}
	if err := tt.Click("Go to message 1"); err != nil {
		t.Fatalf("click first tick: %v", err)
	}
	tt.Frame()
	tt.Frame()
	if pane.scroll.Y >= pane.scroll.MaxY-8 {
		t.Fatalf("scroll.Y = %v of %v, clicking a tick did not scroll", pane.scroll.Y, pane.scroll.MaxY)
	}
	if pane.activeTick >= initialActive {
		t.Fatalf("active tick %d did not follow scroll from %d", pane.activeTick, initialActive)
	}

	// Hovering a tick shows its first line in a tooltip.
	r, ok := tt.Find("Go to message 1")
	if !ok {
		t.Fatal("first tick not found")
	}
	tt.Move(r.X+r.W/2, r.Y+r.H/2)
	tt.Frame()
	tt.Advance(2 * time.Second)
	tt.Frame()
	if !tt.HasText("问题问题问题问题问题问题 A") {
		t.Fatalf("texts %q missing tick preview", tt.Texts())
	}
}

func TestMinimapSparseSingleTick(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	msg := "只有一条用户消息"
	pane.Seed(protocol.SessionSnapshot{Seq: 1, Messages: []protocol.Message{{
		Id: "u", SessionId: "s", Role: protocol.MessageRoleUser,
		CreatedAt: time.Now(),
		Parts: []protocol.MessagePart{{
			Id: "p", Text: &msg, Type: protocol.MessagePartTypeText,
		}},
	}}})
	tt := ui.NewTester(pane.View, 700, 500)
	tt.Frame()
	if !pane.sparseTicks {
		t.Fatal("single tick is not marked sparse")
	}
}

func TestComposerDragKeyboardAndPersistence(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	tt := ui.NewTester(pane.View, 900, 700)
	tt.Frame()

	grip, ok := tt.Find("Resize composer")
	if !ok {
		t.Fatal("composer grip not found")
	}
	x, y := grip.X+grip.W/2, grip.Y+grip.H/2

	tt.Press(x, y)
	tt.Frame()
	tt.Move(x, y-40)
	tt.Frame()
	tt.Release(x, y-40)
	tt.Frame()
	if got := pane.composerHeight(); got < 70 {
		t.Fatalf("composer height = %v after drag, want ~78", got)
	}

	// Up and Down step by 24 while the grip has the focus.
	before := pane.composerHeight()
	grip, ok = tt.Find("Resize composer")
	if !ok {
		t.Fatal("composer grip lost after drag")
	}
	tt.ClickAt(grip.X+grip.W/2, grip.Y+grip.H/2)
	tt.Frame()
	tt.Key(0, ui.KeyUp)
	tt.Frame()
	if got := pane.composerHeight(); got != before+24 {
		t.Fatalf("height after Up = %v, want %v", got, before+24)
	}
	tt.Key(0, ui.KeyDown)
	tt.Frame()
	if got := pane.composerHeight(); got != before {
		t.Fatalf("height after Down = %v, want %v", got, before)
	}

	// The height survives a new frame from the same pane (shell-owned state).
	persisted := pane.composerHeight()
	tt2 := ui.NewTester(pane.View, 900, 700)
	if _, ok := tt2.Find("Resize composer"); !ok {
		t.Fatal("rebuilt composer lost its grip")
	}
	if pane.composerHeight() != persisted {
		t.Fatalf("height reset from %v to %v", persisted, pane.composerHeight())
	}
}

func TestComposerHeightClamps(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	pane.setComposerHeight(5)
	if got := pane.composerHeight(); got != 30 {
		t.Fatalf("min height = %v, want 30", got)
	}
	pane.setComposerHeight(900)
	if got := pane.composerHeight(); got != 420 {
		t.Fatalf("max height = %v, want 420", got)
	}
}

func TestAssistantActionsAppearOnHoverAndCopy(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	text := "这是回答正文"
	pane.Seed(protocol.SessionSnapshot{Seq: 1, Messages: []protocol.Message{{
		Id: "a", SessionId: "s", Role: protocol.MessageRoleAssistant,
		CreatedAt: time.Now(),
		Parts: []protocol.MessagePart{{
			Id: "p", Text: &text, Type: protocol.MessagePartTypeText,
		}},
	}}})
	tt := ui.NewTester(pane.View, 800, 600)
	tt.Frame()
	r, ok := tt.Find(text)
	if !ok {
		t.Fatal("answer text not found")
	}
	tt.Move(r.X+r.W/2, r.Y+r.H/2)
	tt.Frame()
	if err := tt.Click("Copy"); err != nil {
		t.Fatalf("copy after hover: %v", err)
	}
	if got := tt.Clipboard(); got != text {
		t.Fatalf("clipboard = %q, want %q", got, text)
	}
}

func TestComposerDoubleClickResets(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	pane.setComposerHeight(180)
	tt := ui.NewTester(pane.View, 900, 700)
	tt.Frame()
	if err := tt.Click("Resize composer"); err != nil {
		t.Fatalf("first click: %v", err)
	}
	tt.Frame()
	if err := tt.Click("Resize composer"); err != nil {
		t.Fatalf("second click: %v", err)
	}
	tt.Frame()
	if got := pane.composerHeight(); got != 38 {
		t.Fatalf("height after double click = %v, want 38", got)
	}
}

func TestMinimapActiveTickAtBottom(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	pane.Seed(longSnapshot(4))
	tt := ui.NewTester(pane.View, 800, 500)
	tt.Frame()
	if pane.activeTick != 3 {
		t.Fatalf("active tick at bottom = %d, want 3", pane.activeTick)
	}
}
