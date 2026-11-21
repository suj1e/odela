package desktop

import (
	"io"
	"log"
	"os"
	"path/filepath"
)

// setupLogging writes desktop logs to <user data>/logs/desktop.log and stderr.
func setupLogging() (*os.File, error) {
	dir, err := logDir()
	if err != nil {
		return nil, err
	}
	path := filepath.Join(dir, "desktop.log")
	file, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o600)
	if err != nil {
		return nil, err
	}
	log.SetOutput(io.MultiWriter(os.Stderr, file))
	return file, nil
}
