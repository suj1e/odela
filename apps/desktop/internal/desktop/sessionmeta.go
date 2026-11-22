package desktop

import (
	"os"
	"path/filepath"
	"strings"

	"github.com/suj1e/odela/apps/desktop/internal/panes/chat"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

// workspaceMeta returns the folder name and git branch of root. Nothing is
// invented: without a .git directory the branch is empty.
func workspaceMeta(root string) (string, string) {
	if root == "" {
		root, _ = os.Getwd()
	}
	folder := filepath.Base(root)
	if folder == "." || folder == string(filepath.Separator) || folder == "" {
		folder = "odela"
	}
	return folder, readGitBranch(root)
}

func readGitBranch(dir string) string {
	dir, err := filepath.Abs(dir)
	if err != nil {
		return ""
	}
	for {
		if branch, ok := gitBranchAt(dir); ok {
			return branch
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return ""
		}
		dir = parent
	}
}

func gitBranchAt(dir string) (string, bool) {
	data, err := os.ReadFile(filepath.Join(dir, ".git", "HEAD"))
	if err != nil {
		return "", false
	}
	line := strings.TrimSpace(string(data))
	if strings.HasPrefix(line, "ref: refs/heads/") {
		return strings.TrimPrefix(line, "ref: refs/heads/"), true
	}
	if line != "" {
		return "detached", true
	}
	return "", false
}

// sessionLabel is the sidebar's current session name. It is never a raw ID:
// core's title wins, then the workspace folder, then a neutral label.
func sessionLabel(cwd string) string {
	if cwd == "" {
		return "当前会话"
	}
	base := filepath.Base(cwd)
	if base == "." || base == string(filepath.Separator) || base == "" {
		return "当前会话"
	}
	return base
}

func sessionState(snapshot *protocol.SessionSnapshot) shell.SessionState {
	if snapshot == nil {
		return shell.SessionIdle
	}
	if snapshot.ActiveTurnId != nil && *snapshot.ActiveTurnId != "" {
		return shell.SessionWorking
	}
	switch snapshot.Session.Status {
	case protocol.SessionStatusRunning:
		return shell.SessionWorking
	case protocol.SessionStatusFailed:
		return shell.SessionBlocked
	case protocol.SessionStatusIdle:
		return shell.SessionIdle
	default:
		return shell.SessionIdle
	}
}

func snapshotHarness(snapshot *protocol.SessionSnapshot) string {
	if snapshot != nil && snapshot.Session.HarnessId != "" {
		return string(snapshot.Session.HarnessId)
	}
	return "omp"
}

// applySnapshot updates the sidebar's one session and the composer's meta
// line from core's authoritative snapshot.
func (a *App) applySnapshot(snapshot *protocol.SessionSnapshot, root string) {
	if a.shell == nil {
		return
	}
	cwd := root
	if snapshot != nil && snapshot.Session.Cwd != "" {
		cwd = snapshot.Session.Cwd
	}
	if snapshot == nil {
		if space, ok := a.currentSpace(); ok && space.Path != "" {
			cwd = space.Path
		}
	}
	folder, branch := workspaceMeta(cwd)
	info := shell.SessionInfo{
		Title:   sessionLabel(cwd),
		Harness: snapshotHarness(snapshot),
		State:   sessionState(snapshot),
		Folder:  folder,
		Branch:  branch,
	}
	if snapshot != nil && snapshot.Session.Title != nil && *snapshot.Session.Title != "" &&
		validTitle(*snapshot.Session.Title) {
		info.Title = *snapshot.Session.Title
	}
	if snapshot != nil && snapshot.State != nil {
		if snapshot.State.Model != nil {
			info.Model = *snapshot.State.Model
		}
		if snapshot.State.ThinkingLevel != nil {
			info.Thinking = *snapshot.State.ThinkingLevel
		}
	}
	if snapshot == nil {
		if space, ok := a.currentSpace(); ok {
			info.Harness = space.Harness
			info.State = space.State
		}
	}
	a.shell.SetSession(info)
	if snapshot != nil {
		a.updateActiveSpace(info, snapshot, cwd)
	}
	approvalMode := ""
	if snapshot != nil && snapshot.Session.ApprovalMode != nil {
		approvalMode = *snapshot.Session.ApprovalMode
	}
	if approvalMode == "" {
		if space, ok := a.currentSpace(); ok {
			approvalMode = space.ApprovalMode
		}
	}
	if approvalMode == "" && info.Harness != "pi" {
		approvalMode = "always-ask"
	}
	meta := chat.Meta{
		Folder:       info.Folder,
		Branch:       info.Branch,
		Model:        info.Model,
		Thinking:     info.Thinking,
		Harness:      info.Harness,
		ApprovalMode: approvalMode,
	}
	if snapshot != nil && snapshot.State != nil && snapshot.State.ContextUsage != nil {
		meta.ContextTokens = snapshot.State.ContextUsage.Tokens
		meta.ContextWindow = snapshot.State.ContextUsage.ContextWindow
		meta.ContextPercent = snapshot.State.ContextUsage.Percent
	}
	if a.chat != nil {
		if setter, ok := a.chat.(interface {
			SetMeta(chat.Meta)
		}); ok {
			setter.SetMeta(meta)
		}
	}
}
