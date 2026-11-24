package client

import (
	"context"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func TestBtwCommandsUseGeneratedContract(t *testing.T) {
	cmd, err := btwAskCommand("c1", "session-1", "Recap the current state.", "rec-1")
	if err != nil {
		t.Fatalf("ask command: %v", err)
	}
	ask, err := cmd.AsCommandBtwAsk()
	if err != nil {
		t.Fatalf("decode ask: %v", err)
	}
	if ask.Id != "c1" || ask.SessionId != "session-1" ||
		ask.Question != "Recap the current state." || ask.Type != protocol.CommandTypeBtwAsk {
		t.Fatalf("ask = %+v", ask)
	}
	if ask.RecordId == nil || *ask.RecordId != "rec-1" {
		t.Fatalf("record id = %v", ask.RecordId)
	}

	cmd, err = btwAskCommand("c2", "session-1", "Fresh question", "")
	if err != nil {
		t.Fatalf("ask command without record: %v", err)
	}
	ask, err = cmd.AsCommandBtwAsk()
	if err != nil {
		t.Fatalf("decode ask without record: %v", err)
	}
	if ask.RecordId != nil {
		t.Fatalf("empty record id was serialized: %v", *ask.RecordId)
	}

	cmd, err = btwCancelCommand("c3", "session-1", "rec-1")
	if err != nil {
		t.Fatalf("cancel command: %v", err)
	}
	cancel, err := cmd.AsCommandBtwCancel()
	if err != nil {
		t.Fatalf("decode cancel: %v", err)
	}
	if cancel.Type != protocol.CommandTypeBtwCancel || cancel.RecordId == nil ||
		*cancel.RecordId != "rec-1" {
		t.Fatalf("cancel = %+v", cancel)
	}

	cmd, err = btwHistoryCommand("c4", "session-1")
	if err != nil {
		t.Fatalf("history command: %v", err)
	}
	history, err := cmd.AsCommandBtwHistory()
	if err != nil {
		t.Fatalf("decode history: %v", err)
	}
	if history.Type != protocol.CommandTypeBtwHistory || history.SessionId != "session-1" {
		t.Fatalf("history = %+v", history)
	}
}

func TestBtwHistoryResultParsesRecords(t *testing.T) {
	result := map[string]interface{}{
		"records": []interface{}{
			map[string]interface{}{
				"id": "rec-1", "question": "Recap", "answer": "done",
				"status": "complete", "createdAt": "2026-11-23T10:00:00Z",
				"updatedAt": "2026-11-23T10:01:00Z",
			},
			map[string]interface{}{
				"id": "rec-2", "question": "Next", "answer": "",
				"status": "running", "createdAt": "2026-11-23T10:02:00Z",
				"updatedAt": "2026-11-23T10:02:00Z",
			},
		},
	}
	records, err := btwRecordsFromResult(&result)
	if err != nil {
		t.Fatalf("parse history: %v", err)
	}
	if len(records) != 2 {
		t.Fatalf("records = %d, want 2", len(records))
	}
	if records[0].Id != "rec-1" || records[0].Answer != "done" ||
		records[0].Status != protocol.BtwStatusComplete {
		t.Fatalf("first record = %+v", records[0])
	}
	if records[1].Status != protocol.BtwStatusRunning {
		t.Fatalf("second record = %+v", records[1])
	}
}

func TestBtwHistoryResultAcceptsHistoryAndSingleRecord(t *testing.T) {
	history := map[string]interface{}{
		"history": []interface{}{map[string]interface{}{
			"id": "rec-1", "question": "Recap", "answer": "a", "status": "complete",
			"createdAt": "2026-11-23T10:00:00Z", "updatedAt": "2026-11-23T10:00:00Z",
		}},
	}
	records, err := btwRecordsFromResult(&history)
	if err != nil || len(records) != 1 || records[0].Id != "rec-1" {
		t.Fatalf("history key records = %+v err=%v", records, err)
	}

	single := map[string]interface{}{"record": map[string]interface{}{
		"id": "rec-2", "question": "Q", "answer": "A", "status": "cancelled",
		"createdAt": "2026-11-23T10:00:00Z", "updatedAt": "2026-11-23T10:00:00Z",
	}}
	records, err = btwRecordsFromResult(&single)
	if err != nil || len(records) != 1 || records[0].Status != protocol.BtwStatusCancelled {
		t.Fatalf("single record = %+v err=%v", records, err)
	}

	if records, err := btwRecordsFromResult(nil); err != nil || len(records) != 0 {
		t.Fatalf("nil result = %+v err=%v", records, err)
	}
}

func TestBtwAskResultParsesRecord(t *testing.T) {
	result := map[string]interface{}{"record": map[string]interface{}{
		"id": "rec-1", "question": "Recap", "answer": "done", "status": "complete",
		"createdAt": "2026-11-23T10:00:00Z", "updatedAt": "2026-11-23T10:00:00Z",
		"error": "boom",
	}}
	record, err := btwRecordFromResult(&result)
	if err != nil {
		t.Fatalf("parse ask: %v", err)
	}
	if record == nil || record.Id != "rec-1" || record.Answer != "done" {
		t.Fatalf("record = %+v", record)
	}
	if record.Error == nil || *record.Error != "boom" {
		t.Fatalf("record error = %v", record.Error)
	}

	top := map[string]interface{}{
		"id": "rec-2", "question": "Q", "answer": "A", "status": "running",
		"createdAt": "2026-11-23T10:00:00Z", "updatedAt": "2026-11-23T10:00:00Z",
	}
	record, err = btwRecordFromResult(&top)
	if err != nil || record == nil || record.Id != "rec-2" {
		t.Fatalf("top-level record = %+v err=%v", record, err)
	}

	if record, err := btwRecordFromResult(nil); err != nil || record != nil {
		t.Fatalf("nil ask result = %+v err=%v", record, err)
	}
}

func TestFakeBtwStreamsWithoutTranscriptTurn(t *testing.T) {
	f := NewFake()
	ctx := context.Background()
	if _, err := f.BtwAsk(ctx, "Recap the current state.", ""); err != nil {
		t.Fatalf("fake btw ask: %v", err)
	}
	turns := 0
	sawDelta := false
	sawComplete := false
	deadline := time.After(3 * time.Second)
	for !sawComplete {
		select {
		case ev := <-f.Events():
			kind, err := ev.Discriminator()
			if err != nil {
				continue
			}
			switch kind {
			case string(protocol.EventTypeTurnStarted):
				turns++
			case string(protocol.EventTypeBtwDelta):
				delta, err := ev.AsEventBtwDelta()
				if err != nil || delta.Delta == "" {
					t.Fatalf("btw delta = %+v err=%v", delta, err)
				}
				sawDelta = true
			case string(protocol.EventTypeBtwRecord):
				record, err := ev.AsEventBtwRecord()
				if err != nil {
					t.Fatalf("btw record: %v", err)
				}
				if record.Record.Status == protocol.BtwStatusComplete {
					sawComplete = true
				}
			}
		case <-deadline:
			t.Fatal("fake did not finish the side question")
		}
	}
	if !sawDelta {
		t.Fatal("fake emitted no btw.delta")
	}
	if turns != 1 {
		t.Fatalf("turn started events = %d, want only the fake's initial turn", turns)
	}
	records, err := f.BtwHistory(ctx)
	if err != nil || len(records) != 1 {
		t.Fatalf("fake history = %+v err=%v", records, err)
	}
	if records[0].Status != protocol.BtwStatusComplete {
		t.Fatalf("fake record = %+v", records[0])
	}

	if err := f.BtwCancel(ctx, records[0].Id); err != nil {
		t.Fatalf("fake cancel: %v", err)
	}
	records, err = f.BtwHistory(ctx)
	if err != nil || len(records) != 1 || records[0].Status != protocol.BtwStatusCancelled {
		t.Fatalf("cancelled history = %+v err=%v", records, err)
	}
}
