package chat

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/i18n"
)

// sendText is the one send path for Enter and the button. It ignores an
// empty or whitespace-only draft and clears the draft it sent on success.
func (p *Pane) sendText(text string) bool {
	text = strings.TrimSpace(text)
	images := p.promptImages()
	imageCount := len(images)
	if text == "" && imageCount == 0 {
		return false
	}
	cmd, err := client.PromptWithImages(p.sessionID, text, images)
	requestID := ""
	if err == nil {
		if prompt, parseErr := cmd.AsCommandPrompt(); parseErr == nil {
			requestID = prompt.Id
		}
		p.mu.Lock()
		client := p.client
		p.mu.Unlock()
		if client == nil {
			err = fmt.Errorf("core 未连接")
		} else {
			ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			err = client.Send(ctx, cmd)
			cancel()
		}
	}
	p.mu.Lock()
	if err != nil {
		p.flashComposerLocked(composerFlashError)
		p.addEntry(entry{kind: entryError, text: fmt.Sprintf("发送失败：%v", err), at: time.Now()})
		p.mu.Unlock()
		p.notifyStatus(StatusIdle)
		p.requestFrame()
		return false
	}
	p.prompt = removeAllImageRefs(p.prompt, imageCount)
	if strings.TrimSpace(p.prompt) == text {
		p.prompt = ""
	}
	p.images = nil
	if strings.HasPrefix(text, "/") {
		p.commandRequest = requestID
	} else {
		p.commandRequest = ""
	}
	if text != "" && (len(p.history) == 0 || p.history[len(p.history)-1] != text) {
		p.history = append(p.history, text)
	}
	p.historyIndex = len(p.history)
	p.historyDraft = ""
	p.prediction = ""
	p.predictionText = ""
	p.composerGhost = ""
	p.composerAt = 0
	p.predictSeq++
	p.follow = true
	p.scrollEnd = true
	p.mu.Unlock()
	title := strings.TrimSpace(removeAllImageRefs(text, imageCount))
	if title == "" {
		title = i18n.L("图片")
	}
	p.notifyTitle(title)
	p.notifyStatus(StatusWorking)
	p.requestFrame()
	return true
}
