package testharness

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// nativeVersion is the test harness own native session file version. It is
// deliberately not a workspace contract: only this adapter reads or writes it.
const nativeVersion = 1

type nativeFile struct {
	Version   int                `json:"version"`
	SessionID string             `json:"sessionId"`
	Messages  []protocol.Message `json:"messages"`
	UpdatedAt time.Time          `json:"updatedAt"`
}

func writeNative(path, sessionID string, messages []protocol.Message) error {
	if path == "" {
		return nil
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	payload, err := json.Marshal(nativeFile{
		Version:   nativeVersion,
		SessionID: sessionID,
		Messages:  messages,
		UpdatedAt: time.Now().UTC(),
	})
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), ".testharness-native-*")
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
	if err := os.Rename(tmpName, path); err != nil {
		return err
	}
	return nil
}

func readNative(path string) ([]protocol.Message, error) {
	if path == "" {
		return nil, nil
	}
	payload, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var native nativeFile
	if err := json.Unmarshal(payload, &native); err != nil {
		return nil, fmt.Errorf("test harness: decode native session %s: %w", path, err)
	}
	if native.Version != nativeVersion {
		return nil, fmt.Errorf("test harness: unsupported native session version %d", native.Version)
	}
	return native.Messages, nil
}
