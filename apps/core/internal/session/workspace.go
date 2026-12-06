package session

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/harness"
)

var (
	// ErrInvalidFolderName means the requested folder name is not a single path segment.
	ErrInvalidFolderName = errors.New("invalid folder name")
	// ErrFolderExists means a file or folder already uses the requested name.
	ErrFolderExists = errors.New("folder already exists")
)

// DirectoryEntry is one selectable desktop folder.
type DirectoryEntry struct {
	Name string `json:"name"`
	Path string `json:"path"`
}

// DirectoryList is the result of workspace.dirs.
type DirectoryList struct {
	Path    string           `json:"path"`
	Parent  *string          `json:"parent"`
	Entries []DirectoryEntry `json:"entries"`
}

// Harnesses lists adapters that should appear in the client's harness picker.
func (m *Manager) Harnesses(ctx context.Context) []harness.Summary {
	return m.registry.Describe(ctx)
}

// Directories lists non-hidden child directories for the mobile folder picker.
// An empty path starts at the desktop user's home directory.
func (m *Manager) Directories(path string) (DirectoryList, error) {
	target := path
	if target == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return DirectoryList{}, fmt.Errorf("session: resolve home: %w", err)
		}
		target = home
	}
	absolute, err := filepath.Abs(target)
	if err != nil {
		return DirectoryList{}, fmt.Errorf("session: resolve directory: %w", err)
	}
	absolute = filepath.Clean(absolute)
	info, err := os.Stat(absolute)
	if err != nil {
		return DirectoryList{}, fmt.Errorf("session: open directory: %w", err)
	}
	if !info.IsDir() {
		return DirectoryList{}, fmt.Errorf("session: not a directory: %s", absolute)
	}
	entries, err := os.ReadDir(absolute)
	if err != nil {
		return DirectoryList{}, fmt.Errorf("session: read directory: %w", err)
	}

	result := DirectoryList{
		Path:    absolute,
		Entries: make([]DirectoryEntry, 0, len(entries)),
	}
	for _, entry := range entries {
		name := entry.Name()
		if strings.HasPrefix(name, ".") {
			continue
		}
		child := filepath.Join(absolute, name)
		childInfo, statErr := os.Stat(child)
		if statErr != nil || !childInfo.IsDir() {
			continue
		}
		result.Entries = append(result.Entries, DirectoryEntry{Name: name, Path: child})
	}

	parent := filepath.Dir(absolute)
	if parent != absolute {
		result.Parent = &parent
	}
	return result, nil
}

// CreateDirectory creates one folder inside an existing desktop directory.
// The name is a single path segment; clients cannot traverse with separators.
func (m *Manager) CreateDirectory(parent, name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" || name == "." || name == ".." || strings.ContainsAny(name, "/\\") {
		return "", ErrInvalidFolderName
	}
	for _, r := range name {
		if r < 0x20 || r == 0x7f {
			return "", ErrInvalidFolderName
		}
	}

	if parent == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return "", err
		}
		parent = home
	}
	absolute, err := filepath.Abs(parent)
	if err != nil {
		return "", err
	}
	info, err := os.Stat(absolute)
	if err != nil {
		return "", err
	}
	if !info.IsDir() {
		return "", fmt.Errorf("%w: %s is not a directory", ErrInvalidFolderName, absolute)
	}

	target := filepath.Join(absolute, name)
	if err := os.Mkdir(target, 0o755); err != nil {
		if errors.Is(err, os.ErrExist) {
			return "", fmt.Errorf("%w: %s", ErrFolderExists, target)
		}
		return "", err
	}
	return target, nil
}
