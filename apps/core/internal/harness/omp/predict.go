package omp

import (
	"context"
	"encoding/json"
	"fmt"
	"time"
)

// PredictWord asks OMP for the next-word suffix. Prediction failures stay
// quiet; the composer simply shows no ghost text.
func (p *Process) PredictWord(ctx context.Context, text string, cursor int) (string, error) {
	id := fmt.Sprintf("predict-%d", time.Now().UnixNano())
	wait := make(chan string, 1)
	p.mu.Lock()
	if p.predictPending == nil {
		p.predictPending = make(map[string]chan string)
	}
	p.predictPending[id] = wait
	p.mu.Unlock()
	defer func() {
		p.mu.Lock()
		delete(p.predictPending, id)
		p.mu.Unlock()
	}()
	if err := p.write(outPredictWord{Type: "predict_word", Id: id, Text: text, Cursor: cursor}); err != nil {
		return "", err
	}
	select {
	case suffix := <-wait:
		return suffix, nil
	case <-ctx.Done():
		return "", ctx.Err()
	}
}

func (p *Process) finishPrediction(frame *wireFrame) {
	var data struct {
		Suffix *string `json:"suffix"`
	}
	suffix := ""
	if len(frame.Data) > 0 && json.Unmarshal(frame.Data, &data) == nil && data.Suffix != nil {
		suffix = *data.Suffix
	}
	p.mu.Lock()
	wait := p.predictPending[frame.Id]
	delete(p.predictPending, frame.Id)
	p.mu.Unlock()
	if wait != nil {
		select {
		case wait <- suffix:
		default:
		}
	}
}
