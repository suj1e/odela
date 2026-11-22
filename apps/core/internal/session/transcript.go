package session

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// transcriptCache is the derived, restart-safe view of a session's event log.
// It is not the source of truth: the native harness session file is. The cache
// lets a restarted core render a snapshot before any harness process exists,
// including for harnesses that keep no native file.
type transcriptCache struct {
	Messages   []protocol.Message      `json:"messages"`
	Tools      []protocol.Tool         `json:"tools"`
	Subagents  []protocol.Subagent     `json:"subagents,omitempty"`
	Commands   []protocol.SlashCommand `json:"commands,omitempty"`
	UiRequests []protocol.UiRequest    `json:"uiRequests"`
	State      *protocol.SessionState  `json:"state,omitempty"`
	LastSeq    int                     `json:"lastSeq"`
}

func (s *store) transcriptPath(sessionID string) string {
	if s == nil {
		return ""
	}
	return filepath.Join(s.transcriptsDir, sessionID+".json")
}

// saveTranscript atomically replaces the cache with mode 0600.
func (s *store) saveTranscript(sessionID string, cache transcriptCache) error {
	if s == nil {
		return nil
	}
	payload, err := json.Marshal(cache)
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(s.transcriptsDir, ".transcript-*")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName)
	if err := tmp.Chmod(0o600); err != nil {
		tmp.Close()
		return err
	}
	if _, err := tmp.Write(append(payload, '\n')); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmpName, s.transcriptPath(sessionID))
}

// loadTranscript returns false when the cache is absent or corrupt. A corrupt
// cache is disposable: the event log and native file can rebuild it.
func (s *store) loadTranscript(sessionID string) (transcriptCache, bool, error) {
	if s == nil {
		return transcriptCache{}, false, nil
	}
	payload, err := os.ReadFile(s.transcriptPath(sessionID))
	if errors.Is(err, os.ErrNotExist) {
		return transcriptCache{}, false, nil
	}
	if err != nil {
		return transcriptCache{}, false, err
	}
	var cache transcriptCache
	if err := json.Unmarshal(payload, &cache); err != nil {
		return transcriptCache{}, false, nil
	}
	return cache, true, nil
}

// cachesTranscript reports whether an event changes cached session state.
// Streaming deltas are excluded so a token stream does not rewrite the file.
func cachesTranscript(event protocol.Event) bool {
	disc, err := event.Discriminator()
	if err != nil {
		return false
	}
	switch disc {
	case string(protocol.EventTypeMessageCompleted),
		string(protocol.EventTypeToolStarted),
		string(protocol.EventTypeToolUpdated),
		string(protocol.EventTypeToolCompleted),
		string(protocol.EventTypeUiRequested),
		string(protocol.EventTypeUiResolved),
		string(protocol.EventTypeSubagentUpdated),
		string(protocol.EventTypeCommandsUpdated),
		string(protocol.EventTypeTurnSettled),
		string(protocol.EventTypeSessionSettled),
		string(protocol.EventTypeError):
		return true
	default:
		return false
	}
}
