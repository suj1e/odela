package desktop

import (
	"context"
	"errors"
	"log"
	"os"
	"time"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// SessionResumer is the client capability that resumes a core session from a
// harness-native session file. SocketClient implements it.
type SessionResumer interface {
	OpenSessionFile(ctx context.Context, harnessID protocol.HarnessId, cwd, sessionFile string) (protocol.SessionSnapshot, error)
}

// recoverSession reuses the last core session when it still exists, resumes it
// from its native file when core restarted, and otherwise opens exactly one new
// session. An explicit ODELA_SESSION_ID skips the probe and is trusted as is.
func (a *App) recoverSession(core client.CoreClient, explicit, candidate, root string) (string, *protocol.SessionSnapshot, string) {
	note := "core 已连接"
	if explicit != "" {
		return explicit, nil, note + " · session " + explicit
	}
	cwd := root
	if cwd == "" {
		cwd, _ = os.Getwd()
	}

	if candidate != "" {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		snapshot, err := core.Snapshot(ctx)
		cancel()
		if err == nil && snapshot.Snapshot.Session.Id == candidate {
			session := snapshot.Snapshot.Session
			switch session.Status {
			case protocol.SessionStatusIdle, protocol.SessionStatusRunning:
				a.saveSession(candidate)
				if attacher, ok := core.(SessionAttacher); ok {
					attacher.Attach(candidate)
				}
				if session.Cwd != "" {
					cwd = session.Cwd
				}
				return candidate, &snapshot.Snapshot, note + " · session " + candidate + "（已恢复）"
			case protocol.SessionStatusDisconnected, protocol.SessionStatusFailed:
				if resumed, ok := a.resumeSessionFile(core, session, cwd); ok {
					return resumed.Session.Id, resumed, note + " · session " + resumed.Session.Id + "（已恢复）"
				}
			}
		}
		if err != nil && errors.Is(err, context.DeadlineExceeded) {
			// A slow core is not a stale session. Keep the saved session and
			// let transcript sync fill it in instead of silently starting a
			// new conversation and hiding the old one.
			a.saveSession(candidate)
			if attacher, ok := core.(SessionAttacher); ok {
				attacher.Attach(candidate)
			}
			return candidate, nil, note + " · session " + candidate + "（恢复中）"
		}
		note += "（上次会话不可用，已新建）"
	}

	if opened, ok := core.(SessionOpener); ok {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		snapshot, err := opened.OpenSession(ctx, protocol.HarnessIdOmp, cwd, "")
		cancel()
		switch {
		case err != nil:
			note += "（打开会话失败）"
		case snapshot.Session.Id == "":
			note += "（core 没有返回会话）"
		default:
			a.saveSession(snapshot.Session.Id)
			if attacher, ok := core.(SessionAttacher); ok {
				attacher.Attach(snapshot.Session.Id)
			}
			return snapshot.Session.Id, &snapshot, note + " · session " + snapshot.Session.Id
		}
	} else {
		note += "（session 未 attach）"
	}
	return "", nil, note
}

func (a *App) resumeSessionFile(core client.CoreClient, session protocol.Session, cwd string) (*protocol.SessionSnapshot, bool) {
	if session.NativeSessionFile == nil || *session.NativeSessionFile == "" {
		return nil, false
	}
	resumer, ok := core.(SessionResumer)
	if !ok {
		return nil, false
	}
	if session.Cwd != "" {
		cwd = session.Cwd
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	snapshot, err := resumer.OpenSessionFile(ctx, protocol.HarnessIdOmp, cwd, *session.NativeSessionFile)
	cancel()
	if err != nil || snapshot.Session.Id == "" {
		return nil, false
	}
	a.saveSession(snapshot.Session.Id)
	if attacher, ok := core.(SessionAttacher); ok {
		attacher.Attach(snapshot.Session.Id)
	}
	return &snapshot, true
}

func (a *App) saveSession(sessionID string) {
	if a.opts.SessionState == nil || sessionID == "" {
		return
	}
	if err := a.opts.SessionState.Save(sessionID); err != nil {
		log.Printf("desktop: save session state: %v", err)
	}
}
