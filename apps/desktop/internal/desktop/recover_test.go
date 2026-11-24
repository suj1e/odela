package desktop

import (
	"context"
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func recoverSnapshot(id, text string, status protocol.SessionStatus, native string) protocol.SessionSnapshot {
	msg := text
	snapshot := protocol.SessionSnapshot{
		Seq: 7,
		Session: protocol.Session{
			Id: id, Status: status, Cwd: "/tmp/workspace",
			HarnessId: protocol.HarnessIdOmp, CreatedAt: time.Unix(1, 0),
		},
		Messages: []protocol.Message{{
			Id: "m1", SessionId: id, Role: protocol.MessageRoleAssistant,
			CreatedAt: time.Unix(1, 0),
			Parts: []protocol.MessagePart{{
				Id: "p1", Text: &msg, Type: protocol.MessagePartTypeText,
			}},
		}},
	}
	if native != "" {
		snapshot.Session.NativeSessionFile = &native
	}
	return snapshot
}

func newRecoverApp(t *testing.T, core *fakeCore, store *SessionStore) *App {
	t.Helper()
	app, err := New(Options{
		SkipOnboarding: true,
		SkipSettings:   true,
		Root:           t.TempDir(),
		SessionState:   store,
		Connect: func(context.Context) (client.CoreClient, error) {
			return core, nil
		},
		DisableControl: true,
	})
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	return app
}

func TestRecoverLastSession(t *testing.T) {
	store := NewSessionStore(filepath.Join(t.TempDir(), "session.json"))
	if err := store.Save("saved-session"); err != nil {
		t.Fatal(err)
	}
	core := &fakeCore{
		state:    client.StateConnected,
		snapshot: recoverSnapshot("saved-session", "恢复的旧对话", protocol.SessionStatusIdle, ""),
	}
	app := newRecoverApp(t, core, store)

	if app.Shell().SessionID != "saved-session" {
		t.Fatalf("session = %q, want saved-session", app.Shell().SessionID)
	}
	if core.snapshotCalls != 1 {
		t.Fatalf("snapshot calls = %d, want 1", core.snapshotCalls)
	}
	if core.opens != 0 {
		t.Fatalf("OpenSession called %d times on a live session", core.opens)
	}
	if core.attached != "saved-session" {
		t.Fatalf("attached = %q", core.attached)
	}
	tt := ui.NewTester(app.View, 1000, 700)
	if !tt.HasText("恢复的旧对话") {
		t.Fatalf("texts %q missing recovered transcript", tt.Texts())
	}
	if saved, _ := store.Load(); saved != "saved-session" {
		t.Fatalf("saved id = %q", saved)
	}
}

func TestSnapshotTimeoutKeepsSavedSession(t *testing.T) {
	store := NewSessionStore(filepath.Join(t.TempDir(), "session.json"))
	if err := store.Save("slow-session"); err != nil {
		t.Fatal(err)
	}
	core := &fakeCore{
		state:       client.StateConnected,
		snapshotErr: context.DeadlineExceeded,
	}
	app := newRecoverApp(t, core, store)
	defer app.Close()

	if app.Shell().SessionID != "slow-session" {
		t.Fatalf("session = %q, want saved slow-session", app.Shell().SessionID)
	}
	if core.opens != 0 {
		t.Fatalf("OpenSession called %d times after a slow snapshot", core.opens)
	}
	if core.attached != "slow-session" {
		t.Fatalf("attached = %q, want slow-session", core.attached)
	}
}

func TestStaleSessionOpensExactlyOneNewSession(t *testing.T) {
	store := NewSessionStore(filepath.Join(t.TempDir(), "session.json"))
	if err := store.Save("stale-session"); err != nil {
		t.Fatal(err)
	}
	core := &fakeCore{state: client.StateConnected} // zero snapshot: stale
	app := newRecoverApp(t, core, store)

	if app.Shell().SessionID != "opened-session" {
		t.Fatalf("session = %q, want opened-session", app.Shell().SessionID)
	}
	if core.opens != 1 {
		t.Fatalf("OpenSession called %d times, want 1", core.opens)
	}
	if core.snapshotCalls != 1 {
		t.Fatalf("snapshot calls = %d, want 1", core.snapshotCalls)
	}
	if saved, _ := store.Load(); saved != "opened-session" {
		t.Fatalf("saved id = %q, want opened-session", saved)
	}
	if app.Note() == "" {
		t.Fatal("note is empty")
	}
}

func TestDeadSessionResumesFromNativeFile(t *testing.T) {
	store := NewSessionStore(filepath.Join(t.TempDir(), "session.json"))
	if err := store.Save("dead-session"); err != nil {
		t.Fatal(err)
	}
	core := &fakeCore{
		state: client.StateConnected,
		snapshot: recoverSnapshot("dead-session", "", protocol.SessionStatusDisconnected,
			"/tmp/native-omp/session.jsonl"),
		resumeSnapshot: recoverSnapshot("resumed-session", "从文件恢复", protocol.SessionStatusIdle, ""),
	}
	app := newRecoverApp(t, core, store)

	if app.Shell().SessionID != "resumed-session" {
		t.Fatalf("session = %q, want resumed-session", app.Shell().SessionID)
	}
	if core.resumes != 1 || core.resumedFile != "/tmp/native-omp/session.jsonl" {
		t.Fatalf("resumes = %d file = %q", core.resumes, core.resumedFile)
	}
	if core.opens != 0 {
		t.Fatalf("OpenSession called %d times after a successful resume", core.opens)
	}
	if saved, _ := store.Load(); saved != "resumed-session" {
		t.Fatalf("saved id = %q", saved)
	}
	tt := ui.NewTester(app.View, 1000, 700)
	if !tt.HasText("从文件恢复") {
		t.Fatalf("texts %q missing resumed transcript", tt.Texts())
	}
}

func TestSessionStateIs0600(t *testing.T) {
	path := filepath.Join(t.TempDir(), "odela", "session.json")
	store := NewSessionStore(path)
	if err := store.Save("s1"); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if runtime.GOOS != "windows" {
		if perm := info.Mode().Perm(); perm != 0o600 {
			t.Fatalf("mode = %04o, want 0600", perm)
		}
	}
}
