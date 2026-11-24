package chat

import (
	"context"
	"strings"
	"time"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

const (
	// btwRecapQuestion is the fixed, concise side question behind 回顾. It is
	// deliberately not sent through the prompt path, so it never becomes a
	// transcript turn.
	btwRecapQuestion = "Recap the current state, completed work, and next step."
	// btwFollowUpQuestion continues a topic by reusing its record id.
	btwFollowUpQuestion = "Continue from that side question with the next concrete step."
)

// btwClient is the side-question surface of the transport. CoreClient stays
// narrow; chat asserts this on the concrete client.
type btwClient interface {
	BtwAsk(ctx context.Context, question, recordID string) (*protocol.BtwRecord, error)
	BtwCancel(ctx context.Context, recordID string) error
	BtwHistory(ctx context.Context) ([]protocol.BtwRecord, error)
}

func (p *Pane) btwClient() (btwClient, bool) {
	p.mu.Lock()
	c := p.client
	p.mu.Unlock()
	if c == nil {
		return nil, false
	}
	btw, ok := c.(btwClient)
	return btw, ok
}

// askBtw sends one side question. An empty recordID starts a new recap record;
// a known id continues that topic. The call is async so the composer and turn
// queue keep working while it runs.
func (p *Pane) askBtw(question, recordID string) {
	question = strings.TrimSpace(question)
	if question == "" {
		return
	}
	btw, ok := p.btwClient()
	if !ok {
		p.mu.Lock()
		p.btwErr = i18n.T("当前 harness 不支持回顾", "This harness does not support recaps")
		p.btwOpen = true
		p.mu.Unlock()
		p.requestFrame()
		return
	}
	p.mu.Lock()
	if p.btwAsking {
		p.mu.Unlock()
		return
	}
	p.btwAsking = true
	p.btwErr = ""
	p.btwOpen = true
	p.mu.Unlock()
	p.requestFrame()
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		record, err := btw.BtwAsk(ctx, question, recordID)
		p.mu.Lock()
		p.btwAsking = false
		if err != nil {
			p.btwErr = err.Error()
		} else if record != nil {
			p.upsertBtwLocked(*record)
		}
		p.mu.Unlock()
		p.requestFrame()
	}()
}

func (p *Pane) cancelBtw(recordID string) {
	btw, ok := p.btwClient()
	if !ok {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		err := btw.BtwCancel(ctx, recordID)
		p.mu.Lock()
		if err != nil {
			p.btwErr = err.Error()
		} else {
			for i := range p.btwRecords {
				if p.btwRecords[i].Id != recordID {
					continue
				}
				p.btwRecords[i].Status = protocol.BtwStatusCancelled
				p.btwRecords[i].UpdatedAt = time.Now()
				break
			}
		}
		p.mu.Unlock()
		p.requestFrame()
	}()
}

// loadBtwHistory asks core for this session's records and merges them into the
// local list. The latest update for a record wins.
func (p *Pane) loadBtwHistory() {
	btw, ok := p.btwClient()
	if !ok {
		p.mu.Lock()
		p.btwHistoryErr = i18n.T("当前 harness 不支持回顾历史", "This harness does not support recap history")
		p.mu.Unlock()
		p.requestFrame()
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		records, err := btw.BtwHistory(ctx)
		p.mu.Lock()
		if err != nil {
			p.btwHistoryErr = err.Error()
		} else {
			p.btwHistoryErr = ""
			for _, record := range records {
				p.upsertBtwLocked(record)
			}
		}
		p.mu.Unlock()
		p.requestFrame()
	}()
}

func (p *Pane) selectBtw(recordID string) {
	p.mu.Lock()
	p.btwSelected = recordID
	p.btwOpen = true
	p.mu.Unlock()
	p.requestFrame()
}

// upsertBtwLocked stores the latest record for its id. The newest record wins,
// and old topics are trimmed to a small history.
func (p *Pane) upsertBtwLocked(record protocol.BtwRecord) {
	if record.Id == "" {
		return
	}
	now := time.Now()
	if record.CreatedAt.IsZero() {
		record.CreatedAt = now
	}
	if record.UpdatedAt.IsZero() {
		record.UpdatedAt = now
	}
	if p.btwLive == nil {
		p.btwLive = make(map[string]string)
	}
	for i := range p.btwRecords {
		if p.btwRecords[i].Id != record.Id {
			continue
		}
		if record.UpdatedAt.Before(p.btwRecords[i].UpdatedAt) {
			// A history page can arrive after a newer streamed record.
			if p.btwSelected == "" {
				p.btwSelected = record.Id
			}
			return
		}
		if record.Question == "" {
			record.Question = p.btwRecords[i].Question
		}
		p.btwRecords[i] = record
		if record.Answer != "" {
			p.btwLive[record.Id] = record.Answer
		}
		if p.btwSelected == "" {
			p.btwSelected = record.Id
		}
		return
	}
	p.btwRecords = append(p.btwRecords, record)
	if record.Answer != "" {
		p.btwLive[record.Id] = record.Answer
	}
	p.btwSelected = record.Id
	if len(p.btwRecords) > 20 {
		drop := len(p.btwRecords) - 20
		for _, old := range p.btwRecords[:drop] {
			delete(p.btwLive, old.Id)
		}
		p.btwRecords = append([]protocol.BtwRecord(nil), p.btwRecords[drop:]...)
	}
}

// applyBtwDeltaLocked appends streaming text. A delta may arrive before the
// first record event, so a running placeholder is created.
func (p *Pane) applyBtwDeltaLocked(e protocol.EventBtwDelta) {
	if e.RecordId == "" {
		return
	}
	if p.btwLive == nil {
		p.btwLive = make(map[string]string)
	}
	p.btwLive[e.RecordId] += e.Delta
	for i := range p.btwRecords {
		if p.btwRecords[i].Id != e.RecordId {
			continue
		}
		if p.btwRecords[i].Status == protocol.BtwStatusRunning {
			p.btwRecords[i].Answer = p.btwLive[e.RecordId]
			p.btwRecords[i].UpdatedAt = time.Now()
		}
		return
	}
	now := time.Now()
	p.btwRecords = append(p.btwRecords, protocol.BtwRecord{
		Id:        e.RecordId,
		Status:    protocol.BtwStatusRunning,
		CreatedAt: now,
		UpdatedAt: now,
	})
	p.btwSelected = e.RecordId
}
