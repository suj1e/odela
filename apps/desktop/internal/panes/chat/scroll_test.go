package chat

import (
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func scrollToTop(t *testing.T, tt *ui.Tester) {
	t.Helper()
	tt.Scroll(450, 180, 0, -4000)
	tt.Frame()
	tt.Frame()
}

func appendUser(t *testing.T, pane *Pane, text string) {
	t.Helper()
	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventMessageCompleted(protocol.EventMessageCompleted{
			Seq: 100, SessionId: "s", Type: protocol.EventTypeMessageCompleted,
			Message: protocol.Message{
				Id: "u", SessionId: "s", Role: protocol.MessageRoleUser,
				CreatedAt: time.Now(),
				Parts: []protocol.MessagePart{{
					Id: "p", Text: &text, Type: protocol.MessagePartTypeText,
				}},
			},
		})
	}))
}

func TestSendForcesScrollToEnd(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	pane.Seed(longSnapshot(12))
	tt := ui.NewTester(pane.View, 900, 400)
	tt.Frame()
	tt.Frame()
	if pane.scroll.MaxY <= 0 {
		t.Fatalf("no overflow: maxY=%v", pane.scroll.MaxY)
	}
	scrollToTop(t, tt)
	if pane.scroll.Y >= pane.scroll.MaxY-8 {
		t.Fatalf("scroll did not leave the end: y=%v max=%v", pane.scroll.Y, pane.scroll.MaxY)
	}

	pane.prompt = "new message"
	if !pane.sendText(pane.prompt) {
		t.Fatal("sendText failed")
	}
	tt.Frame()
	tt.Frame()
	if !pane.follow {
		t.Fatal("sending did not resume following")
	}
	if pane.scroll.Y < pane.scroll.MaxY-2 {
		t.Fatalf("send did not scroll to end: y=%v max=%v", pane.scroll.Y, pane.scroll.MaxY)
	}
}

func TestScrollUpShowsJumpAndClickReturns(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	pane.Seed(longSnapshot(12))
	tt := ui.NewTester(pane.View, 900, 400)
	tt.Frame()
	tt.Frame()
	scrollToTop(t, tt)
	if pane.follow {
		t.Fatal("still following after scrolling up")
	}
	if _, ok := tt.Find("Jump to latest"); !ok {
		t.Fatalf("jump button missing: %q", tt.Texts())
	}
	if err := tt.Click("Jump to latest"); err != nil {
		t.Fatalf("click jump: %v", err)
	}
	tt.Frame()
	tt.Frame()
	if !pane.follow {
		t.Fatal("jump did not resume following")
	}
	if pane.scroll.Y < pane.scroll.MaxY-2 {
		t.Fatalf("jump did not reach end: y=%v max=%v", pane.scroll.Y, pane.scroll.MaxY)
	}
	if _, ok := tt.Find("Jump to latest"); ok {
		t.Fatal("jump button stayed at the end")
	}
}

func TestNewMessageFollowsOnlyAtBottom(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	pane.Seed(longSnapshot(12))
	tt := ui.NewTester(pane.View, 900, 400)
	tt.Frame()
	tt.Frame()

	appendUser(t, pane, "at bottom")
	tt.Frame()
	tt.Frame()
	if !pane.follow || pane.scroll.Y < pane.scroll.MaxY-2 {
		t.Fatalf("did not follow at bottom: y=%v max=%v follow=%v", pane.scroll.Y, pane.scroll.MaxY, pane.follow)
	}

	scrollToTop(t, tt)
	before := pane.scroll.Y
	appendUser(t, pane, "scrolled up")
	tt.Frame()
	tt.Frame()
	if pane.follow {
		t.Fatal("scrolled-up view resumed following")
	}
	if pane.scroll.Y > before+4 {
		t.Fatalf("scrolled-up view jumped: before=%v after=%v max=%v", before, pane.scroll.Y, pane.scroll.MaxY)
	}
}

func TestStreamingDoesNotStealScroll(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	pane.Seed(longSnapshot(12))
	tt := ui.NewTester(pane.View, 900, 400)
	tt.Frame()
	tt.Frame()
	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventTurnStarted(protocol.EventTurnStarted{
			Seq: 1, SessionId: "s", TurnId: "t1",
			Type: protocol.EventTypeTurnStarted,
		})
	}))
	tt.Frame()
	scrollToTop(t, tt)
	before := pane.scroll.Y

	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventMessageDelta(protocol.EventMessageDelta{
			Seq: 2, Delta: "streaming", MessageId: "m1", Part: protocol.MessageDeltaPartText,
			SessionId: "s", TurnId: "t1", Type: protocol.EventTypeMessageDelta,
		})
	}))
	tt.Frame()
	tt.Frame()
	if pane.follow {
		t.Fatal("streaming resumed auto-follow while scrolled up")
	}
	if pane.scroll.Y > before+4 {
		t.Fatalf("streaming moved scroll: before=%v after=%v", before, pane.scroll.Y)
	}
}

func TestWheelLeavesBottomSmoothly(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	pane.Seed(longSnapshot(12))
	tt := ui.NewTester(pane.View, 900, 400)
	tt.Frame()
	tt.Frame()
	if pane.scroll.MaxY <= 0 {
		t.Fatalf("no overflow: maxY=%v", pane.scroll.MaxY)
	}
	tt.Move(450, 180)
	tt.Wheel(450, 180, 0, -80)
	tt.Advance(200 * time.Millisecond)
	tt.Frame()
	if pane.scroll.Y >= pane.scroll.MaxY-8 {
		t.Fatalf("wheel did not leave the end: y=%v max=%v", pane.scroll.Y, pane.scroll.MaxY)
	}
	if pane.follow {
		t.Fatal("wheel still follows the end")
	}
}
