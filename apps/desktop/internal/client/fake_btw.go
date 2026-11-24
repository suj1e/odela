package client

import (
	"context"
	"fmt"
	"time"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// BtwAsk streams one side-question answer through btw.record/btw.delta, as a
// harness-backed core does. It never touches the transcript turn stream.
func (f *FakeClient) BtwAsk(_ context.Context, question, recordID string) (*protocol.BtwRecord, error) {
	id := recordID
	if id == "" {
		id = fmt.Sprintf("btw-%d", nextID())
	}
	now := time.Now().UTC()
	record := protocol.BtwRecord{
		Id:        id,
		Question:  question,
		Status:    protocol.BtwStatusRunning,
		CreatedAt: now,
		UpdatedAt: now,
	}
	f.storeBtw(record)
	f.emitBtwRecord(record)

	const first = "已完成回顾：客户端已接入 btw.ask / btw.cancel / btw.history，"
	const second = "聊天区新增回顾卡片。下一步：运行桌面测试验证。"
	for _, delta := range []string{first, second} {
		f.emitBtwDelta(id, delta)
	}

	record.Answer = first + second
	record.Status = protocol.BtwStatusComplete
	record.UpdatedAt = time.Now().UTC()
	f.storeBtw(record)
	f.emitBtwRecord(record)
	return &record, nil
}

// BtwCancel marks the running side question cancelled and emits its record.
func (f *FakeClient) BtwCancel(_ context.Context, recordID string) error {
	f.mu.Lock()
	var record protocol.BtwRecord
	found := false
	for i := range f.btw {
		if recordID != "" && f.btw[i].Id != recordID {
			continue
		}
		if !found || f.btw[i].UpdatedAt.After(record.UpdatedAt) {
			record = f.btw[i]
			found = true
		}
	}
	f.mu.Unlock()
	if !found {
		return nil
	}
	record.Status = protocol.BtwStatusCancelled
	record.UpdatedAt = time.Now().UTC()
	f.storeBtw(record)
	f.emitBtwRecord(record)
	return nil
}

// BtwHistory returns the fake session's side-question records.
func (f *FakeClient) BtwHistory(context.Context) ([]protocol.BtwRecord, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]protocol.BtwRecord(nil), f.btw...), nil
}

func (f *FakeClient) storeBtw(record protocol.BtwRecord) {
	f.mu.Lock()
	defer f.mu.Unlock()
	for i := range f.btw {
		if f.btw[i].Id == record.Id {
			f.btw[i] = record
			return
		}
	}
	f.btw = append(f.btw, record)
}

func (f *FakeClient) emitBtwRecord(record protocol.BtwRecord) {
	f.push(func(e *protocol.Event) error {
		return e.FromEventBtwRecord(protocol.EventBtwRecord{
			ProtocolVersion: protocol.V1,
			Record:          record,
			Seq:             f.nextSeq(),
			SessionId:       FakeSessionID,
			Type:            protocol.EventTypeBtwRecord,
		})
	})
}

func (f *FakeClient) emitBtwDelta(recordID, delta string) {
	f.push(func(e *protocol.Event) error {
		return e.FromEventBtwDelta(protocol.EventBtwDelta{
			Delta:           delta,
			ProtocolVersion: protocol.V1,
			RecordId:        recordID,
			Seq:             f.nextSeq(),
			SessionId:       FakeSessionID,
			Type:            protocol.EventTypeBtwDelta,
		})
	})
}
