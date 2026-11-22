package session

import (
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestTitleFromMessage(t *testing.T) {
	text := "  Fix   the sidebar\nlayout  "
	message := protocol.Message{
		Role: protocol.MessageRoleUser,
		Parts: []protocol.MessagePart{{
			Type: protocol.MessagePartTypeText, Text: &text,
		}},
	}
	if got := titleFromMessage(message); got != "Fix the sidebar layout" {
		t.Fatalf("title = %q", got)
	}
	long := strings.Repeat("x", 60)
	message.Parts[0].Text = &long
	if got := titleFromMessage(message); len([]rune(got)) != 49 {
		t.Fatalf("long title = %q", got)
	}
}
