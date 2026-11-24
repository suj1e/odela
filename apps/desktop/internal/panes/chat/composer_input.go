package chat

import (
	"context"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/editor"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
)

// syncComposer keeps the prompt and the editor in step. The editor owns the
// text the user types; external changes to p.prompt (history, attachments,
// slash insertion) are copied into its buffer before the next frame.
func (p *Pane) syncComposer() string {
	p.mu.Lock()
	if p.composerState == nil {
		p.composerState = &editor.State{Buffer: editor.NewBuffer("")}
	}
	state := p.composerState
	prompt := p.prompt
	last := p.composerText
	version := p.composerVersion
	p.mu.Unlock()

	current := state.Buffer.Version()
	switch {
	case current != version:
		text := state.Buffer.String()
		p.mu.Lock()
		p.prompt = text
		p.composerText = text
		p.composerVersion = current
		p.slashIndex = 0
		p.slashDismissed = false
		p.slashScroll = true
		p.prediction = ""
		p.predictionText = ""
		p.composerGhost = ""
		p.composerAt = 0
		p.mu.Unlock()
		p.schedulePrediction()
		prompt = text
	case prompt != last:
		state.Buffer.Set(prompt)
		state.SetSelections(editor.Selection{Anchor: len(prompt), Head: len(prompt)})
		p.mu.Lock()
		p.composerText = prompt
		p.composerVersion = state.Buffer.Version()
		p.prediction = ""
		p.predictionText = ""
		p.composerGhost = ""
		p.composerAt = 0
		p.mu.Unlock()
		p.schedulePrediction()
	}
	return prompt
}

// setComposerText replaces the draft, as history or a slash command does.
func (p *Pane) setComposerText(text string) {
	p.mu.Lock()
	if p.composerState == nil {
		p.composerState = &editor.State{Buffer: editor.NewBuffer("")}
	}
	p.prompt = text
	p.composerText = text
	p.prediction = ""
	p.predictionText = ""
	shown := p.composerGhost
	p.composerGhost = ""
	p.composerAt = 0
	state := p.composerState
	p.mu.Unlock()
	if shown != "" {
		state.SetSuggestion(0, "")
	}
	if state.Buffer.String() != text {
		state.Buffer.Set(text)
	}
	state.SetSelections(editor.Selection{Anchor: len(text), Head: len(text)})
	p.mu.Lock()
	p.composerVersion = state.Buffer.Version()
	p.mu.Unlock()
	p.schedulePrediction()
}

// acceptPrediction inserts the ghost text shown at the end of the draft.
// It never inserts a suggestion the editor has already dropped.
func (p *Pane) acceptPrediction() bool {
	p.mu.Lock()
	suffix := p.prediction
	text := p.predictionText
	at := p.composerAt
	state := p.composerState
	p.mu.Unlock()
	if suffix == "" || state == nil || text != p.prompt || state.Buffer.String() != text {
		return false
	}
	if len(state.Selections()) != 1 {
		return false
	}
	selection := state.Selection()
	if selection.Anchor != selection.Head || selection.Head != at {
		return false
	}
	state.Insert(suffix)
	next := state.Buffer.String()
	p.mu.Lock()
	p.prompt = next
	p.composerText = next
	p.composerVersion = state.Buffer.Version()
	p.prediction = ""
	p.predictionText = ""
	p.composerGhost = ""
	p.composerAt = 0
	p.predictSeq++
	p.mu.Unlock()
	p.requestFrame()
	return true
}

// schedulePrediction asks the harness for OMP's next-word ghost text. The
// request is debounced and stale answers are dropped by sequence.
func (p *Pane) schedulePrediction() {
	p.mu.Lock()
	text := p.prompt
	state := p.composerState
	p.predictSeq++
	seq := p.predictSeq
	p.prediction = ""
	p.predictionText = ""
	p.composerAt = 0
	client := p.client
	p.mu.Unlock()
	if client == nil || strings.TrimSpace(text) == "" || strings.HasPrefix(strings.TrimLeft(text, " \t"), "/") {
		return
	}
	cursor := len(text)
	if state != nil && state.Buffer.String() == text {
		if len(state.Selections()) != 1 {
			return
		}
		selection := state.Selection()
		if selection.Anchor != selection.Head {
			return
		}
		cursor = min(max(selection.Head, 0), len(text))
	}
	predictor, ok := client.(interface {
		PredictWord(context.Context, string, int) (string, error)
	})
	if !ok {
		return
	}
	go func() {
		time.Sleep(120 * time.Millisecond)
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute+15*time.Second)
		defer cancel()
		suffix, err := predictor.PredictWord(ctx, text, utf16Length(text[:cursor]))
		if err != nil || suffix == "" {
			return
		}
		p.mu.Lock()
		if p.predictSeq != seq || p.prompt != text {
			p.mu.Unlock()
			return
		}
		p.prediction = suffix
		p.predictionText = text
		p.composerAt = cursor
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

// composerEditor configures the editor that owns the draft. Its suggestion
// is OMP's next-word ghost text, drawn inline at the caret and accepted by
// Tab, not a separate line under the input.
func (p *Pane) composerEditor(c *ui.Context, slashOpen bool) *editor.State {
	p.mu.Lock()
	state := p.composerState
	theme := p.composerTheme
	base := p.composerBase
	p.mu.Unlock()
	if state == nil {
		return nil
	}
	if theme == nil || base != c.Theme() {
		theme = editor.DefaultTheme(c.Theme())
		p.mu.Lock()
		p.composerTheme = theme
		p.composerBase = c.Theme()
		p.mu.Unlock()
	}
	// The editor fills its rectangle with this color; it must be exactly the
	// outer surface, not the window background, or the input reads as a
	// second box. MyGo's theme resolver treats a zero color as missing, so a
	// literal Transparent would be replaced by the window background.
	theme.Background = colComposer
	theme.Text = colText
	theme.Cursor = colPrime
	theme.Selection = colPrime.Alpha(0.22)
	theme.InactiveSelection = colPrime.Alpha(0.12)
	theme.ActiveLine = ui.RGBA(0, 0, 0, 0)
	theme.LineNumber = colTertiary
	theme.IndentGuide = colBorder
	theme.ActiveIndentGuide = colBorder
	theme.WrapGuide = colBorder
	family := c.Theme().Font
	if family == "" {
		family = "system-ui"
	}
	state.Theme = theme
	state.Font = ui.Font{Family: family, Size: 14}
	state.LineHeight = 1.5
	state.SoftWrap = true
	state.LineNumbers = editor.LineNumbersOff
	state.NoScrollbars = false
	state.Scrollbar = ui.ScrollbarStyle{
		TrackWidth: 6, ThumbWidth: 4, Radius: 2, MinLength: 18,
		Thumb: colBorderStrong, Hover: colTertiary, Active: colSecondary,
	}
	state.NoActiveLine = true
	state.NoFolding = true
	state.NoIndentGuides = true
	state.NoAutoClose = true
	state.NoPointerHover = true
	state.NoScrollPastEnd = true
	state.ScrollMargin = -1
	state.NoInputMethod = slashOpen
	state.Placeholder = i18n.L("输入消息，开始一段新的对话…")
	state.Label = "Message"
	state.OnInput = p.composerInput
	return state
}

// showPrediction draws the pending suffix at the caret, and takes it away
// when the caret, the selection or the draft no longer matches it.
func (p *Pane) showPrediction(state *editor.State) {
	if state == nil {
		return
	}
	p.mu.Lock()
	suffix := p.prediction
	text := p.predictionText
	at := p.composerAt
	shown := p.composerGhost
	p.mu.Unlock()
	if suffix != "" && state.Focused() && text == state.Buffer.String() && len(state.Selections()) == 1 {
		selection := state.Selection()
		if selection.Anchor == selection.Head && selection.Head == at {
			if shown != suffix {
				state.SetSuggestion(at, suffix)
				p.mu.Lock()
				p.composerGhost = suffix
				p.mu.Unlock()
			}
			return
		}
	}
	if shown != "" {
		state.SetSuggestion(0, "")
	}
	if suffix != "" || shown != "" {
		p.mu.Lock()
		p.prediction = ""
		p.predictionText = ""
		p.composerGhost = ""
		p.composerAt = 0
		p.predictSeq++
		p.mu.Unlock()
	}
}

// dropPrediction takes the ghost text away before the editor handles an
// edit or a caret move, so Tab can never accept stale text.
func (p *Pane) dropPrediction() {
	p.mu.Lock()
	state := p.composerState
	shown := p.composerGhost
	p.prediction = ""
	p.predictionText = ""
	p.composerGhost = ""
	p.composerAt = 0
	p.predictSeq++
	p.mu.Unlock()
	if state != nil && shown != "" {
		state.SetSuggestion(0, "")
	}
}

// promptFromEditor publishes text the editor already has, before a key
// handler reads p.prompt between frames. The version stays behind so the
// next frame still schedules a prediction for the edit.
func (p *Pane) promptFromEditor() {
	p.mu.Lock()
	state := p.composerState
	p.mu.Unlock()
	if state == nil {
		return
	}
	text := state.Buffer.String()
	p.mu.Lock()
	if p.prompt != text {
		p.prompt = text
	}
	p.mu.Unlock()
}

// composerInput handles the keys the composer owns before the editor sees
// them. Everything else, including text, goes to the editor.
func (p *Pane) composerInput(ev ui.InputEvent) bool {
	switch ev.Kind {
	case ui.InputKeyDown:
		p.promptFromEditor()
		if pasteKey(ev) && p.pasteClipboard() {
			return true
		}
		switch ev.Key {
		case ui.KeyEscape:
			p.mu.Lock()
			prompt := p.prompt
			if p.composerState != nil {
				prompt = p.composerState.Buffer.String()
			}
			slashOpen := strings.HasPrefix(strings.TrimLeft(prompt, " \t"), "/") && !p.slashDismissed
			if slashOpen {
				p.slashDismissed = true
			}
			active := p.turnActive
			p.mu.Unlock()
			if slashOpen {
				p.requestFrame()
				return true
			}
			if !active {
				return false
			}
			if time.Since(p.lastEscape) < 500*time.Millisecond {
				p.lastEscape = time.Time{}
				p.abort()
				return true
			}
			p.lastEscape = time.Now()
			return true
		case ui.KeyUp, ui.KeyDown:
			if p.moveSlashKey(ev.Key) {
				p.requestFrame()
				return true
			}
			delta := 1
			if ev.Key == ui.KeyUp {
				delta = -1
			}
			if p.historyMove(delta) {
				p.requestFrame()
				return true
			}
			return false
		case ui.KeyTab:
			if p.completeSlashText() {
				p.requestFrame()
				return true
			}
			if p.acceptPrediction() {
				return true
			}
			p.dropPrediction()
			return true
		case ui.KeyEnter:
			if ev.Mods&ui.Shift != 0 {
				p.dropPrediction()
				return false
			}
			if p.completeSlashText() {
				p.requestFrame()
				return true
			}
			p.mu.Lock()
			state := p.composerState
			p.mu.Unlock()
			if state == nil {
				return true
			}
			text := state.Buffer.String()
			p.mu.Lock()
			p.prompt = text
			p.mu.Unlock()
			if p.sendText(text) {
				p.setComposerText("")
			}
			return true
		}
		p.dropPrediction()
	case ui.InputText, ui.InputCompose:
		p.dropPrediction()
	case ui.InputCommand:
		p.dropPrediction()
		if ev.Text != "paste" && ev.Text != "pasteAndMatchStyle" {
			return false
		}
		p.promptFromEditor()
		if p.pasteClipboard() {
			return true
		}
	}
	return false
}

// historyMove recalls sent messages for the composer shortcuts.
func (p *Pane) historyMove(delta int) bool {
	p.mu.Lock()
	if len(p.history) == 0 {
		p.mu.Unlock()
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
	text := p.historyDraft
	if p.historyIndex < len(p.history) {
		text = p.history[p.historyIndex]
	}
	p.mu.Unlock()
	p.setComposerText(text)
	return true
}
