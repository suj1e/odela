package chat

import (
	"testing"
	"time"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func TestComposerBorderFollowsAgentLifecycle(t *testing.T) {
	pane := New(quietClient{}, "s")
	defer pane.Close()

	if got := pane.composerBorderPhase(false).kind; got != composerBorderIdle {
		t.Fatalf("idle = %v", got)
	}
	pane.mu.Lock()
	pane.turnActive = true
	pane.mu.Unlock()
	if got := pane.composerBorderPhase(true).kind; got != composerBorderWorking {
		t.Fatalf("working = %v", got)
	}

	pane.mu.Lock()
	pane.entries = append(pane.entries, entry{kind: entryTool, toolStatus: string(protocol.ToolStatusRunning)})
	pane.streamThinking = 1
	pane.streamText = -1
	pane.mu.Unlock()
	if got := pane.composerBorderPhase(true).kind; got != composerBorderWorking {
		t.Fatalf("running tool = %v, want working", got)
	}

	approval := protocol.UiKindApproval
	pane.mu.Lock()
	pane.entries = nil
	pane.pending = []protocol.UiRequest{{Id: "a", Kind: &approval, Method: protocol.UiMethodConfirm}}
	pane.mu.Unlock()
	if got := pane.composerBorderPhase(true).kind; got != composerBorderWaiting {
		t.Fatalf("approval = %v, want waiting", got)
	}

	pane.mu.Lock()
	pane.pending = nil
	pane.streamThinking = 1
	pane.streamText = -1
	pane.mu.Unlock()
	if got := pane.composerBorderPhase(true).kind; got != composerBorderThinking {
		t.Fatalf("thinking = %v", got)
	}

	pane.mu.Lock()
	pane.turnActive = false
	pane.flashComposerLocked(composerFlashDone)
	pane.mu.Unlock()
	if got := pane.composerBorderPhase(false).kind; got != composerBorderDone {
		t.Fatalf("done = %v", got)
	}

	pane.mu.Lock()
	pane.composerFlashAt = time.Now().Add(-2 * composerFlashDuration)
	pane.mu.Unlock()
	if got := pane.composerBorderPhase(false).kind; got != composerBorderIdle {
		t.Fatalf("expired done = %v, want idle", got)
	}
}

func TestWorkspaceContextUsesRealNames(t *testing.T) {
	if got := workspaceName(`C:\dev\odela-dev\odela`); got != "odela" {
		t.Fatalf("windows folder = %q", got)
	}
	if got := workspaceName("/tmp/mygo/"); got != "mygo" {
		t.Fatalf("unix folder = %q", got)
	}
	if got := workspaceName(""); got != "odela" {
		t.Fatalf("empty folder = %q", got)
	}
}
