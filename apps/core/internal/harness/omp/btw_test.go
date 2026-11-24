package omp

import (
	"context"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func commandBtwAsk(id, sessionID, question string, recordID *string) protocol.Command {
	value := protocol.CommandBtwAsk{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Question:        question,
		RecordId:        recordID,
		Type:            protocol.CommandTypeBtwAsk,
	}
	var command protocol.Command
	if err := command.FromCommandBtwAsk(value); err != nil {
		panic(err)
	}
	return command
}

func commandBtwCancel(id, sessionID string, recordID *string) protocol.Command {
	value := protocol.CommandBtwCancel{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		RecordId:        recordID,
		Type:            protocol.CommandTypeBtwCancel,
	}
	var command protocol.Command
	if err := command.FromCommandBtwCancel(value); err != nil {
		panic(err)
	}
	return command
}

func commandBtwHistory(id, sessionID string) protocol.Command {
	value := protocol.CommandBtwHistory{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeBtwHistory,
	}
	var command protocol.Command
	if err := command.FromCommandBtwHistory(value); err != nil {
		panic(err)
	}
	return command
}

func TestBtwAskSendRecordAndDelta(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	recordID := "leaf-9"

	if err := process.Send(context.Background(), commandBtwAsk("r-btw", "s-test", "why does this test need a lock?", &recordID)); err != nil {
		t.Fatalf("send btw: %v", err)
	}
	sent := waitFrameType(t, outbound, "btw")
	if sent["id"] != "r-btw" || sent["question"] != "why does this test need a lock?" || sent["recordId"] != recordID {
		t.Fatalf("btw frame = %v", sent)
	}

	created := int64(1700000000123)
	updated := int64(1700000000456)
	feedLine(t, input, `{"type":"btw_record","record":{"id":"1596","question":"why does this test need a lock?","answer":"","status":"running","createdAt":1700000000123,"updatedAt":1700000000456,"leafId":"a1b2c3d4"}}`)
	event := nextEvent(t, process.Events())
	record, err := event.AsEventBtwRecord()
	if err != nil {
		t.Fatalf("decode btw.record: %v", err)
	}
	if record.SessionId != "s-test" {
		t.Fatalf("btw.record session = %q", record.SessionId)
	}
	got := record.Record
	if got.Id != "1596" || got.Question != "why does this test need a lock?" || got.Answer != "" {
		t.Fatalf("btw.record = %+v", got)
	}
	if got.Status != protocol.BtwStatusRunning {
		t.Fatalf("status = %q", got.Status)
	}
	if !got.CreatedAt.Equal(time.UnixMilli(created).UTC()) || !got.UpdatedAt.Equal(time.UnixMilli(updated).UTC()) {
		t.Fatalf("timestamps = %v / %v", got.CreatedAt, got.UpdatedAt)
	}
	if got.LeafId == nil || *got.LeafId != "a1b2c3d4" {
		t.Fatalf("leafId = %v", got.LeafId)
	}
	if got.Error != nil {
		t.Fatalf("error = %v, want nil", got.Error)
	}

	feedLine(t, input, `{"type":"btw_delta","recordId":"1596","delta":"Two workers "}`)
	event = nextEvent(t, process.Events())
	delta, err := event.AsEventBtwDelta()
	if err != nil {
		t.Fatalf("decode btw.delta: %v", err)
	}
	if delta.RecordId != "1596" || delta.Delta != "Two workers " || delta.SessionId != "s-test" {
		t.Fatalf("btw.delta = %+v", delta)
	}

	feedLine(t, input, `{"type":"btw_record","record":{"id":"1596","question":"why does this test need a lock?","answer":"Two workers share it.","status":"complete","createdAt":1700000000123,"updatedAt":1700000000999,"leafId":"a1b2c3d4"}}`)
	event = nextEvent(t, process.Events())
	record, err = event.AsEventBtwRecord()
	if err != nil {
		t.Fatalf("decode complete btw.record: %v", err)
	}
	if record.Record.Status != protocol.BtwStatusComplete || record.Record.Answer != "Two workers share it." {
		t.Fatalf("complete record = %+v", record.Record)
	}

	// The response repeats the running record; the btw_record frame is
	// authoritative, so the response must not emit a duplicate.
	feedLine(t, input, `{"id":"r-btw","type":"response","command":"btw","success":true,"data":{"record":{"id":"1596","question":"why does this test need a lock?","answer":"Two workers share it.","status":"complete","createdAt":1700000000123,"updatedAt":1700000000999,"leafId":"a1b2c3d4"}}}`)
	noEvent(t, process.Events(), 150*time.Millisecond)

	process.mu.Lock()
	pending := len(process.btwPending)
	process.mu.Unlock()
	if pending != 0 {
		t.Fatalf("btw pending requests = %d, want 0", pending)
	}
}

func TestBtwHistoryExpandsRecords(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	if err := process.Send(context.Background(), commandBtwHistory("r-history", "s-test")); err != nil {
		t.Fatalf("send history: %v", err)
	}
	sent := waitFrameType(t, outbound, "get_btw_history")
	if sent["id"] != "r-history" {
		t.Fatalf("get_btw_history frame = %v", sent)
	}

	feedLine(t, input, `{"id":"r-history","type":"response","command":"get_btw_history","success":true,"data":{"records":[{"id":"newest","question":"q2","answer":"a2","status":"complete","createdAt":1700000002000,"updatedAt":1700000003000,"leafId":null},{"id":"older","question":"q1","answer":"","status":"error","createdAt":1700000000000,"updatedAt":1700000001000,"error":"interrupted"}]}}`)
	collected := drainCount(t, process.Events(), "btw.record", 2)
	records := byType(t, collected, "btw.record")
	if len(records) != 2 {
		t.Fatalf("btw.record count = %d", len(records))
	}
	first, err := records[0].AsEventBtwRecord()
	if err != nil {
		t.Fatalf("decode first btw.record: %v", err)
	}
	second, err := records[1].AsEventBtwRecord()
	if err != nil {
		t.Fatalf("decode second btw.record: %v", err)
	}
	if first.Record.Id != "newest" || first.Record.Status != protocol.BtwStatusComplete || first.Record.LeafId != nil {
		t.Fatalf("first record = %+v", first.Record)
	}
	if second.Record.Id != "older" || second.Record.Status != protocol.BtwStatusError {
		t.Fatalf("second record = %+v", second.Record)
	}
	if second.Record.Error == nil || *second.Record.Error != "interrupted" {
		t.Fatalf("second error = %v", second.Record.Error)
	}
}

func TestBtwCancelCorrelation(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	recordID := "1596"

	if err := process.Send(context.Background(), commandBtwCancel("r-cancel", "s-test", &recordID)); err != nil {
		t.Fatalf("send cancel: %v", err)
	}
	sent := waitFrameType(t, outbound, "btw_cancel")
	if sent["id"] != "r-cancel" || sent["recordId"] != recordID {
		t.Fatalf("btw_cancel frame = %v", sent)
	}

	feedLine(t, input, `{"id":"r-cancel","type":"response","command":"btw_cancel","success":true,"data":{"cancelled":true}}`)
	noEvent(t, process.Events(), 150*time.Millisecond)

	// A successful response that matched nothing is not a silent no-op.
	if err := process.Send(context.Background(), commandBtwCancel("r-cancel-none", "s-test", nil)); err != nil {
		t.Fatalf("send cancel: %v", err)
	}
	_ = waitFrameType(t, outbound, "btw_cancel")
	feedLine(t, input, `{"id":"r-cancel-none","type":"response","command":"btw_cancel","success":true,"data":{"cancelled":false}}`)
	event := nextEvent(t, process.Events())
	failure, err := event.AsEventError()
	if err != nil {
		t.Fatalf("decode error: %v", err)
	}
	if failure.Error.Code != protocol.ErrorCodeNotFound {
		t.Fatalf("error code = %q", failure.Error.Code)
	}
}

func TestBtwFailuresBecomeWorkspaceErrors(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	if err := process.Send(context.Background(), commandBtwAsk("r-btw-fail", "s-test", "hello", nil)); err != nil {
		t.Fatalf("send btw: %v", err)
	}
	_ = waitFrameType(t, outbound, "btw")
	feedLine(t, input, `{"id":"r-btw-fail","type":"response","command":"btw","success":false,"error":"A /btw question is still running; cancel it first"}`)
	event := nextEvent(t, process.Events())
	failure, err := event.AsEventError()
	if err != nil {
		t.Fatalf("decode error: %v", err)
	}
	if failure.Error.Message != "OMP btw failed: A /btw question is still running; cancel it first" {
		t.Fatalf("message = %q", failure.Error.Message)
	}
	if failure.Error.Code != protocol.ErrorCodeInternal {
		t.Fatalf("error code = %q", failure.Error.Code)
	}
	noEvent(t, process.Events(), 150*time.Millisecond)

	// A malformed history response reports a decode error instead of leaving
	// the host waiting for records that will never arrive.
	if err := process.Send(context.Background(), commandBtwHistory("r-history-bad", "s-test")); err != nil {
		t.Fatalf("send history: %v", err)
	}
	_ = waitFrameType(t, outbound, "get_btw_history")
	feedLine(t, input, `{"id":"r-history-bad","type":"response","command":"get_btw_history","success":true,"data":{"records":"nope"}}`)
	event = nextEvent(t, process.Events())
	failure, err = event.AsEventError()
	if err != nil {
		t.Fatalf("decode history error: %v", err)
	}
	if failure.Error.Code != protocol.ErrorCodeInternal {
		t.Fatalf("history error code = %q", failure.Error.Code)
	}
}

func TestCapabilitiesAdvertiseBtw(t *testing.T) {
	if !New(Config{}).Capabilities().Btw {
		t.Fatal("OMP capabilities must advertise btw")
	}
}
