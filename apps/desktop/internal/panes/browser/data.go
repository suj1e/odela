package browser

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/egoist/mygo"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func (p *Pane) downloadDone(d *mygo.Download) {
	rec := Download{Url: d.URL, Path: d.Path, At: time.Now().UTC()}
	if d.Err != nil {
		rec.Err = d.Err.Error()
	}
	if err := p.ensureStore(); err == nil {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := p.store.RecordDownload(ctx, rec); err != nil {
			p.setError(err.Error())
		}
	}
	p.invalidate()
}

// History implements Controller.
func (p *Pane) History(limit int) ([]protocol.HistoryEntry, error) {
	if err := p.ensureStore(); err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	return p.store.History(ctx, limit)
}

// ClearHistory implements Controller.
func (p *Pane) ClearHistory() error {
	if err := p.ensureStore(); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	return p.store.ClearHistory(ctx)
}

// Downloads implements Controller.
func (p *Pane) Downloads(limit int) ([]Download, error) {
	if err := p.ensureStore(); err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	return p.store.Downloads(ctx, limit)
}

func (p *Pane) recordVisit(entry protocol.HistoryEntry) error {
	if err := p.ensureStore(); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	return p.store.RecordVisit(ctx, entry)
}

func (p *Pane) storeUpdateTitle(rawURL, title string) error {
	if err := p.ensureStore(); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	return p.store.UpdateTitle(ctx, rawURL, title)
}

// ensureStore opens the SQLite store on first use. Tests may set p.store
// directly.
func (p *Pane) ensureStore() error {
	p.storeMu.Lock()
	defer p.storeMu.Unlock()
	if p.store != nil {
		return nil
	}
	if p.storeErr != nil {
		return p.storeErr
	}
	path := p.storePath
	if path == "" {
		var err error
		path, err = defaultStorePath()
		if err != nil {
			p.storeErr = err
			return err
		}
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		p.storeErr = fmt.Errorf("browser: create data dir: %w", err)
		return p.storeErr
	}
	store, err := openSQLiteStore(path)
	if err != nil {
		p.storeErr = err
		return err
	}
	p.store = store
	return nil
}

// dataDir returns a directory under the browser's data area, creating it.
func (p *Pane) dataDir(name string) string {
	dir := p.userDataDir
	if dir == "" {
		if d, err := mygo.App.Path(mygo.PathUserData); err == nil {
			dir = d
		} else {
			dir = os.TempDir()
		}
	}
	dir = filepath.Join(dir, name)
	_ = os.MkdirAll(dir, 0o755)
	return dir
}

func (p *Pane) downloadPath(suggested string) (string, error) {
	dir := p.downloadsDir
	if dir == "" {
		if d, err := mygo.App.Path(mygo.PathDownloads); err == nil {
			dir = d
		} else {
			dir = p.dataDir("downloads")
		}
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	path := filepath.Join(dir, safeFileName(suggested))
	ext := filepath.Ext(path)
	base := strings.TrimSuffix(path, ext)
	for i := 2; ; i++ {
		if _, err := os.Lstat(path); err != nil {
			return path, nil
		}
		path = fmt.Sprintf("%s (%d)%s", base, i, ext)
	}
}
