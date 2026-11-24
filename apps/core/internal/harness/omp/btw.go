package omp

import (
	"encoding/json"
	"fmt"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

const (
	btwCommandAsk     = "btw"
	btwCommandCancel  = "btw_cancel"
	btwCommandHistory = "get_btw_history"
)

// sendBtwAsk starts a side question. Success is reported by the btw_record
// frames OMP emits before and after the response; the response itself is only
// tracked so a rejection surfaces as a workspace error.
func (p *Process) sendBtwAsk(cmd protocol.CommandBtwAsk) error {
	p.trackBtw(cmd.Id, btwCommandAsk)
	if err := p.write(outBtwAsk{
		Type: btwCommandAsk, Id: cmd.Id, Question: cmd.Question, RecordId: cmd.RecordId,
	}); err != nil {
		p.forgetBtw(cmd.Id)
		return err
	}
	return nil
}

// sendBtwCancel cancels the running side question, or the one in the given
// topic when RecordId is set.
func (p *Process) sendBtwCancel(cmd protocol.CommandBtwCancel) error {
	p.trackBtw(cmd.Id, btwCommandCancel)
	if err := p.write(outBtwCancel{
		Type: btwCommandCancel, Id: cmd.Id, RecordId: cmd.RecordId,
	}); err != nil {
		p.forgetBtw(cmd.Id)
		return err
	}
	return nil
}

// sendBtwHistory requests the session's side-question records; the response
// carries them all and is expanded into one btw.record event per record.
func (p *Process) sendBtwHistory(cmd protocol.CommandBtwHistory) error {
	p.trackBtw(cmd.Id, btwCommandHistory)
	if err := p.write(outGetBtwHistory{Type: btwCommandHistory, Id: cmd.Id}); err != nil {
		p.forgetBtw(cmd.Id)
		return err
	}
	return nil
}

func (p *Process) trackBtw(id, command string) {
	if id == "" {
		return
	}
	p.mu.Lock()
	p.btwPending[id] = command
	p.mu.Unlock()
}

func (p *Process) forgetBtw(id string) {
	if id == "" {
		return
	}
	p.mu.Lock()
	delete(p.btwPending, id)
	p.mu.Unlock()
}

// finishBtwResponse resolves a tracked side-question command by its id. It
// reports whether the frame belonged to BTW so the generic response handling
// does not emit a second, uncorrelated error.
func (p *Process) finishBtwResponse(frame *wireFrame) bool {
	if frame.Id == "" {
		return false
	}
	p.mu.Lock()
	command, tracked := p.btwPending[frame.Id]
	if tracked {
		delete(p.btwPending, frame.Id)
	}
	p.mu.Unlock()
	if !tracked {
		return false
	}

	if !frame.Success {
		message := fmt.Sprintf("OMP %s failed", command)
		if detail := responseErrorMessage(frame.Error); detail != "" {
			message += ": " + detail
		}
		p.emitError(protocol.ErrorCodeInternal, message, false)
		return true
	}

	switch command {
	case btwCommandCancel:
		// A successful cancel that matched nothing is a silent no-op for the
		// host, so surface it like the queue's not-found responses.
		var data struct {
			Cancelled bool `json:"cancelled"`
		}
		if err := json.Unmarshal(frame.Data, &data); err != nil {
			p.emitError(protocol.ErrorCodeInternal, "omp: decode btw_cancel response: "+err.Error(), false)
			return true
		}
		if !data.Cancelled {
			p.emitError(protocol.ErrorCodeNotFound, "omp: no matching side question is running", false)
		}
	case btwCommandHistory:
		var data struct {
			Records []wireBtwRecord `json:"records"`
		}
		if err := json.Unmarshal(frame.Data, &data); err != nil {
			p.emitError(protocol.ErrorCodeInternal, "omp: decode get_btw_history response: "+err.Error(), false)
			return true
		}
		for _, record := range data.Records {
			if record.Id == "" {
				continue
			}
			p.emitBtwRecord(record)
		}
	}
	// A successful btw response needs no event: OMP wrote the running
	// btw_record frame before answering, and later frames carry the lifecycle.
	return true
}

// handleBtwRecord maps one full side-question snapshot. OMP emits one on every
// lifecycle change, so consumers keep the latest record for an id.
func (p *Process) handleBtwRecord(frame *wireFrame) {
	if len(frame.Record) == 0 {
		return
	}
	var record wireBtwRecord
	if err := json.Unmarshal(frame.Record, &record); err != nil {
		p.emitError(protocol.ErrorCodeInternal, "omp: decode btw_record frame: "+err.Error(), false)
		return
	}
	if record.Id == "" {
		return
	}
	p.emitBtwRecord(record)
}

// handleBtwDelta maps streamed answer text for the running side question.
func (p *Process) handleBtwDelta(frame *wireFrame) {
	if frame.RecordId == "" {
		return
	}
	p.emit(protocol.EventBtwDelta{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		RecordId:        frame.RecordId,
		Delta:           frame.Delta,
		Type:            protocol.EventTypeBtwDelta,
	})
}

func (p *Process) emitBtwRecord(record wireBtwRecord) {
	p.emit(protocol.EventBtwRecord{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Record:          record.toWorkspace(),
		Type:            protocol.EventTypeBtwRecord,
	})
}

// toWorkspace normalizes OMP's millisecond timestamps and status vocabulary
// into the workspace record. Follow-ups are intentionally not mapped yet.
func (r wireBtwRecord) toWorkspace() protocol.BtwRecord {
	status := protocol.BtwRecordStatus(r.Status)
	if !status.Valid() {
		status = protocol.BtwStatusError
	}
	return protocol.BtwRecord{
		Id:        r.Id,
		Question:  r.Question,
		Answer:    r.Answer,
		Status:    status,
		CreatedAt: time.UnixMilli(r.CreatedAt).UTC(),
		UpdatedAt: time.UnixMilli(r.UpdatedAt).UTC(),
		LeafId:    r.LeafId,
		Error:     r.Error,
	}
}
