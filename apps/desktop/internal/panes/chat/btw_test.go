package chat

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

type btwAskCall struct {
	question string
	recordID string
}

type btwTestClient struct {
	captureClient

	btwMu        sync.Mutex
	asks         chan btwAskCall
	cancels      chan string
	historyCalls chan struct{}
	history      []protocol.BtwRecord
	askRecord    *protocol.BtwRecord
	askErr       error
}

func newBtwTestClient() *btwTestClient {
	return &btwTestClient{
		asks:         make(chan btwAskCall, 4),
		cancels:      make(chan string, 4),
		historyCalls: make(chan struct{}, 4),
	}
}

func (c *btwTestClient) BtwAsk(_ context.Context, question, recordID string) (*protocol.BtwRecord, error) {
	c.asks <- btwAskCall{question: question, recordID: recordID}
	c.btwMu.Lock()
	defer c.btwMu.Unlock()
	return c.askRecord, c.askErr
}

func (c *btwTestClient) BtwCancel(_ context.Context, recordID string) error {
	c.cancels <- recordID
	return nil
}

func (c *btwTestClient) BtwHistory(context.Context) ([]protocol.BtwRecord, error) {
	c.historyCalls <- struct{}{}
	c.btwMu.Lock()
	defer c.btwMu.Unlock()
	return append([]protocol.BtwRecord(nil), c.history...), nil
}

func waitBtw(t *testing.T, what string, fn func() bool) {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		if fn() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s", what)
}

func btwRecordEvent(t *testing.T, seq int, record protocol.BtwRecord) protocol.Event {
	t.Helper()
	return testEvent(t, func(e *protocol.Event) error {
		return e.FromEventBtwRecord(protocol.EventBtwRecord{
			ProtocolVersion: protocol.V1,
			Record:          record,
			Seq:             seq,
			SessionId:       "session-1",
			Type:            protocol.EventTypeBtwRecord,
		})
	})
}

func btwDeltaEvent(t *testing.T, seq int, recordID, delta string) protocol.Event {
	t.Helper()
	return testEvent(t, func(e *protocol.Event) error {
		return e.FromEventBtwDelta(protocol.EventBtwDelta{
			Delta:           delta,
			ProtocolVersion: protocol.V1,
			RecordId:        recordID,
			Seq:             seq,
			SessionId:       "session-1",
			Type:            protocol.EventTypeBtwDelta,
		})
	})
}

func runningBtwRecord(id, question string) protocol.BtwRecord {
	now := time.Now()
	return protocol.BtwRecord{
		Id:        id,
		Question:  question,
		Status:    protocol.BtwStatusRunning,
		CreatedAt: now,
		UpdatedAt: now,
	}
}

func TestRecapButtonAsksBtwWithoutPrompt(t *testing.T) {
	c := newBtwTestClient()
	now := time.Now()
	c.askRecord = &protocol.BtwRecord{
		Id: "rec-1", Question: btwRecapQuestion,
		Status: protocol.BtwStatusRunning, CreatedAt: now, UpdatedAt: now,
	}
	pane := New(c, "session-1")
	defer pane.Close()
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)
	tt.Frame()
	openMore(t, tt)

	if err := tt.Click("回顾"); err != nil {
		t.Fatalf("click recap: %v", err)
	}
	select {
	case ask := <-c.asks:
		if ask.question != btwRecapQuestion {
			t.Fatalf("question = %q, want %q", ask.question, btwRecapQuestion)
		}
		if ask.recordID != "" {
			t.Fatalf("fresh recap reused record id %q", ask.recordID)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("recap click did not call btw.ask")
	}

	waitBtw(t, "recap record", func() bool {
		pane.mu.Lock()
		defer pane.mu.Unlock()
		return !pane.btwAsking && len(pane.btwRecords) == 1
	})
	tt.Frame()
	if !tt.HasText("进行中") {
		t.Fatalf("texts %q missing running recap", tt.Texts())
	}
	if !tt.HasText(btwRecapQuestion) {
		t.Fatalf("texts %q missing recap question", tt.Texts())
	}
	if got := c.count(); got != 0 {
		t.Fatalf("recap sent %d transcript commands, want 0", got)
	}
	pane.mu.Lock()
	entries := len(pane.entries)
	pane.mu.Unlock()
	if entries != 0 {
		t.Fatalf("recap created %d transcript entries", entries)
	}
}

func TestBtwDeltaAndRecordRenderOutsideTranscript(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	applyTest(pane, btwRecordEvent(t, 1, runningBtwRecord("rec-1", btwRecapQuestion)))
	applyTest(pane, btwDeltaEvent(t, 2, "rec-1", "Current state: tests pass. "))
	applyTest(pane, btwDeltaEvent(t, 3, "rec-1", "Next step: run desktop tests."))

	tt := ui.NewTester(paneHeaderView(pane), 900, 700)
	for _, want := range []string{"进行中", "Current state: tests pass.", "Next step: run desktop tests."} {
		if !tt.HasText(want) {
			t.Fatalf("streaming texts %q missing %q", tt.Texts(), want)
		}
	}
	if tt.HasText("系统") {
		t.Fatalf("recap leaked a transcript row: %q", tt.Texts())
	}

	record, _ := btwSelectedRecord(pane.btwRecords, pane.btwSelected)
	record.Status = protocol.BtwStatusComplete
	record.Answer = "Final recap answer."
	record.UpdatedAt = time.Now()
	applyTest(pane, btwRecordEvent(t, 4, record))
	tt.Frame()
	for _, want := range []string{"完成", "Final recap answer."} {
		if !tt.HasText(want) {
			t.Fatalf("complete texts %q missing %q", tt.Texts(), want)
		}
	}
	pane.mu.Lock()
	entries := len(pane.entries)
	pane.mu.Unlock()
	if entries != 0 {
		t.Fatalf("recap record created %d transcript entries", entries)
	}
}

func TestBtwCancelAndErrorStatesAreVisible(t *testing.T) {
	c := newBtwTestClient()
	pane := New(c, "session-1")
	defer pane.Close()
	applyTest(pane, btwRecordEvent(t, 1, runningBtwRecord("rec-1", btwRecapQuestion)))
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)
	tt.Frame()
	if err := tt.Click("取消回顾"); err != nil {
		t.Fatalf("click cancel recap: %v", err)
	}
	select {
	case id := <-c.cancels:
		if id != "rec-1" {
			t.Fatalf("cancelled record = %q, want rec-1", id)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("cancel click did not call btw.cancel")
	}

	cancelled := runningBtwRecord("rec-1", btwRecapQuestion)
	cancelled.Status = protocol.BtwStatusCancelled
	applyTest(pane, btwRecordEvent(t, 2, cancelled))
	tt.Frame()
	if !tt.HasText("已取消") {
		t.Fatalf("texts %q missing cancelled state", tt.Texts())
	}

	message := "harness failed"
	failed := runningBtwRecord("rec-1", btwRecapQuestion)
	failed.Status = protocol.BtwStatusError
	failed.Error = &message
	failed.UpdatedAt = time.Now()
	applyTest(pane, btwRecordEvent(t, 3, failed))
	tt.Frame()
	for _, want := range []string{"失败", message} {
		if !tt.HasText(want) {
			t.Fatalf("error texts %q missing %q", tt.Texts(), want)
		}
	}
}

func TestBtwHistoryListSelectsAndReusesRecord(t *testing.T) {
	c := newBtwTestClient()
	now := time.Now()
	first := protocol.BtwRecord{
		Id: "rec-1", Question: "Earlier topic", Answer: "Earlier answer.",
		Status: protocol.BtwStatusComplete, CreatedAt: now.Add(-time.Minute), UpdatedAt: now.Add(-time.Minute),
	}
	second := protocol.BtwRecord{
		Id: "rec-2", Question: "Newer topic", Answer: "Newer answer.",
		Status: protocol.BtwStatusComplete, CreatedAt: now, UpdatedAt: now,
	}
	c.history = []protocol.BtwRecord{first, second}
	pane := New(c, "session-1")
	defer pane.Close()
	applyTest(pane, btwRecordEvent(t, 1, runningBtwRecord("rec-local", btwRecapQuestion)))

	tt := ui.NewTester(paneHeaderView(pane), 900, 700)
	tt.Frame()
	openMore(t, tt)
	if err := tt.Click("历史"); err != nil {
		t.Fatalf("open history: %v", err)
	}
	select {
	case <-c.historyCalls:
	case <-time.After(3 * time.Second):
		t.Fatal("history click did not call btw.history")
	}
	waitBtw(t, "history merge", func() bool {
		pane.mu.Lock()
		defer pane.mu.Unlock()
		return len(pane.btwRecords) >= 3
	})
	tt.Frame()
	if _, ok := tt.Find("回顾记录 rec-1"); !ok {
		t.Fatalf("history texts %q missing earlier record", tt.Texts())
	}
	if !tt.HasText("Earlier topic") {
		t.Fatalf("history texts %q missing earlier question", tt.Texts())
	}

	openMore(t, tt)
	if err := tt.Click("回顾记录 rec-1"); err != nil {
		t.Fatalf("select earlier record: %v", err)
	}
	tt.Frame()
	if !tt.HasText("Earlier answer.") {
		t.Fatalf("selected texts %q missing earlier answer", tt.Texts())
	}
	if err := tt.Click("追问"); err != nil {
		t.Fatalf("click follow up: %v", err)
	}
	select {
	case ask := <-c.asks:
		if ask.recordID != "rec-1" {
			t.Fatalf("follow-up record = %q, want rec-1", ask.recordID)
		}
		if ask.question != btwFollowUpQuestion {
			t.Fatalf("follow-up question = %q", ask.question)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("follow-up click did not call btw.ask")
	}
}
