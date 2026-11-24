package browser

import (
	"context"
	"fmt"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/plugins/sqlite"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// Download is one completed download.
type Download struct {
	Url  string    `json:"url"`
	Path string    `json:"path"`
	Err  string    `json:"error,omitempty"`
	At   time.Time `json:"at"`
}

// Store keeps the browser's history and downloads across launches. The SQLite
// implementation is the app's; tests use memoryStore.
type Store interface {
	RecordVisit(ctx context.Context, entry protocol.HistoryEntry) error
	UpdateTitle(ctx context.Context, url, title string) error
	History(ctx context.Context, limit int) ([]protocol.HistoryEntry, error)
	ClearHistory(ctx context.Context) error
	RecordDownload(ctx context.Context, d Download) error
	Downloads(ctx context.Context, limit int) ([]Download, error)
	Close() error
}

func normalizeLimit(limit int) int {
	if limit <= 0 {
		return 100
	}
	if limit > 1000 {
		return 1000
	}
	return limit
}

// memoryStore is the deterministic store of tests.
type memoryStore struct {
	mu        sync.Mutex
	history   []protocol.HistoryEntry
	downloads []Download
}

func newMemoryStore() *memoryStore { return &memoryStore{} }

func (s *memoryStore) RecordVisit(_ context.Context, entry protocol.HistoryEntry) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.history = append(s.history, entry)
	return nil
}

func (s *memoryStore) UpdateTitle(_ context.Context, url, title string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := len(s.history) - 1; i >= 0; i-- {
		if s.history[i].Url == url {
			s.history[i].Title = title
		}
	}
	return nil
}

func (s *memoryStore) History(_ context.Context, limit int) ([]protocol.HistoryEntry, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := append([]protocol.HistoryEntry(nil), s.history...)
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].VisitedAt.Equal(out[j].VisitedAt) {
			return i > j
		}
		return out[i].VisitedAt.After(out[j].VisitedAt)
	})
	if n := normalizeLimit(limit); len(out) > n {
		out = out[:n]
	}
	return out, nil
}

func (s *memoryStore) ClearHistory(context.Context) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.history = nil
	return nil
}

func (s *memoryStore) RecordDownload(_ context.Context, d Download) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.downloads = append(s.downloads, d)
	return nil
}

func (s *memoryStore) Downloads(_ context.Context, limit int) ([]Download, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := append([]Download(nil), s.downloads...)
	sort.SliceStable(out, func(i, j int) bool { return out[i].At.After(out[j].At) })
	if n := normalizeLimit(limit); len(out) > n {
		out = out[:n]
	}
	return out, nil
}

func (s *memoryStore) Close() error { return nil }

// sqliteStore persists history and downloads in the app's user data.
type sqliteStore struct {
	db *sqlite.DB
}

const browserSchemaVersion = "1"

func openSQLiteStore(path string) (*sqliteStore, error) {
	if err := sqlite.Load(); err != nil {
		return nil, fmt.Errorf("browser: load sqlite: %w", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	db, err := sqlite.Open(ctx, path, sqlite.OpenOptions{})
	if err != nil {
		return nil, fmt.Errorf("browser: open %s: %w", path, err)
	}
	s := &sqliteStore{db: db}
	if err := s.migrate(ctx); err != nil {
		_ = db.Close()
		return nil, err
	}
	return s, nil
}

func (s *sqliteStore) migrate(ctx context.Context) error {
	statements := []string{
		`CREATE TABLE IF NOT EXISTS browser_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
		`CREATE TABLE IF NOT EXISTS browser_history (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			url TEXT NOT NULL,
			title TEXT NOT NULL DEFAULT '',
			visited_at TEXT NOT NULL
		)`,
		`CREATE INDEX IF NOT EXISTS browser_history_visited ON browser_history (visited_at DESC, id DESC)`,
		`CREATE TABLE IF NOT EXISTS browser_downloads (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			url TEXT NOT NULL,
			path TEXT NOT NULL,
			error TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL
		)`,
		`CREATE INDEX IF NOT EXISTS browser_downloads_created ON browser_downloads (created_at DESC, id DESC)`,
	}
	for _, stmt := range statements {
		if _, err := s.db.Execute(ctx, stmt); err != nil {
			return fmt.Errorf("browser: migrate: %w", err)
		}
	}
	if _, err := s.db.Execute(ctx,
		`INSERT INTO browser_meta (key, value) VALUES ('schema_version', ?)
		 ON CONFLICT(key) DO UPDATE SET value = excluded.value`, browserSchemaVersion); err != nil {
		return fmt.Errorf("browser: record schema: %w", err)
	}
	return nil
}

func (s *sqliteStore) RecordVisit(ctx context.Context, entry protocol.HistoryEntry) error {
	_, err := s.db.Execute(ctx,
		`INSERT INTO browser_history (url, title, visited_at) VALUES (?, ?, ?)`,
		entry.Url, entry.Title, entry.VisitedAt.UTC().Format(time.RFC3339Nano))
	if err != nil {
		return fmt.Errorf("browser: record history: %w", err)
	}
	return nil
}

func (s *sqliteStore) UpdateTitle(ctx context.Context, url, title string) error {
	_, err := s.db.Execute(ctx,
		`UPDATE browser_history SET title = ? WHERE url = ?`, title, url)
	if err != nil {
		return fmt.Errorf("browser: update history title: %w", err)
	}
	return nil
}

func (s *sqliteStore) History(ctx context.Context, limit int) ([]protocol.HistoryEntry, error) {
	rows, err := s.db.Query(ctx,
		`SELECT url, title, visited_at FROM browser_history ORDER BY visited_at DESC, id DESC LIMIT ?`,
		normalizeLimit(limit))
	if err != nil {
		return nil, fmt.Errorf("browser: list history: %w", err)
	}
	out := make([]protocol.HistoryEntry, 0, len(rows.Values))
	for _, row := range rows.Values {
		if len(row) != 3 {
			continue
		}
		url, _ := row[0].(string)
		title, _ := row[1].(string)
		visited, _ := row[2].(string)
		at, _ := time.Parse(time.RFC3339Nano, visited)
		out = append(out, protocol.HistoryEntry{Url: url, Title: title, VisitedAt: at})
	}
	return out, nil
}

func (s *sqliteStore) ClearHistory(ctx context.Context) error {
	if _, err := s.db.Execute(ctx, `DELETE FROM browser_history`); err != nil {
		return fmt.Errorf("browser: clear history: %w", err)
	}
	return nil
}

func (s *sqliteStore) RecordDownload(ctx context.Context, d Download) error {
	_, err := s.db.Execute(ctx,
		`INSERT INTO browser_downloads (url, path, error, created_at) VALUES (?, ?, ?, ?)`,
		d.Url, d.Path, d.Err, d.At.UTC().Format(time.RFC3339Nano))
	if err != nil {
		return fmt.Errorf("browser: record download: %w", err)
	}
	return nil
}

func (s *sqliteStore) Downloads(ctx context.Context, limit int) ([]Download, error) {
	rows, err := s.db.Query(ctx,
		`SELECT url, path, error, created_at FROM browser_downloads ORDER BY created_at DESC, id DESC LIMIT ?`,
		normalizeLimit(limit))
	if err != nil {
		return nil, fmt.Errorf("browser: list downloads: %w", err)
	}
	out := make([]Download, 0, len(rows.Values))
	for _, row := range rows.Values {
		if len(row) != 4 {
			continue
		}
		url, _ := row[0].(string)
		path, _ := row[1].(string)
		text, _ := row[2].(string)
		created, _ := row[3].(string)
		at, _ := time.Parse(time.RFC3339Nano, created)
		out = append(out, Download{Url: url, Path: path, Err: text, At: at})
	}
	return out, nil
}

func (s *sqliteStore) Close() error { return s.db.Close() }

// defaultStorePath returns the browser database path under MyGo's user data.
func defaultStorePath() (string, error) {
	dir, err := mygo.App.Path(mygo.PathUserData)
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "browser.db"), nil
}

// safeFileName reduces a suggested download name to a path-safe base name.
func safeFileName(name string) string {
	name = strings.ReplaceAll(name, `\`, "/")
	name = filepath.Base(name)
	name = strings.TrimSpace(name)
	switch name {
	case "", ".", "..", "/":
		return "download"
	}
	return name
}
