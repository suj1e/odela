package remote

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
)

// InfoVersion is the remote.json schema version.
const InfoVersion = 1

// ProtocolVersion is the pairing protocol version shared with mobile and the
// relay. It is independent from the workspace protocol version ("1").
const ProtocolVersion = "1.0.0"

// Info is the discovery record a desktop app reads to pair a phone. It is
// written next to the local IPC socket with mode 0600.
type Info struct {
	Version         int    `json:"version"`
	Port            int    `json:"port"`
	Token           string `json:"token"`
	ProtocolVersion string `json:"protocolVersion"`
}

// WriteInfo atomically replaces path with info. The temporary file and the
// final file are both 0600 so another local user never observes the token.
func WriteInfo(path string, info Info) error {
	if path == "" {
		return errors.New("remote: empty info path")
	}
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".remote-*.json")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName)
	if err := tmp.Chmod(0o600); err != nil {
		tmp.Close()
		return err
	}
	payload, err := json.Marshal(info)
	if err != nil {
		tmp.Close()
		return err
	}
	if _, err := tmp.Write(payload); err != nil {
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
	return os.Chmod(path, 0o600)
}

// ReadInfo decodes a remote.json record.
func ReadInfo(path string) (Info, error) {
	payload, err := os.ReadFile(path)
	if err != nil {
		return Info{}, err
	}
	var info Info
	if err := json.Unmarshal(payload, &info); err != nil {
		return Info{}, fmt.Errorf("remote: decode info: %w", err)
	}
	if info.Version != InfoVersion {
		return Info{}, fmt.Errorf("remote: unsupported info version %d", info.Version)
	}
	if info.Port <= 0 || info.Port > 65535 {
		return Info{}, fmt.Errorf("remote: invalid port %d", info.Port)
	}
	if info.Token == "" {
		return Info{}, errors.New("remote: info has no token")
	}
	return info, nil
}

// removeInfo deletes path only when it still belongs to token. A second core
// that lost the socket race must not delete the running core's record.
func removeInfo(path, token string) error {
	if path == "" {
		return nil
	}
	info, err := ReadInfo(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	if info.Token != token {
		return nil
	}
	if err := os.Remove(path); err != nil && !os.IsNotExist(err) {
		return err
	}
	return nil
}
