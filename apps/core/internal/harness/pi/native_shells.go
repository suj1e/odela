package pi

import (
	"fmt"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// nativeShellHistory restores Pi's persisted bashExecution rows. The live
// composer already has its own card while a command streams; this is what makes
// that history survive a core restart.
type nativeShellHistory struct {
	ordinals map[string]int
	order    []string
	shells   map[string]*protocol.ShellExecution
}

func newNativeShellHistory() *nativeShellHistory {
	return &nativeShellHistory{
		ordinals: make(map[string]int),
		shells:   make(map[string]*protocol.ShellExecution),
	}
}

func (h *nativeShellHistory) observe(message piMessage) {
	if message.Role != "bashExecution" {
		return
	}
	key := fmt.Sprintf("bash-%d", message.Timestamp)
	ordinal := h.ordinals[key]
	h.ordinals[key] = ordinal + 1
	id := fmt.Sprintf("pi-%s", key)
	if ordinal > 0 {
		id = fmt.Sprintf("%s-%d", id, ordinal)
	}
	createdAt := unixMilli(message.Timestamp)
	shell := &protocol.ShellExecution{
		Id:                 id,
		Command:            message.Command,
		Output:             message.Output,
		ExcludeFromContext: message.ExcludeFromContext,
		Cancelled:          message.Cancelled,
		Truncated:          message.Truncated,
		ExitCode:           message.ExitCode,
		CreatedAt:          createdAt,
	}
	if message.FullOutputPath != "" {
		path := message.FullOutputPath
		shell.FullOutputPath = &path
	}
	h.shells[id] = shell
	h.order = append(h.order, id)
}

func (h *nativeShellHistory) list() []protocol.ShellExecution {
	result := make([]protocol.ShellExecution, 0, len(h.order))
	for _, id := range h.order {
		if shell, ok := h.shells[id]; ok {
			result = append(result, *shell)
		}
	}
	return result
}
