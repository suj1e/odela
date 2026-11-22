package chat

import (
	"context"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"
)

// historyStep moves through sent-message history with Up/Down.
func (p *Pane) historyStep(k ui.TextKey) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	if len(p.history) == 0 {
		return false
	}
	switch k.Key {
	case ui.KeyUp:
		if p.historyIndex == len(p.history) {
			p.historyDraft = k.Text()
		}
		if p.historyIndex > 0 {
			p.historyIndex--
		}
		k.SetText(p.history[p.historyIndex])
		return true
	case ui.KeyDown:
		if p.historyIndex >= len(p.history) {
			return true
		}
		p.historyIndex++
		if p.historyIndex == len(p.history) {
			k.SetText(p.historyDraft)
		} else {
			k.SetText(p.history[p.historyIndex])
		}
		return true
	}
	return false
}

func (p *Pane) acceptPrediction(k ui.TextKey) bool {
	p.mu.Lock()
	suffix := p.prediction
	p.mu.Unlock()
	if suffix == "" {
		return false
	}
	k.SetText(k.Text() + suffix)
	p.mu.Lock()
	p.prediction = ""
	p.predictionText = ""
	p.mu.Unlock()
	return true
}

func (p *Pane) schedulePrediction() {
	p.mu.Lock()
	text := p.prompt
	p.predictSeq++
	seq := p.predictSeq
	p.prediction = ""
	p.predictionText = ""
	client := p.client
	p.mu.Unlock()
	if client == nil || strings.TrimSpace(text) == "" || strings.HasPrefix(strings.TrimLeft(text, " \t"), "/") {
		return
	}
	predictor, ok := client.(interface {
		PredictWord(context.Context, string, int) (string, error)
	})
	if !ok {
		return
	}
	go func() {
		time.Sleep(120 * time.Millisecond)
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		suffix, err := predictor.PredictWord(ctx, text, utf16Length(text))
		if err != nil {
			return
		}
		if strings.TrimSpace(suffix) == "" {
			p.mu.Lock()
			suffix = localPrediction(text, p.history)
			p.mu.Unlock()
		}
		if strings.TrimSpace(suffix) == "" {
			return
		}
		p.mu.Lock()
		if p.predictSeq != seq || p.prompt != text {
			p.mu.Unlock()
			return
		}
		p.prediction = suffix
		p.predictionText = text
		p.mu.Unlock()
		p.requestFrame()
	}()
}

func utf16Length(text string) int {
	n := 0
	for _, r := range text {
		if r > 0xffff {
			n += 2
		} else {
			n++
		}
	}
	return n
}

// historyMove recalls sent messages for the composer shortcuts.
func (p *Pane) historyMove(delta int) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	if len(p.history) == 0 {
		return false
	}
	if p.historyIndex < 0 || p.historyIndex > len(p.history) {
		p.historyIndex = len(p.history)
	}
	if p.historyIndex == len(p.history) {
		p.historyDraft = p.prompt
	}
	p.historyIndex += delta
	if p.historyIndex < 0 {
		p.historyIndex = 0
	}
	if p.historyIndex > len(p.history) {
		p.historyIndex = len(p.history)
	}
	if p.historyIndex == len(p.history) {
		p.prompt = p.historyDraft
	} else {
		p.prompt = p.history[p.historyIndex]
	}
	return true
}

// localPrediction is a small fallback for harnesses or OMP builds whose
// prediction engine returns no suffix: complete the current word from sent
// messages.
func localPrediction(text string, history []string) string {
	if text == "" || strings.HasSuffix(text, " ") || strings.Contains(text, "\n") {
		return ""
	}
	start := strings.LastIndexAny(text, " \t")
	prefix := text[start+1:]
	if prefix == "" {
		return ""
	}
	lower := strings.ToLower(prefix)
	for i := len(history) - 1; i >= 0; i-- {
		for _, word := range strings.Fields(history[i]) {
			if len(word) > len(prefix) && strings.HasPrefix(strings.ToLower(word), lower) {
				return word[len(prefix):]
			}
		}
	}
	return ""
}
